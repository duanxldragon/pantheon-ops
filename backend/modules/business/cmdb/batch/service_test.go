package batch

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

type fakeCommandExecutor struct {
	mu        sync.Mutex
	active    int
	maxActive int
	calls     []fakeCommandCall
	run       func(ctx context.Context, call fakeCommandCall) (*command.ExecuteResponse, error)
}

type fakeCommandCall struct {
	tenantID  uint64
	userID    uint64
	hostID    uint64
	req       command.ExecuteRequest
	dataScope *common.DataScopeReq
}

func (f *fakeCommandExecutor) Execute(
	ctx context.Context,
	tenantID, userID, hostID uint64,
	req command.ExecuteRequest,
	dataScope *common.DataScopeReq,
) (*command.ExecuteResponse, error) {
	call := fakeCommandCall{tenantID: tenantID, userID: userID, hostID: hostID, req: req, dataScope: dataScope}
	f.mu.Lock()
	f.active++
	if f.active > f.maxActive {
		f.maxActive = f.active
	}
	f.calls = append(f.calls, call)
	f.mu.Unlock()
	defer func() {
		f.mu.Lock()
		f.active--
		f.mu.Unlock()
	}()
	if f.run != nil {
		return f.run(ctx, call)
	}
	return &command.ExecuteResponse{Result: remoteaccess.ResultSuccess}, nil
}

func (f *fakeCommandExecutor) snapshot() ([]fakeCommandCall, int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]fakeCommandCall(nil), f.calls...), f.maxActive
}

type fakeInspectionExecutor struct {
	mu        sync.Mutex
	active    int
	maxActive int
	calls     []fakeInspectionCall
	run       func(ctx context.Context, call fakeInspectionCall) (*inspection.RunResponse, error)
}

type fakeInspectionCall struct {
	tenantID  uint64
	userID    uint64
	hostID    uint64
	dataScope *common.DataScopeReq
}

func (f *fakeInspectionExecutor) Run(
	ctx context.Context,
	tenantID, userID, hostID uint64,
	dataScope *common.DataScopeReq,
) (*inspection.RunResponse, error) {
	call := fakeInspectionCall{tenantID: tenantID, userID: userID, hostID: hostID, dataScope: dataScope}
	f.mu.Lock()
	f.active++
	if f.active > f.maxActive {
		f.maxActive = f.active
	}
	f.calls = append(f.calls, call)
	f.mu.Unlock()
	defer func() {
		f.mu.Lock()
		f.active--
		f.mu.Unlock()
	}()
	if f.run != nil {
		return f.run(ctx, call)
	}
	return &inspection.RunResponse{Result: remoteaccess.ResultSuccess, Checks: []inspection.CheckResult{}}, nil
}

func (f *fakeInspectionExecutor) snapshot() ([]fakeInspectionCall, int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]fakeInspectionCall(nil), f.calls...), f.maxActive
}

