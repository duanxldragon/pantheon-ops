package inspection

import (
	"context"
	"errors"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

type fakeInspectionHostResolver struct {
	target *host.RemoteTarget
	err    error
	calls  int
}

func (f *fakeInspectionHostResolver) ResolveRemoteTarget(_ context.Context, id uint64, _ *common.DataScopeReq) (*host.RemoteTarget, error) {
	f.calls++
	if f.err != nil {
		return nil, f.err
	}
	if f.target == nil || f.target.HostID != id {
		return nil, errors.New("business.cmdb.host.notFound")
	}
	return f.target, nil
}

type fakeInspectionProvider struct {
	req    remoteaccess.CommandRequest
	result remoteaccess.CommandResult
	err    error
	calls  int
}

func (f *fakeInspectionProvider) Run(_ context.Context, _ remoteaccess.Target, _ string, req remoteaccess.CommandRequest) (remoteaccess.CommandResult, error) {
	f.calls++
	f.req = req
	return f.result, f.err
}

func newInspectionTestService(t *testing.T) (*Service, *fakeInspectionHostResolver, *fakeInspectionProvider) {
	t.Helper()
	db := testmysql.Open(t)
	resolver := &fakeInspectionHostResolver{target: &host.RemoteTarget{
		HostID: 5, TenantID: 33, Hostname: "host-a", Address: "127.0.0.1:22",
		HostKeyFingerprint: "SHA256:trusted", BusinessScopeID: 9, CredentialRefID: 11, OS: "linux",
	}}
	provider := &fakeInspectionProvider{result: remoteaccess.CommandResult{ExitCode: 0, Stdout: sampleInspectionOutput, DurationMs: 18}}
	service := NewService(db, resolver, provider, remoteaccess.DefaultLimits())
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate inspection service: %v", err)
	}
	return service, resolver, provider
}

func TestInspectionRunPersistsSnapshotAndScopesReads(t *testing.T) {
	service, resolver, provider := newInspectionTestService(t)
	resp, err := service.Run(context.Background(), 33, 7, 5, nil)
	if err != nil {
		t.Fatalf("run inspection: %v", err)
	}
	if resp.ID == 0 || resp.Result != remoteaccess.ResultSuccess || resp.OverallStatus != CheckStatusPass ||
		resp.CheckCount != 5 || resp.PassCount != 5 || len(resp.Checks) != 5 || resp.DurationMs != 18 {
		t.Fatalf("unexpected inspection response: %+v", resp)
	}
	if provider.req.AuditOperation != "inspection.execute" || provider.req.Command != linuxBaselineScript {
		t.Fatalf("unexpected provider request: %+v", provider.req)
	}
	if provider.req.Command == "" || len(provider.req.Command) > 4096 {
		t.Fatalf("inspection command should be bounded fixed script, got len=%d", len(provider.req.Command))
	}
	var row Run
	if err := service.db.First(&row, resp.ID).Error; err != nil {
		t.Fatalf("load inspection row: %v", err)
	}
	if row.TenantID != 33 || row.HostID != 5 || row.Actor != "7" || row.Profile != ProfileLinuxBaselineV1 ||
		row.Result != remoteaccess.ResultSuccess || row.OverallStatus != CheckStatusPass || row.PassCount != 5 {
		t.Fatalf("unexpected inspection row: %+v", row)
	}

	got, err := service.GetRun(context.Background(), 33, 5, resp.ID, nil)
	if err != nil {
		t.Fatalf("get inspection run: %v", err)
	}
	if got.ID != resp.ID || len(got.Checks) != 5 {
		t.Fatalf("unexpected stored inspection: %+v", got)
	}
	if _, err := service.GetRun(context.Background(), 33, 6, resp.ID, nil); err == nil {
		t.Fatal("run read via unknown host must be rejected")
	}
	resolver.target = &host.RemoteTarget{HostID: 6, TenantID: 33}
	if _, err := service.GetRun(context.Background(), 33, 6, resp.ID, nil); !errors.Is(err, ErrNotFound) {
		t.Fatalf("run read via other host = %v, want not found", err)
	}
	resolver.target = &host.RemoteTarget{HostID: 5, TenantID: 44}
	if _, err := service.GetRun(context.Background(), 44, 5, resp.ID, nil); !errors.Is(err, ErrNotFound) {
		t.Fatalf("run read via other tenant = %v, want not found", err)
	}
}

func TestInspectionRunRejectsUnsupportedOSAndRecordsFailures(t *testing.T) {
	service, resolver, provider := newInspectionTestService(t)
	resolver.target.OS = "windows"
	if _, err := service.Run(context.Background(), 33, 7, 5, nil); !errors.Is(err, ErrUnsupportedOS) {
		t.Fatalf("windows inspection = %v, want unsupported OS", err)
	}
	if provider.calls != 0 {
		t.Fatalf("provider should not be called for non-linux host, calls=%d", provider.calls)
	}

	resolver.target.OS = "linux"
	provider.result = remoteaccess.CommandResult{}
	provider.err = remoteaccess.ErrTimeout
	if _, err := service.Run(context.Background(), 33, 7, 5, nil); !errors.Is(err, remoteaccess.ErrTimeout) {
		t.Fatalf("timeout inspection = %v", err)
	}
	var rows []Run
	if err := service.db.Order("id asc").Find(&rows).Error; err != nil || len(rows) != 1 {
		t.Fatalf("load timeout row: %v rows=%+v", err, rows)
	}
	if rows[0].Result != remoteaccess.ResultTimeout || rows[0].ErrorKey != remoteaccess.KeyTimeout || rows[0].HostID != 5 {
		t.Fatalf("unexpected timeout inspection metadata: %+v", rows[0])
	}

	provider.err = nil
	provider.result = remoteaccess.CommandResult{ExitCode: 3}
	if _, err := service.Run(context.Background(), 33, 7, 5, nil); !errors.Is(err, ErrExecutionFailed) {
		t.Fatalf("non-zero inspection = %v, want execution failed", err)
	}
	provider.result = remoteaccess.CommandResult{Truncated: true, Stdout: "partial"}
	if _, err := service.Run(context.Background(), 33, 7, 5, nil); !errors.Is(err, ErrOutputTruncated) {
		t.Fatalf("truncated inspection = %v, want output truncated", err)
	}
}
