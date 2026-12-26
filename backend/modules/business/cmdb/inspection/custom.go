package inspection

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

const (
	// KeyInvalidCustom is returned when a DSL inspection request is malformed
	// or exceeds the bounded check limits.
	KeyInvalidCustom = "business.cmdb.inspection.invalidCustom"
	maxCustomChecks  = 5
	maxCustomCommand = 8 << 10
)

var (
	// ErrInvalidCustom reports a malformed or out-of-bounds inspection DSL
	// request before any inspection row or remote connection is created.
	ErrInvalidCustom = errors.New(KeyInvalidCustom)
	// customCheckIDRe matches stable per-check identifiers.
	customCheckIDRe = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,31}$`)
)

func validCustomCheck(check CustomCheckSpec, seen map[string]struct{}) bool {
	if !customCheckIDRe.MatchString(check.ID) {
		return false
	}
	if _, duplicate := seen[check.ID]; duplicate {
		return false
	}
	seen[check.ID] = struct{}{}
	command := strings.TrimSpace(check.Command)
	if command == "" || len(command) > maxCustomCommand || strings.ContainsRune(command, '\x00') {
		return false
	}
	if check.ExpectExitCode < 0 || check.ExpectExitCode > 255 {
		return false
	}
	return len(check.ExpectContains) <= 256 && !strings.ContainsAny(check.ExpectContains, "\x00\r\n")
}

func validateCustomRequest(req CustomInspectionRequest) (string, int, error) {
	profile := strings.TrimSpace(req.Profile)
	if profile == "" || len(profile) > 64 {
		return "", 0, ErrInvalidCustom
	}
	if len(req.Checks) == 0 || len(req.Checks) > maxCustomChecks {
		return "", 0, ErrInvalidCustom
	}
	timeout := req.TimeoutSeconds
	if timeout < 1 || timeout > 60 {
		return "", 0, ErrInvalidCustom
	}
	seen := make(map[string]struct{}, len(req.Checks))
	for _, check := range req.Checks {
		if !validCustomCheck(check, seen) {
			return "", 0, ErrInvalidCustom
		}
	}
	return profile, timeout, nil
}

func customCheckResult(spec CustomCheckSpec, result remoteaccess.CommandResult) CheckResult {
	status := CheckStatusPass
	summary := fmt.Sprintf("exit %d", result.ExitCode)
	if result.ExitCode != spec.ExpectExitCode {
		summary = fmt.Sprintf("exit %d (expected %d)", result.ExitCode, spec.ExpectExitCode)
		if spec.WarnOnly {
			status = CheckStatusWarn
		} else {
			status = CheckStatusFail
		}
	} else if spec.ExpectContains != "" {
		if strings.Contains(result.Stdout, spec.ExpectContains) {
			summary = fmt.Sprintf("exit %d, expected output matched", result.ExitCode)
		} else {
			summary = fmt.Sprintf("exit %d, expected output not found", result.ExitCode)
			if spec.WarnOnly {
				status = CheckStatusWarn
			} else {
				status = CheckStatusFail
			}
		}
	}
	return checkResult(spec.ID, status, summary)
}

// RunCustom executes a bounded declaration of inspection checks over the
// shared CommandProvider. It persists one inspection run snapshot using the
// existing metadata-only Run table; raw command text and output are never
// stored (only stable check statuses and fixed summary text).
func (s *Service) RunCustom(
	ctx context.Context,
	tenantID, userID, hostID uint64,
	req CustomInspectionRequest,
	dataScope *common.DataScopeReq,
) (*RunResponse, error) {
	profile, timeoutSeconds, err := validateCustomRequest(req)
	if err != nil {
		return nil, err
	}
	target, evTenant, err := s.target(ctx, tenantID, hostID, dataScope)
	if err != nil {
		return nil, err
	}
	if osName := strings.ToLower(strings.TrimSpace(target.OS)); osName != "" && osName != "linux" {
		return nil, ErrUnsupportedOS
	}
	if ctx == nil {
		ctx = context.Background()
	}
	actor := strconv.FormatUint(userID, 10)
	started := time.Now()
	row := Run{
		TenantID:   evTenant,
		HostID:     target.HostID,
		Actor:      actor,
		Profile:    profile,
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
	checks := make([]CheckResult, 0, len(req.Checks))
	for _, spec := range req.Checks {
		result, runErr := s.provider.Run(ctx, remoteTarget, actor, remoteaccess.CommandRequest{
			Command:        strings.TrimSpace(spec.Command),
			Timeout:        time.Duration(timeoutSeconds) * time.Second,
			AuditOperation: "inspection.execute",
		})
		elapsed := time.Since(started).Milliseconds()
		if runErr != nil {
			status, errorKey := runOutcome(runErr)
			s.finalize(&row, status, "", errorKey, nil, elapsed)
			return nil, runErr
		}
		if result.Truncated {
			s.finalize(&row, remoteaccess.ResultFailed, "", KeyOutputTruncated, nil, elapsed)
			return nil, ErrOutputTruncated
		}
		checks = append(checks, customCheckResult(spec, result))
	}
	elapsed := time.Since(started).Milliseconds()
	overall := overallInspectionStatus(checks)
	s.finalize(&row, remoteaccess.ResultSuccess, overall, "", checks, elapsed)
	pass, warn, fail, unknown := inspectionCounts(checks)
	return &RunResponse{
		ID:            row.ID,
		HostID:        target.HostID,
		Actor:         actor,
		Profile:       profile,
		Result:        remoteaccess.ResultSuccess,
		OverallStatus: overall,
		CheckCount:    len(checks),
		PassCount:     pass,
		WarnCount:     warn,
		FailCount:     fail,
		UnknownCount:  unknown,
		DurationMs:    elapsed,
		OccurredAt:    started.Format(time.RFC3339),
		Checks:        checks,
	}, nil
}
