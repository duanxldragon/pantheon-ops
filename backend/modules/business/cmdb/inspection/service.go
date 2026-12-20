package inspection

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"gorm.io/gorm"
)

const (
	// KeyUnsupportedOS is returned when the fixed Linux baseline is requested
	// for a non-Linux host.
	KeyUnsupportedOS = "business.cmdb.inspection.unsupportedOS"
	// KeyNotFound is returned when an inspection run is absent or outside the
	// authorized host/tenant scope.
	KeyNotFound = "business.cmdb.inspection.notFound"
	// KeyExecutionFailed is returned when the remote inspection command exits
	// non-zero or cannot produce a valid inspection.
	KeyExecutionFailed = "business.cmdb.inspection.executionFailed"
	// KeyOutputTruncated is returned when inspection output exceeds the bound.
	KeyOutputTruncated = "business.cmdb.inspection.outputTruncated"
	// KeyHistoryFailed is returned when an inspection metadata row cannot be
	// persisted before the read-only check runs.
	KeyHistoryFailed = "business.cmdb.inspection.historyFailed"

	resultRunning = "running"
)

var (
	// ErrUnsupportedOS rejects inspection on hosts whose OS is not Linux.
	ErrUnsupportedOS = errors.New(KeyUnsupportedOS)
	// ErrNotFound reports an inspection run outside the visible host scope.
	ErrNotFound = errors.New(KeyNotFound)
	// ErrExecutionFailed reports a failed fixed inspection command.
	ErrExecutionFailed = errors.New(KeyExecutionFailed)
	// ErrOutputTruncated reports inspection output exceeding the provider cap.
	ErrOutputTruncated = errors.New(KeyOutputTruncated)
	// ErrHistoryFailed reports metadata persistence failure before execution.
	ErrHistoryFailed = errors.New(KeyHistoryFailed)
)

// HostResolver authorizes a host inside the caller's tenant and DataScope.
type HostResolver interface {
	ResolveRemoteTarget(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*host.RemoteTarget, error)
}

// Service runs the fixed read-only Linux baseline inspection over the shared
// CommandProvider and persists run snapshots for the host history.
type Service struct {
	db       *gorm.DB
	hosts    HostResolver
	provider remoteaccess.CommandProvider
	limits   remoteaccess.Limits
}

// NewService builds the CMDB host inspection service.
func NewService(db *gorm.DB, hosts HostResolver, provider remoteaccess.CommandProvider, limits remoteaccess.Limits) *Service {
	return &Service{db: db, hosts: hosts, provider: provider, limits: limits.WithDefaults()}
}

// Limits returns the normalized limits used by this service.
func (s *Service) Limits() remoteaccess.Limits {
	if s == nil {
		return remoteaccess.DefaultLimits()
	}
	return s.limits
}

// Migrate ensures the inspection run table exists for tests and AutoMigrate
// deployments; production schema changes also ship SQL 000056.
func (s *Service) Migrate() error {
	if s == nil || s.db == nil {
		return nil
	}
	return s.db.AutoMigrate(&Run{})
}

func writeContext(ctx context.Context) (context.Context, context.CancelFunc) {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
}

func errorKeyOf(err error) string {
	if err == nil {
		return ""
	}
	if key := remoteaccess.KeyOf(err); key != "" {
		return key
	}
	message := strings.TrimSpace(common.ErrMessage(err))
	if strings.HasPrefix(message, "business.") || strings.HasPrefix(message, "common.") || strings.HasPrefix(message, "permission.") {
		return message
	}
	return ""
}

func runOutcome(err error) (string, string) {
	key := errorKeyOf(err)
	if key == "" {
		key = remoteaccess.KeyConnectionFailed
	}
	switch key {
	case remoteaccess.KeyTimeout:
		return remoteaccess.ResultTimeout, key
	case remoteaccess.KeyCancelled:
		return remoteaccess.ResultCancelled, key
	case KeyUnsupportedOS, KeyOutputTruncated:
		return remoteaccess.ResultRejected, key
	default:
		return remoteaccess.ResultFailed, key
	}
}

func (s *Service) finalize(row *Run, result, overall, errorKey string, checks []CheckResult, durationMs int64) {
	if s == nil || s.db == nil || row == nil || row.ID == 0 {
		return
	}
	pass, warn, fail, unknown := inspectionCounts(checks)
	checkJSON, _ := json.Marshal(checks)
	ctx, cancel := writeContext(context.Background())
	defer cancel()
	_ = s.db.WithContext(ctx).Model(&Run{}).Where("id = ?", row.ID).Updates(map[string]interface{}{
		"result":         result,
		"overall_status": overall,
		"error_key":      errorKey,
		"check_count":    len(checks),
		"pass_count":     pass,
		"warn_count":     warn,
		"fail_count":     fail,
		"unknown_count":  unknown,
		"duration_ms":    durationMs,
		"checks":         checkJSON,
	}).Error
}

