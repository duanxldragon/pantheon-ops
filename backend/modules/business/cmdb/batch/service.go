package batch

import (
	"context"
	"errors"
	"strings"
	"sync"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

const (
	// KeyHostsRequired is returned when a batch request selects no hosts.
	KeyHostsRequired = "business.cmdb.batch.hostsRequired"
	// KeyTooManyHosts is returned when a batch exceeds MaxHosts.
	KeyTooManyHosts = "business.cmdb.batch.tooManyHosts"
	// KeyInvalidHost is returned for zero or duplicate host IDs.
	KeyInvalidHost = "business.cmdb.batch.invalidHost"
	// KeyRequestFailed collapses unknown per-host failures without leaking details.
	KeyRequestFailed = "request.failed"
)

// CommandExecutor is implemented by the existing single-host command service.
type CommandExecutor interface {
	Execute(ctx context.Context, tenantID, userID, hostID uint64, req command.ExecuteRequest, dataScope *common.DataScopeReq) (*command.ExecuteResponse, error)
}

// InspectionExecutor is implemented by the existing fixed-baseline inspection service.
type InspectionExecutor interface {
	Run(ctx context.Context, tenantID, userID, hostID uint64, dataScope *common.DataScopeReq) (*inspection.RunResponse, error)
}

// Service validates batch input and fans out to the existing single-host
// services with bounded concurrency. It never duplicates authorization,
// credential, host-key or persistence logic.
type Service struct {
	commands    CommandExecutor
	inspections InspectionExecutor
	workers     int
}

// NewService builds the bounded CMDB batch service over the single-host services.
func NewService(commands CommandExecutor, inspections InspectionExecutor) *Service {
	return &Service{
		commands:    commands,
		inspections: inspections,
		workers:     WorkerConcurrency,
	}
}

func normalizeHostIDs(ids []uint64) ([]uint64, error) {
	if len(ids) == 0 {
		return nil, errors.New(KeyHostsRequired)
	}
	if len(ids) > MaxHosts {
		return nil, errors.New(KeyTooManyHosts)
	}
	normalized := make([]uint64, len(ids))
	seen := make(map[uint64]struct{}, len(ids))
	for i, id := range ids {
		if id == 0 {
			return nil, errors.New(KeyInvalidHost)
		}
		if _, duplicate := seen[id]; duplicate {
			return nil, errors.New(KeyInvalidHost)
		}
		seen[id] = struct{}{}
		normalized[i] = id
	}
	return normalized, nil
}

func validateCommand(req CommandRequest) (string, int, error) {
	text := strings.TrimSpace(req.Command)
	if err := remoteaccess.ValidateCommand(text, 8<<10); err != nil {
		return "", 0, err
	}
	timeoutSeconds := req.TimeoutSeconds
	if timeoutSeconds == 0 {
		timeoutSeconds = DefaultCommandTimeoutSeconds
	}
	if timeoutSeconds < 1 || timeoutSeconds > MaxCommandTimeoutSeconds {
		return "", 0, remoteaccess.ErrCommandInvalid
	}
	return text, timeoutSeconds, nil
}

func stableErrorKey(err error) string {
	if key := remote.ErrorKey(err); key != "" {
		return key
	}
	return KeyRequestFailed
}

func contextErrorKey(err error) string {
	if errors.Is(err, context.DeadlineExceeded) {
		return remoteaccess.KeyTimeout
	}
	return remoteaccess.KeyCancelled
}

func commandOutcome(key string) string {
	switch key {
	case remoteaccess.KeyTimeout:
		return remoteaccess.ResultTimeout
	case remoteaccess.KeyCancelled:
		return remoteaccess.ResultCancelled
	case remoteaccess.KeyCommandRequired, remoteaccess.KeyCommandInvalid, remoteaccess.KeyCommandTooLong, remoteaccess.KeyCommandTooMany:
		return remoteaccess.ResultRejected
	default:
		return remoteaccess.ResultFailed
	}
}

func inspectionOutcome(key string) string {
	switch key {
	case remoteaccess.KeyTimeout:
		return remoteaccess.ResultTimeout
	case remoteaccess.KeyCancelled:
		return remoteaccess.ResultCancelled
	case inspection.KeyUnsupportedOS, inspection.KeyOutputTruncated:
		return remoteaccess.ResultRejected
	default:
		return remoteaccess.ResultFailed
	}
}

func runOrdered[T any](ctx context.Context, hostIDs []uint64, workers int, fn func(context.Context, uint64) T) []T {
	if ctx == nil {
		ctx = context.Background()
	}
	if workers < 1 {
		workers = 1
	}
	results := make([]T, len(hostIDs))
	jobs := make(chan int, len(hostIDs))
	for i := range hostIDs {
		jobs <- i
	}
	close(jobs)
	var wg sync.WaitGroup
	for w := 0; w < workers && w < len(hostIDs); w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for index := range jobs {
				results[index] = fn(ctx, hostIDs[index])
			}
		}()
	}
	wg.Wait()
	return results
}

