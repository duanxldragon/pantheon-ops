package command

import (
	"context"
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
	// KeyHistoryFailed is returned when execution metadata cannot be persisted
	// before a command runs. The command is not executed in that case.
	KeyHistoryFailed = "business.cmdb.command.historyFailed"

	// ResultRunning marks the pre-execution metadata row while the SSH command
	// is in flight. It is finalized on every normal return path.
	ResultRunning = "running"
)

// HostResolver authorizes a host inside the caller's tenant and DataScope.
type HostResolver interface {
	ResolveRemoteTarget(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*host.RemoteTarget, error)
}

// Service authorizes host access, runs bounded non-interactive commands through
// the shared CommandProvider and persists metadata-only execution outcomes.
type Service struct {
	db       *gorm.DB
	hosts    HostResolver
	provider remoteaccess.CommandProvider
	limits   remoteaccess.Limits
}

// NewService builds the CMDB single-host command service.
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

// Migrate ensures the command execution metadata table exists for tests and
// AutoMigrate deployments; production schema changes also ship SQL 000056.
func (s *Service) Migrate() error {
	if s == nil || s.db == nil {
		return nil
	}
	return s.db.AutoMigrate(&Execution{})
}

func writeContext(ctx context.Context) (context.Context, context.CancelFunc) {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
}

func commandErrorKey(err error) string {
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

func executionOutcome(err error, fallbackKey string) (string, string) {
	key := commandErrorKey(err)
	if key == "" {
		key = fallbackKey
	}
	switch key {
	case remoteaccess.KeyTimeout:
		return remoteaccess.ResultTimeout, key
	case remoteaccess.KeyCancelled:
		return remoteaccess.ResultCancelled, key
	case remoteaccess.KeyCommandRequired, remoteaccess.KeyCommandInvalid, remoteaccess.KeyCommandTooLong, remoteaccess.KeyCommandTooMany:
		return remoteaccess.ResultRejected, key
	default:
		return remoteaccess.ResultFailed, key
	}
}

func (s *Service) finalize(row *Execution, result string, exitCode int, outputBytes int64, truncated bool, durationMs int64, errorKey string) {
	if s == nil || s.db == nil || row == nil || row.ID == 0 {
		return
	}
	ctx, cancel := writeContext(context.Background())
	defer cancel()
	_ = s.db.WithContext(ctx).Model(&Execution{}).Where("id = ?", row.ID).Updates(map[string]interface{}{
		"result":       result,
		"exit_code":    exitCode,
		"output_bytes": outputBytes,
		"truncated":    truncated,
		"duration_ms":  durationMs,
		"error_key":    errorKey,
	}).Error
}

// Execute runs one command on an authorized host and returns its transient
// output. Only metadata (result, exit code, byte count, truncation, duration,
// stable error key) is stored in history; command text and output are never
// persisted, logged or included in events.
func (s *Service) Execute(ctx context.Context, tenantID, userID, hostID uint64, req ExecuteRequest, dataScope *common.DataScopeReq) (*ExecuteResponse, error) {
	if s == nil || s.hosts == nil || s.provider == nil {
		return nil, remoteaccess.ErrConnectionFailed
	}
	if s.db == nil {
		return nil, errors.New(KeyHistoryFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	commandText := strings.TrimSpace(req.Command)
	if err := remoteaccess.ValidateCommand(commandText, s.limits.MaxCommandBytes); err != nil {
		return nil, err
	}
	maxSeconds := int(s.limits.CommandMaxDuration / time.Second)
	if req.TimeoutSeconds < 0 || req.TimeoutSeconds > maxSeconds {
		return nil, remoteaccess.ErrCommandInvalid
	}
	target, err := s.hosts.ResolveRemoteTarget(ctx, hostID, dataScope)
	if err != nil {
		return nil, err
	}
	if target == nil || target.HostID == 0 {
		return nil, errors.New("business.cmdb.host.notFound")
	}
	evTenant := target.TenantID
	if evTenant == 0 {
		evTenant = tenantID
	}
	actor := strconv.FormatUint(userID, 10)
	started := time.Now()
	row := Execution{
		TenantID:   evTenant,
		HostID:     target.HostID,
		Actor:      actor,
		Result:     ResultRunning,
		OccurredAt: started,
	}
	writeCtx, cancel := writeContext(ctx)
	err = s.db.WithContext(writeCtx).Create(&row).Error
	cancel()
	if err != nil {
		return nil, errors.New(KeyHistoryFailed)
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
	timeout := time.Duration(req.TimeoutSeconds) * time.Second
	result, err := s.provider.Run(ctx, remoteTarget, actor, remoteaccess.CommandRequest{
		Command:        commandText,
		Timeout:        timeout,
		AuditOperation: "command.execute",
	})
	elapsed := time.Since(started).Milliseconds()
	if err != nil {
		resultStatus, errorKey := executionOutcome(err, remoteaccess.KeyConnectionFailed)
		s.finalize(&row, resultStatus, 0, 0, false, elapsed, errorKey)
		return nil, err
	}
	resultStatus := remoteaccess.ResultSuccess
	errorKey := ""
	if result.ExitCode != 0 {
		resultStatus = remoteaccess.ResultFailed
		errorKey = remoteaccess.KeyCommandNonZeroExit
	}
	duration := result.DurationMs
	if duration <= 0 {
		duration = elapsed
	}
	s.finalize(&row, resultStatus, result.ExitCode, result.OutputBytes, result.Truncated, duration, errorKey)
	return &ExecuteResponse{
		ID:          row.ID,
		HostID:      target.HostID,
		Result:      resultStatus,
		ExitCode:    result.ExitCode,
		Stdout:      result.Stdout,
		Stderr:      result.Stderr,
		Truncated:   result.Truncated,
		OutputBytes: result.OutputBytes,
		DurationMs:  duration,
		OccurredAt:  started.Format(time.RFC3339),
	}, nil
}