func (s *Service) target(ctx context.Context, tenantID, hostID uint64, dataScope *common.DataScopeReq) (*host.RemoteTarget, uint64, error) {
	if s == nil || s.hosts == nil || s.provider == nil {
		return nil, 0, remoteaccess.ErrConnectionFailed
	}
	if s.db == nil {
		return nil, 0, ErrHistoryFailed
	}
	if ctx == nil {
		ctx = context.Background()
	}
	resolved, err := s.hosts.ResolveRemoteTarget(ctx, hostID, dataScope)
	if err != nil {
		return nil, 0, err
	}
	if resolved == nil || resolved.HostID == 0 {
		return nil, 0, errors.New("business.cmdb.host.notFound")
	}
	evTenant := resolved.TenantID
	if evTenant == 0 {
		evTenant = tenantID
	}
	return resolved, evTenant, nil
}

// Run executes the fixed read-only Linux baseline on an authorized host.
func (s *Service) Run(ctx context.Context, tenantID, userID, hostID uint64, dataScope *common.DataScopeReq) (*RunResponse, error) {
	target, evTenant, err := s.target(ctx, tenantID, hostID, dataScope)
	if err != nil {
		return nil, err
	}
	if osName := strings.ToLower(strings.TrimSpace(target.OS)); osName != "" && osName != "linux" {
		return nil, ErrUnsupportedOS
	}
	actor := strconv.FormatUint(userID, 10)
	started := time.Now()
	row := Run{
		TenantID:   evTenant,
		HostID:     target.HostID,
		Actor:      actor,
		Profile:    ProfileLinuxBaselineV1,
		Result:     resultRunning,
		OccurredAt: started,
	}
	writeCtx, cancel := writeContext(ctx)
	err = s.db.WithContext(writeCtx).Create(&row).Error
	cancel()
	if err != nil {
		return nil, ErrHistoryFailed
	}
	remoteTarget := remoteaccess.Target{
		TenantID:           evTenant,
		HostID:             target.HostID,
		Hostname:           target.Hostname,
		Address:            target.Address,
		HostKeyFingerprint: target.HostKeyFingerprint,
		BusinessScopeID:    target.BusinessScopeID,
		CredentialRefID:    target.CredentialRefID,
		DataScope:          dataScope,
		OS:                 target.OS,
	}
	result, err := s.provider.Run(ctx, remoteTarget, actor, remoteaccess.CommandRequest{
		Command:        linuxBaselineScript,
		AuditOperation: "inspection.execute",
	})
	elapsed := time.Since(started).Milliseconds()
	if err != nil {
		status, errorKey := runOutcome(err)
		s.finalize(&row, status, "", errorKey, nil, elapsed)
		return nil, err
	}
	duration := result.DurationMs
	if duration <= 0 {
		duration = elapsed
	}
	if result.Truncated {
		s.finalize(&row, remoteaccess.ResultFailed, "", KeyOutputTruncated, nil, duration)
		return nil, ErrOutputTruncated
	}
	if result.ExitCode != 0 {
		s.finalize(&row, remoteaccess.ResultFailed, "", KeyExecutionFailed, nil, duration)
		return nil, ErrExecutionFailed
	}
	checks, overall := parseInspectionOutput(result.Stdout)
	s.finalize(&row, remoteaccess.ResultSuccess, overall, "", checks, duration)
	pass, warn, fail, unknown := inspectionCounts(checks)
	return &RunResponse{
		ID:            row.ID,
		HostID:        target.HostID,
		Actor:         actor,
		Profile:       ProfileLinuxBaselineV1,
		Result:        remoteaccess.ResultSuccess,
		OverallStatus: overall,
		CheckCount:    len(checks),
		PassCount:     pass,
		WarnCount:     warn,
		FailCount:     fail,
		UnknownCount:  unknown,
		DurationMs:    duration,
		OccurredAt:    started.Format(time.RFC3339),
		Checks:        checks,
	}, nil
}

// GetRun returns one stored inspection snapshot inside the authorized host
// and tenant scope.
func (s *Service) GetRun(ctx context.Context, tenantID, hostID, runID uint64, dataScope *common.DataScopeReq) (*RunResponse, error) {
	target, evTenant, err := s.target(ctx, tenantID, hostID, dataScope)
	if err != nil {
		return nil, err
	}
	if runID == 0 {
		return nil, ErrNotFound
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var row Run
	err = s.db.WithContext(ctx).
		Where("id = ? AND host_id = ? AND tenant_id = ?", runID, target.HostID, evTenant).
		First(&row).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return runToResponse(&row), nil
}

func runToResponse(row *Run) *RunResponse {
	if row == nil {
		return nil
	}
	checks := make([]CheckResult, 0)
	if len(row.Checks) > 0 {
		_ = json.Unmarshal(row.Checks, &checks)
	}
	if checks == nil {
		checks = make([]CheckResult, 0)
	}
	return &RunResponse{
		ID:            row.ID,
		HostID:        row.HostID,
		Actor:         row.Actor,
		Profile:       row.Profile,
		Result:        row.Result,
		OverallStatus: row.OverallStatus,
		ErrorKey:      row.ErrorKey,
		CheckCount:    row.CheckCount,
		PassCount:     row.PassCount,
		WarnCount:     row.WarnCount,
		FailCount:     row.FailCount,
		UnknownCount:  row.UnknownCount,
		DurationMs:    row.DurationMs,
		OccurredAt:    formatInspectionTime(row.OccurredAt),
		Checks:        checks,
	}
}
