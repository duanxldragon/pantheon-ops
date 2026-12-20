package command

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

type fakeCommandHostResolver struct {
	target *host.RemoteTarget
	err    error
	calls  int
}

func (f *fakeCommandHostResolver) ResolveRemoteTarget(_ context.Context, id uint64, _ *common.DataScopeReq) (*host.RemoteTarget, error) {
	f.calls++
	if f.err != nil {
		return nil, f.err
	}
	if f.target == nil || f.target.HostID != id {
		return nil, errors.New("business.cmdb.host.notFound")
	}
	return f.target, nil
}

type fakeCommandProvider struct {
	req    remoteaccess.CommandRequest
	result remoteaccess.CommandResult
	err    error
	calls  int
}

func (f *fakeCommandProvider) Run(_ context.Context, _ remoteaccess.Target, _ string, req remoteaccess.CommandRequest) (remoteaccess.CommandResult, error) {
	f.calls++
	f.req = req
	return f.result, f.err
}

func newCommandTestService(t *testing.T) (*Service, *fakeCommandHostResolver, *fakeCommandProvider) {
	t.Helper()
	db := testmysql.Open(t)
	resolver := &fakeCommandHostResolver{target: &host.RemoteTarget{
		HostID: 5, TenantID: 33, Hostname: "host-a", Address: "127.0.0.1:22",
		HostKeyFingerprint: "SHA256:trusted", BusinessScopeID: 9, CredentialRefID: 11, OS: "linux",
	}}
	provider := &fakeCommandProvider{}
	service := NewService(db, resolver, provider, remoteaccess.DefaultLimits())
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate command service: %v", err)
	}
	return service, resolver, provider
}

func TestExecutePersistsMetadataOnlyAndReturnsTransientOutput(t *testing.T) {
	service, _, provider := newCommandTestService(t)
	const stdoutSentinel = "command-stdout-sentinel"
	const stderrSentinel = "command-stderr-sentinel"
	provider.result = remoteaccess.CommandResult{
		ExitCode: 0, Stdout: stdoutSentinel, Stderr: stderrSentinel,
		OutputBytes: int64(len(stdoutSentinel) + len(stderrSentinel)),
		DurationMs:  25,
	}
	resp, err := service.Execute(context.Background(), 33, 7, 5, ExecuteRequest{Command: "echo secret-command-sentinel", TimeoutSeconds: 12}, nil)
	if err != nil {
		t.Fatalf("execute command: %v", err)
	}
	if resp.ID == 0 || resp.Result != remoteaccess.ResultSuccess || resp.ExitCode != 0 ||
		resp.Stdout != stdoutSentinel || resp.Stderr != stderrSentinel || resp.DurationMs != 25 {
		t.Fatalf("unexpected response: %+v", resp)
	}
	if provider.req.Command != "echo secret-command-sentinel" || provider.req.AuditOperation != "command.execute" {
		t.Fatalf("unexpected provider request: %+v", provider.req)
	}
	var row Execution
	if err := service.db.First(&row, resp.ID).Error; err != nil {
		t.Fatalf("load execution row: %v", err)
	}
	if row.TenantID != 33 || row.HostID != 5 || row.Actor != "7" || row.Result != remoteaccess.ResultSuccess ||
		row.ExitCode != 0 || row.OutputBytes != resp.OutputBytes || row.DurationMs != 25 || row.ErrorKey != "" {
		t.Fatalf("unexpected execution metadata: %+v", row)
	}
	raw, err := json.Marshal(row)
	if err != nil {
		t.Fatalf("marshal row: %v", err)
	}
	for _, forbidden := range []string{"secret-command-sentinel", stdoutSentinel, stderrSentinel, "127.0.0.1"} {
		if strings.Contains(string(raw), forbidden) {
			t.Fatalf("sensitive value %q found in command execution row: %s", forbidden, raw)
		}
	}
}

func TestExecuteRecordsNonZeroExitAndFailureOutcomes(t *testing.T) {
	service, _, provider := newCommandTestService(t)
	provider.result = remoteaccess.CommandResult{ExitCode: 7, Stdout: "partial", OutputBytes: 7, DurationMs: 15}
	resp, err := service.Execute(context.Background(), 33, 7, 5, ExecuteRequest{Command: "exit 7"}, nil)
	if err != nil {
		t.Fatalf("execute non-zero command: %v", err)
	}
	if resp.Result != remoteaccess.ResultFailed || resp.ExitCode != 7 {
		t.Fatalf("unexpected non-zero response: %+v", resp)
	}
	var row Execution
	if err := service.db.First(&row, resp.ID).Error; err != nil {
		t.Fatalf("load non-zero row: %v", err)
	}
	if row.Result != remoteaccess.ResultFailed || row.ErrorKey != remoteaccess.KeyCommandNonZeroExit || row.ExitCode != 7 {
		t.Fatalf("unexpected non-zero metadata: %+v", row)
	}

	provider.result = remoteaccess.CommandResult{}
	provider.err = remoteaccess.ErrTimeout
	if _, err := service.Execute(context.Background(), 33, 7, 5, ExecuteRequest{Command: "sleep 10"}, nil); !errors.Is(err, remoteaccess.ErrTimeout) {
		t.Fatalf("timeout execute = %v, want timeout", err)
	}
	var rows []Execution
	if err := service.db.Order("id asc").Find(&rows).Error; err != nil || len(rows) != 2 {
		t.Fatalf("load timeout rows: %v rows=%+v", err, rows)
	}
	if rows[1].Result != remoteaccess.ResultTimeout || rows[1].ErrorKey != remoteaccess.KeyTimeout {
		t.Fatalf("unexpected timeout metadata: %+v", rows[1])
	}
}

func TestExecuteValidatesBeforeCallingProviderAndResolvesHost(t *testing.T) {
	service, resolver, provider := newCommandTestService(t)
	if _, err := service.Execute(context.Background(), 33, 7, 5, ExecuteRequest{Command: "   "}, nil); !errors.Is(err, remoteaccess.ErrCommandRequired) {
		t.Fatalf("empty command = %v", err)
	}
	if _, err := service.Execute(context.Background(), 33, 7, 5, ExecuteRequest{Command: strings.Repeat("a", 9000)}, nil); !errors.Is(err, remoteaccess.ErrCommandTooLong) {
		t.Fatalf("long command = %v", err)
	}
	if _, err := service.Execute(context.Background(), 33, 7, 5, ExecuteRequest{Command: "id", TimeoutSeconds: 9999}, nil); !errors.Is(err, remoteaccess.ErrCommandInvalid) {
		t.Fatalf("oversized timeout = %v", err)
	}
	if provider.calls != 0 {
		t.Fatalf("provider called %d times for invalid requests", provider.calls)
	}
	if _, err := service.Execute(context.Background(), 33, 7, 99, ExecuteRequest{Command: "id"}, nil); err == nil || err.Error() != "business.cmdb.host.notFound" {
		t.Fatalf("unknown host = %v", err)
	}
	if provider.calls != 0 || resolver.calls == 0 {
		t.Fatalf("unexpected host/provider calls: resolver=%d provider=%d", resolver.calls, provider.calls)
	}
	var count int64
	if err := service.db.Model(&Execution{}).Count(&count).Error; err != nil || count != 0 {
		t.Fatalf("invalid requests must not create history rows: count=%d err=%v", count, err)
	}
}