func TestExecuteCommandsValidatesBeforeCallingExecutor(t *testing.T) {
	executor := &fakeCommandExecutor{}
	service := NewService(executor, &fakeInspectionExecutor{})
	if service.workers != WorkerConcurrency {
		t.Fatalf("default workers = %d, want %d", service.workers, WorkerConcurrency)
	}
	scope := &common.DataScopeReq{IsAdmin: true}
	tooMany := make([]uint64, MaxHosts+1)
	for i := range tooMany {
		tooMany[i] = uint64(i + 1)
	}
	cases := []struct {
		name string
		req  CommandRequest
		want string
	}{
		{name: "empty hosts", req: CommandRequest{Command: "id"}, want: KeyHostsRequired},
		{name: "too many hosts", req: CommandRequest{HostIDs: tooMany, Command: "id"}, want: KeyTooManyHosts},
		{name: "zero host", req: CommandRequest{HostIDs: []uint64{0}, Command: "id"}, want: KeyInvalidHost},
		{name: "duplicate host", req: CommandRequest{HostIDs: []uint64{4, 4}, Command: "id"}, want: KeyInvalidHost},
		{name: "empty command", req: CommandRequest{HostIDs: []uint64{4}, Command: "   "}, want: remoteaccess.KeyCommandRequired},
		{name: "overlong command", req: CommandRequest{HostIDs: []uint64{4}, Command: strings.Repeat("a", 9000)}, want: remoteaccess.KeyCommandTooLong},
		{name: "negative timeout", req: CommandRequest{HostIDs: []uint64{4}, Command: "id", TimeoutSeconds: -1}, want: remoteaccess.KeyCommandInvalid},
		{name: "timeout above batch max", req: CommandRequest{HostIDs: []uint64{4}, Command: "id", TimeoutSeconds: MaxCommandTimeoutSeconds + 1}, want: remoteaccess.KeyCommandInvalid},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := service.ExecuteCommands(context.Background(), 3, 7, tc.req, scope)
			if err == nil || err.Error() != tc.want {
				t.Fatalf("error = %v, want key %q", err, tc.want)
			}
		})
	}
	calls, _ := executor.snapshot()
	if len(calls) != 0 {
		t.Fatalf("executor called %d times for invalid requests", len(calls))
	}
}

func TestExecuteCommandsRunsInOrderWithBoundedConcurrencyAndTransientOutput(t *testing.T) {
	executor := &fakeCommandExecutor{}
	executor.run = func(_ context.Context, call fakeCommandCall) (*command.ExecuteResponse, error) {
		time.Sleep(25 * time.Millisecond)
		return &command.ExecuteResponse{
			ID:          call.hostID * 10,
			HostID:      call.hostID,
			Result:      remoteaccess.ResultSuccess,
			ExitCode:    0,
			Stdout:      "stdout-" + string(rune('0'+call.hostID)),
			Stderr:      "stderr-" + string(rune('0'+call.hostID)),
			OutputBytes: int64(call.hostID),
			DurationMs:  int64(call.hostID * 2),
		}, nil
	}
	service := NewService(executor, &fakeInspectionExecutor{})
	scope := &common.DataScopeReq{IsAdmin: true, DeptID: 9}
	resp, err := service.ExecuteCommands(context.Background(), 33, 7, CommandRequest{
		HostIDs:        []uint64{3, 1, 2},
		Command:        "  printf batch  ",
		TimeoutSeconds: 45,
	}, scope)
	if err != nil {
		t.Fatalf("execute batch commands: %v", err)
	}
	if resp.Requested != 3 || resp.Succeeded != 3 || resp.Failed != 0 || len(resp.Results) != 3 {
		t.Fatalf("unexpected batch response summary: %+v", resp)
	}
	for i, hostID := range []uint64{3, 1, 2} {
		item := resp.Results[i]
		if item.HostID != hostID || item.Result != remoteaccess.ResultSuccess ||
			item.Stdout != "stdout-"+string(rune('0'+hostID)) ||
			item.Stderr != "stderr-"+string(rune('0'+hostID)) || item.OutputBytes != int64(hostID) {
			t.Fatalf("unexpected ordered result %d: %+v", i, item)
		}
	}
	calls, maxActive := executor.snapshot()
	if len(calls) != 3 || maxActive > WorkerConcurrency || maxActive < 2 {
		t.Fatalf("unexpected concurrency calls=%d maxActive=%d", len(calls), maxActive)
	}
	for _, call := range calls {
		if call.tenantID != 33 || call.userID != 7 || call.dataScope != scope ||
			call.req.Command != "printf batch" || call.req.TimeoutSeconds != 45 {
			t.Fatalf("unexpected executor call: %+v", call)
		}
	}
}

