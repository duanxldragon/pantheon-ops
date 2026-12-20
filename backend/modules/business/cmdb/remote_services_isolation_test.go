package cmdb

import (
	"context"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/history"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	remotemodel "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"gorm.io/gorm"
)

type isolationCommandProvider struct {
	calls int
}

func (p *isolationCommandProvider) Run(_ context.Context, _ remoteaccess.Target, _ string, _ remoteaccess.CommandRequest) (remoteaccess.CommandResult, error) {
	p.calls++
	return remoteaccess.CommandResult{ExitCode: 0, Stdout: "ok", OutputBytes: 2}, nil
}

func isolationTenantContext(tenantID uint64) context.Context {
	return tenantcontext.With(context.Background(), &tenant.Context{
		TenantID: tenantID, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject,
	})
}

func seedIsolationHost(t *testing.T, db *gorm.DB, tenantID uint64, hostname, ip string) host.Host {
	t.Helper()
	row := host.Host{
		TenantID: tenantID, Hostname: hostname, IP: ip, SSHPort: 22,
		OS: "linux", OSVersion: "Ubuntu 24.04",
		Status: host.HostLifecyclePending, LifecycleState: host.HostLifecyclePending,
		ConnectivityState: host.HostConnectivityUnknown, SourceType: host.HostSourceManual, StateVersion: 1,
	}
	if err := db.Create(&row).Error; err != nil {
		t.Fatalf("seed isolation host: %v", err)
	}
	return row
}

func TestCommandInspectionAndHistoryStayTenantAndDataScopeScoped(t *testing.T) {
	db := testmysql.Open(t)
	hostService := host.NewHostService(db)
	if err := hostService.Migrate(); err != nil {
		t.Fatalf("migrate host service: %v", err)
	}
	provider := &isolationCommandProvider{}
	commandService := command.NewService(db, hostService, provider, remoteaccess.DefaultLimits())
	inspectionService := inspection.NewService(db, hostService, provider, remoteaccess.DefaultLimits())
	historyService := history.NewService(db, hostService)
	if err := commandService.Migrate(); err != nil {
		t.Fatalf("migrate command service: %v", err)
	}
	if err := inspectionService.Migrate(); err != nil {
		t.Fatalf("migrate inspection service: %v", err)
	}
	if err := db.AutoMigrate(&remotemodel.Event{}); err != nil {
		t.Fatalf("migrate remote event table: %v", err)
	}
	hostA := seedIsolationHost(t, db, 11, "tenant-a-host", "10.10.0.11")
	outOfScope := seedIsolationHost(t, db, 11, "tenant-a-dept-20", "10.10.0.12")
	if err := db.Model(&host.Host{}).Where("id = ?", outOfScope.ID).Update("dept_id", 20).Error; err != nil {
		t.Fatalf("set out-of-scope dept: %v", err)
	}
	hostB := seedIsolationHost(t, db, 22, "tenant-b-host", "10.10.0.22")

	ctxA := isolationTenantContext(11)
	if _, err := commandService.Execute(ctxA, 11, 7, hostB.ID, command.ExecuteRequest{Command: "id"}, nil); err == nil || err.Error() != "business.cmdb.host.notFound" {
		t.Fatalf("cross-tenant command = %v", err)
	}
	if _, err := inspectionService.Run(ctxA, 11, 7, hostB.ID, nil); err == nil || err.Error() != "business.cmdb.host.notFound" {
		t.Fatalf("cross-tenant inspection = %v", err)
	}
	if _, err := historyService.List(ctxA, hostB.ID, "", 10, nil); err == nil || err.Error() != "business.cmdb.host.notFound" {
		t.Fatalf("cross-tenant history = %v", err)
	}
	if _, err := commandService.Execute(ctxA, 11, 7, outOfScope.ID, command.ExecuteRequest{Command: "id"}, &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 10}); err == nil {
		t.Fatal("out-of-scope DataScope command must be rejected")
	}
	if provider.calls != 0 {
		t.Fatalf("provider must not run for unauthorized hosts, calls=%d", provider.calls)
	}

	if _, err := commandService.Execute(ctxA, 11, 7, hostA.ID, command.ExecuteRequest{Command: "printf ok"}, nil); err != nil {
		t.Fatalf("authorized command: %v", err)
	}
	if provider.calls != 1 {
		t.Fatalf("authorized provider calls = %d, want 1", provider.calls)
	}
	if _, err := historyService.List(ctxA, hostA.ID, "", 10, nil); err != nil {
		t.Fatalf("authorized history: %v", err)
	}
	if _, err := historyService.List(isolationTenantContext(22), hostA.ID, "", 10, nil); err == nil {
		t.Fatal("cross-tenant history read must be rejected")
	}
}