// ExecuteCommands validates one batch payload and runs each selected host
// through the existing single-host command service with worker=2. Per-host
// errors stay scoped to that host; only request-level input errors are returned.
func (s *Service) ExecuteCommands(
	ctx context.Context,
	tenantID, userID uint64,
	req CommandRequest,
	dataScope *common.DataScopeReq,
) (*CommandResponse, error) {
	if s == nil || s.commands == nil {
		return nil, errors.New(remoteaccess.KeyConnectionFailed)
	}
	hostIDs, err := normalizeHostIDs(req.HostIDs)
	if err != nil {
		return nil, err
	}
	commandText, timeoutSeconds, err := validateCommand(req)
	if err != nil {
		return nil, err
	}
	workers := s.workers
	if workers < 1 {
		workers = 1
	}
	results := runOrdered(ctx, hostIDs, workers, func(hostCtx context.Context, hostID uint64) CommandHostResult {
		if err := hostCtx.Err(); err != nil {
			key := contextErrorKey(err)
			return CommandHostResult{HostID: hostID, Result: commandOutcome(key), ErrorKey: key}
		}
		resp, runErr := s.commands.Execute(hostCtx, tenantID, userID, hostID, command.ExecuteRequest{
			Command:        commandText,
			TimeoutSeconds: timeoutSeconds,
		}, dataScope)
		if runErr != nil {
			key := stableErrorKey(runErr)
			return CommandHostResult{HostID: hostID, Result: commandOutcome(key), ErrorKey: key}
		}
		if resp == nil {
			return CommandHostResult{HostID: hostID, Result: remoteaccess.ResultFailed, ErrorKey: KeyRequestFailed}
		}
		result := resp.Result
		if result == "" {
			result = remoteaccess.ResultSuccess
		}
		return CommandHostResult{
			HostID:      hostID,
			Result:      result,
			ExitCode:    resp.ExitCode,
			Stdout:      resp.Stdout,
			Stderr:      resp.Stderr,
			Truncated:   resp.Truncated,
			OutputBytes: resp.OutputBytes,
			DurationMs:  resp.DurationMs,
			ErrorKey:    respErrorKey(resp),
		}
	})
	response := &CommandResponse{Requested: len(hostIDs), Results: results}
	for _, item := range results {
		if item.Result == remoteaccess.ResultSuccess {
			response.Succeeded++
		} else {
			response.Failed++
		}
	}
	return response, nil
}

func respErrorKey(resp *command.ExecuteResponse) string {
	if resp == nil || resp.Result == remoteaccess.ResultSuccess {
		return ""
	}
	return remoteaccess.KeyCommandNonZeroExit
}

// RunInspections validates one batch payload and runs the fixed read-only
// baseline on each selected host through the existing inspection service.
func (s *Service) RunInspections(
	ctx context.Context,
	tenantID, userID uint64,
	req InspectionRequest,
	dataScope *common.DataScopeReq,
) (*InspectionResponse, error) {
	if s == nil || s.inspections == nil {
		return nil, errors.New(remoteaccess.KeyConnectionFailed)
	}
	hostIDs, err := normalizeHostIDs(req.HostIDs)
	if err != nil {
		return nil, err
	}
	workers := s.workers
	if workers < 1 {
		workers = 1
	}
	results := runOrdered(ctx, hostIDs, workers, func(hostCtx context.Context, hostID uint64) InspectionHostResult {
		if err := hostCtx.Err(); err != nil {
			key := contextErrorKey(err)
			return InspectionHostResult{HostID: hostID, Result: inspectionOutcome(key), ErrorKey: key, Checks: []inspection.CheckResult{}}
		}
		resp, runErr := s.inspections.Run(hostCtx, tenantID, userID, hostID, dataScope)
		if runErr != nil {
			key := stableErrorKey(runErr)
			return InspectionHostResult{HostID: hostID, Result: inspectionOutcome(key), ErrorKey: key, Checks: []inspection.CheckResult{}}
		}
		if resp == nil {
			return InspectionHostResult{HostID: hostID, Result: remoteaccess.ResultFailed, ErrorKey: KeyRequestFailed, Checks: []inspection.CheckResult{}}
		}
		result := resp.Result
		if result == "" {
			result = remoteaccess.ResultSuccess
		}
		checks := resp.Checks
		if checks == nil {
			checks = []inspection.CheckResult{}
		}
		return InspectionHostResult{
			HostID:        hostID,
			Result:        result,
			RunID:         resp.ID,
			OverallStatus: resp.OverallStatus,
			ErrorKey:      resp.ErrorKey,
			CheckCount:    resp.CheckCount,
			PassCount:     resp.PassCount,
			WarnCount:     resp.WarnCount,
			FailCount:     resp.FailCount,
			UnknownCount:  resp.UnknownCount,
			DurationMs:    resp.DurationMs,
			Checks:        checks,
		}
	})
	response := &InspectionResponse{Requested: len(hostIDs), Results: results}
	for _, item := range results {
		if item.Result == remoteaccess.ResultSuccess {
			response.Succeeded++
		} else {
			response.Failed++
		}
	}
	return response, nil
}