func TestExecuteCommandsDefaultTimeoutAndPerHostFailures(t *testing.T) {
	executor := &fakeCommandExecutor{}
	executor.run = func(_ context.Context, call fakeCommandCall) (*command.ExecuteResponse, error) {
		switch call.hostID {
		case 1:
			return &command.ExecuteResponse{Result: remoteaccess.ResultSuccess, Stdout: "ok"}, nil
		case 2:
			return nil, remoteaccess.ErrTimeout
		case 3:
			return nil, errors.New("business.cmdb.remote.hostKeyMismatch")
		case 4:
			return nil, errors.New("raw provider error must not leak")
		case 5:
			return &command.ExecuteResponse{Result: remoteaccess.ResultFailed, ExitCode: 7, Stderr: "bad"}, nil
		default:
			return nil, errors.New("business.cmdb.host.notFound")
		}
	}
	service := NewService(executor, &fakeInspectionExecutor{})
	resp, err := service.ExecuteCommands(context.Background(), 33, 7, CommandRequest{
		HostIDs: []uint64{1, 2, 3, 4, 5, 6},
		Command: "id",
	}, nil)
	if err != nil {
		t.Fatalf("execute batch commands: %v", err)
	}
	if resp.Requested != 6 || resp.Succeeded != 1 || resp.Failed != 5 {
		t.Fatalf("unexpected summary: %+v", resp)
	}
	wants := []struct {
		result   string
		errorKey string
		exitCode int
	}{
		{remoteaccess.ResultSuccess, "", 0},
		{remoteaccess.ResultTimeout, remoteaccess.KeyTimeout, 0},
		{remoteaccess.ResultFailed, "business.cmdb.remote.hostKeyMismatch", 0},
		{remoteaccess.ResultFailed, "request.failed", 0},
		{remoteaccess.ResultFailed, remoteaccess.KeyCommandNonZeroExit, 7},
		{remoteaccess.ResultFailed, "business.cmdb.host.notFound", 0},
	}
	for i, want := range wants {
		item := resp.Results[i]
		if item.HostID != uint64(i+1) || item.Result != want.result || item.ErrorKey != want.errorKey || item.ExitCode != want.exitCode {
			t.Fatalf("result %d = %+v, want %+v", i, item, want)
		}
	}
	calls, _ := executor.snapshot()
	for _, call := range calls {
		if call.req.TimeoutSeconds != DefaultCommandTimeoutSeconds {
			t.Fatalf("default timeout = %d, want %d", call.req.TimeoutSeconds, DefaultCommandTimeoutSeconds)
		}
	}
}

func TestExecuteCommandsCancelledContextSkipsExecutor(t *testing.T) {
	executor := &fakeCommandExecutor{}
	service := NewService(executor, &fakeInspectionExecutor{})
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	resp, err := service.ExecuteCommands(ctx, 33, 7, CommandRequest{HostIDs: []uint64{1, 2}, Command: "id"}, nil)
	if err != nil {
		t.Fatalf("cancelled batch returned request error: %v", err)
	}
	if resp.Succeeded != 0 || resp.Failed != 2 {
		t.Fatalf("unexpected cancelled summary: %+v", resp)
	}
	for _, item := range resp.Results {
		if item.Result != remoteaccess.ResultCancelled || item.ErrorKey != remoteaccess.KeyCancelled {
			t.Fatalf("unexpected cancelled item: %+v", item)
		}
	}
	if calls, _ := executor.snapshot(); len(calls) != 0 {
		t.Fatalf("executor called %d times for cancelled context", len(calls))
	}
}

func TestRunInspectionsValidatesInput(t *testing.T) {
	service := NewService(&fakeCommandExecutor{}, &fakeInspectionExecutor{})
	scope := &common.DataScopeReq{IsAdmin: true}
	for _, tc := range []struct {
		name string
		req  InspectionRequest
		want string
	}{
		{name: "empty hosts", req: InspectionRequest{}, want: KeyHostsRequired},
		{name: "zero host", req: InspectionRequest{HostIDs: []uint64{0}}, want: KeyInvalidHost},
		{name: "duplicate host", req: InspectionRequest{HostIDs: []uint64{2, 2}}, want: KeyInvalidHost},
		{name: "too many hosts", req: InspectionRequest{HostIDs: make([]uint64, MaxHosts+1)}, want: KeyTooManyHosts},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := service.RunInspections(context.Background(), 3, 7, tc.req, scope); err == nil || err.Error() != tc.want {
				t.Fatalf("error = %v, want %q", err, tc.want)
			}
		})
	}
}

func TestRunInspectionsMapsHostOutcomes(t *testing.T) {
	executor := &fakeInspectionExecutor{}
	service := NewService(&fakeCommandExecutor{}, executor)
	scope := &common.DataScopeReq{IsAdmin: true}
	executor.run = func(_ context.Context, call fakeInspectionCall) (*inspection.RunResponse, error) {
		time.Sleep(20 * time.Millisecond)
		switch call.hostID {
		case 1:
			return &inspection.RunResponse{
				ID: 91, HostID: 1, Result: remoteaccess.ResultSuccess, OverallStatus: "pass",
				CheckCount: 5, PassCount: 4, WarnCount: 1, DurationMs: 25,
				Checks: []inspection.CheckResult{{ID: "system", Status: "pass", Summary: "linux"}},
			}, nil
		case 2:
			return nil, inspection.ErrUnsupportedOS
		case 3:
			return nil, remoteaccess.ErrTimeout
		case 4:
			return nil, errors.New("unexpected internal detail")
		default:
			return nil, inspection.ErrHistoryFailed
		}
	}
	resp, err := service.RunInspections(context.Background(), 33, 7, InspectionRequest{HostIDs: []uint64{1, 2, 3, 4, 5}}, scope)
	if err != nil {
		t.Fatalf("run batch inspections: %v", err)
	}
	if resp.Requested != 5 || resp.Succeeded != 1 || resp.Failed != 4 || len(resp.Results) != 5 {
		t.Fatalf("unexpected inspection summary: %+v", resp)
	}
	first := resp.Results[0]
	if first.HostID != 1 || first.Result != remoteaccess.ResultSuccess || first.RunID != 91 ||
		first.OverallStatus != "pass" || first.CheckCount != 5 || first.PassCount != 4 ||
		first.WarnCount != 1 || len(first.Checks) != 1 || first.Checks[0].ID != "system" {
		t.Fatalf("unexpected inspection success result: %+v", first)
	}
	wants := []struct {
		result   string
		errorKey string
	}{
		{remoteaccess.ResultRejected, inspection.KeyUnsupportedOS},
		{remoteaccess.ResultTimeout, remoteaccess.KeyTimeout},
		{remoteaccess.ResultFailed, "request.failed"},
		{remoteaccess.ResultFailed, inspection.KeyHistoryFailed},
	}
	for i, want := range wants {
		item := resp.Results[i+1]
		if item.Result != want.result || item.ErrorKey != want.errorKey || len(item.Checks) != 0 {
			t.Fatalf("inspection result %d = %+v, want %+v", i+1, item, want)
		}
	}
	calls, maxActive := executor.snapshot()
	if len(calls) != 5 || maxActive > WorkerConcurrency {
		t.Fatalf("unexpected inspection calls=%d maxActive=%d", len(calls), maxActive)
	}
}

func TestBatchServiceInvalidDependenciesFailClosed(t *testing.T) {
	var nilService *Service
	if _, err := nilService.ExecuteCommands(context.Background(), 1, 2, CommandRequest{HostIDs: []uint64{1}, Command: "id"}, nil); err == nil {
		t.Fatal("nil service executed batch command")
	}
	service := NewService(nil, nil)
	if _, err := service.ExecuteCommands(context.Background(), 1, 2, CommandRequest{HostIDs: []uint64{1}, Command: "id"}, nil); err == nil {
		t.Fatal("service without command executor succeeded")
	}
	if _, err := service.RunInspections(context.Background(), 1, 2, InspectionRequest{HostIDs: []uint64{1}}, nil); err == nil {
		t.Fatal("service without inspection executor succeeded")
	}
}
