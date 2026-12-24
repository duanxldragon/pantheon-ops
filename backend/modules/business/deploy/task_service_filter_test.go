package deploy

import (
	"fmt"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"gorm.io/datatypes"
	"gorm.io/gorm"
)

// T20 S1: the instance detail page needs "recent deployments of this instance".
// The filter must narrow the list in SQL while leaving host data-scope
// visibility untouched, and it must not reveal that an instance has tasks the
// caller cannot see.
func TestListTasksFiltersByServiceAndInstanceWithinDataScope(t *testing.T) {
	db := setupDeployTestDB(t)
	svc := newDeployTestService(db, cmdb.NewDeployCMDBCapability(db))
	deptScope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 20}

	a1, a2, b1, c1 := seedServiceFilterTasksFixture(t, db, svc, deptScope)
	verifyServiceFilterQueryCases(t, svc, deptScope, a1, a2, b1, c1)
	verifyServiceFilterScopePagingAndExport(t, svc, deptScope)
}

func seedServiceFilterTasksFixture(t *testing.T, db *gorm.DB, svc *DeployService, deptScope *common.DataScopeReq) (uint64, uint64, uint64, uint64) {
	t.Helper()
	pkg, err := svc.CreatePackage(CreatePackageRequest{
		Name: "nginx", Version: "1.26", InstallCommand: "apt-get install -y nginx", Status: "enabled",
	}, "1")
	if err != nil {
		t.Fatalf("create package: %v", err)
	}
	scope := deployTestBizScope{Code: "his-dev", Name: "HIS 开发", Status: "active", DeptID: 20}
	if err := db.Create(&scope).Error; err != nil {
		t.Fatalf("seed scope: %v", err)
	}
	host := deployTestHost{
		Hostname: "deploy-host-filter", IP: "10.40.0.71", OS: "linux", Status: "assigned",
		BusinessScopeID: scope.ID, BusinessScopeName: scope.Name, DeptID: 20,
	}
	if err := db.Create(&host).Error; err != nil {
		t.Fatalf("seed host: %v", err)
	}
	seed := serviceFilterTaskSeed{db: db, svc: svc, deptScope: deptScope, pkgID: pkg.ID, scopeID: scope.ID, hostID: host.ID}
	a1 := createServiceLinkedFilterTask(t, seed, "a1", 11, 501)
	a2 := createServiceLinkedFilterTask(t, seed, "a2", 11, 501)
	b1 := createServiceLinkedFilterTask(t, seed, "b1", 11, 502)
	c1 := createServiceLinkedFilterTask(t, seed, "c1", 12, 601)
	createServiceLinkedFilterTask(t, seed, "unlinked", 0, 0)
	return a1, a2, b1, c1
}

type serviceFilterTaskSeed struct {
	db                     *gorm.DB
	svc                    *DeployService
	deptScope              *common.DataScopeReq
	pkgID, scopeID, hostID uint64
}

func createServiceLinkedFilterTask(t *testing.T, seed serviceFilterTaskSeed, name string, serviceID, instanceID uint64) uint64 {
	t.Helper()
	task, err := seed.svc.CreateTask(CreateTaskRequest{
		Name: name, PackageID: seed.pkgID, BusinessScopeID: seed.scopeID,
		TargetType: "host", TargetIDs: []uint64{seed.hostID}, ExecutorType: "manual",
	}, "1", seed.deptScope)
	if err != nil {
		t.Fatalf("create task %s: %v", name, err)
	}
	if err := seed.db.Model(&DeployTask{}).Where(idWhereClause, task.ID).
		Updates(map[string]any{"service_id": serviceID, "service_instance_id": instanceID}).Error; err != nil {
		t.Fatalf("link task %s: %v", name, err)
	}
	return task.ID
}

func listFilterTaskPage(t *testing.T, svc *DeployService, q TaskQuery, ds *common.DataScopeReq) (*TaskListResponse, map[uint64]bool) {
	t.Helper()
	q.Page, q.PageSize = 1, 20
	resp, err := svc.ListTasks(q, ds)
	if err != nil {
		t.Fatalf("list %+v: %v", q, err)
	}
	out := make(map[uint64]bool, len(resp.Items))
	for _, item := range resp.Items {
		out[item.ID] = true
	}
	return resp, out
}

func verifyServiceFilterQueryCases(t *testing.T, svc *DeployService, deptScope *common.DataScopeReq, a1, a2, b1, c1 uint64) {
	cases := []struct {
		name  string
		query TaskQuery
		want  []uint64
	}{
		{"by instance", TaskQuery{ServiceInstanceID: 501}, []uint64{a1, a2}},
		{"other instance", TaskQuery{ServiceInstanceID: 502}, []uint64{b1}},
		{"by service", TaskQuery{ServiceID: 11}, []uint64{a1, a2, b1}},
		{"service and instance agree", TaskQuery{ServiceID: 11, ServiceInstanceID: 502}, []uint64{b1}},
		{"service and instance disagree", TaskQuery{ServiceID: 12, ServiceInstanceID: 501}, nil},
		{"unknown instance", TaskQuery{ServiceInstanceID: 999}, nil},
		{"other service only", TaskQuery{ServiceID: 12}, []uint64{c1}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			assertServiceFilterQueryMatch(t, svc, deptScope, tc.query, tc.want)
		})
	}
}

func assertServiceFilterQueryMatch(t *testing.T, svc *DeployService, deptScope *common.DataScopeReq, query TaskQuery, want []uint64) {
	t.Helper()
	resp, got := listFilterTaskPage(t, svc, query, deptScope)
	if int(resp.Total) != len(want) || len(got) != len(want) {
		t.Fatalf("total=%d items=%v, want %v", resp.Total, got, want)
	}
	for _, id := range want {
		if !got[id] {
			t.Fatalf("missing task %d in %v", id, got)
		}
	}
}

func verifyServiceFilterScopePagingAndExport(t *testing.T, svc *DeployService, deptScope *common.DataScopeReq) {
	t.Run("no filter keeps every visible task", func(t *testing.T) {
		if resp, _ := listFilterTaskPage(t, svc, TaskQuery{}, deptScope); resp.Total != 5 {
			t.Fatalf("expected 5 visible tasks without a filter, got %d", resp.Total)
		}
	})

	t.Run("unscoped caller filters in SQL with exact total", func(t *testing.T) {
		resp, _ := listFilterTaskPage(t, svc, TaskQuery{ServiceInstanceID: 501}, nil)
		if resp.Total != 2 || len(resp.Items) != 2 {
			t.Fatalf("expected 2 tasks for instance 501, got total=%d items=%d", resp.Total, len(resp.Items))
		}
	})

	t.Run("out-of-scope caller learns nothing about the instance", func(t *testing.T) {
		assertOutOfScopeCallerSeesZeroFilterTasks(t, svc)
	})

	t.Run("paging respects the filter total", func(t *testing.T) {
		resp, err := svc.ListTasks(TaskQuery{ServiceID: 11, Page: 2, PageSize: 2}, deptScope)
		if err != nil {
			t.Fatalf("page 2: %v", err)
		}
		if resp.Total != 3 || len(resp.Items) != 1 {
			t.Fatalf("expected total 3 with 1 item on page 2, got total=%d items=%d", resp.Total, len(resp.Items))
		}
	})

	t.Run("export uses the same filter", func(t *testing.T) {
		file, err := svc.ExportTasks(TaskQuery{ServiceInstanceID: 502, Page: 1, PageSize: 20}, deptScope)
		if err != nil {
			t.Fatalf("export: %v", err)
		}
		if len(file.Rows) != 1 {
			t.Fatalf("expected 1 exported row for instance 502, got %d", len(file.Rows))
		}
	})
}

func assertOutOfScopeCallerSeesZeroFilterTasks(t *testing.T, svc *DeployService) {
	t.Helper()
	hidden := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 10}
	for _, q := range []TaskQuery{{ServiceInstanceID: 501}, {ServiceID: 11}, {ServiceInstanceID: 999}} {
		resp, _ := listFilterTaskPage(t, svc, q, hidden)
		if resp.Total != 0 || len(resp.Items) != 0 {
			t.Fatalf("query %+v leaked %d tasks to an out-of-scope caller", q, resp.Total)
		}
	}
}

type hostFilterFixture struct {
	hostAID, hostBID, foreignHostID        uint64
	onlyA, both, onlyB, foreign, groupedID uint64
}

func seedHostFilterFixture(t *testing.T, db *gorm.DB, svc *DeployService) hostFilterFixture {
	t.Helper()
	pkg, err := svc.CreatePackage(CreatePackageRequest{
		Name: "nginx", Version: "1.26", InstallCommand: "apt-get install -y nginx", Status: "enabled",
	}, "1")
	if err != nil {
		t.Fatalf("create package: %v", err)
	}
	scope := deployTestBizScope{Code: "host-filter", Name: "Host filter", Status: "active", DeptID: 20}
	if err := db.Create(&scope).Error; err != nil {
		t.Fatalf("seed scope: %v", err)
	}
	foreignScope := deployTestBizScope{Code: "host-filter-other", Name: "Other", Status: "active", DeptID: 30}
	if err := db.Create(&foreignScope).Error; err != nil {
		t.Fatalf("seed foreign scope: %v", err)
	}
	hostA := deployTestHost{Hostname: "host-a", IP: "10.41.0.1", OS: "linux", Status: "assigned", BusinessScopeID: scope.ID, BusinessScopeName: scope.Name, DeptID: 20}
	hostB := deployTestHost{Hostname: "host-b", IP: "10.41.0.2", OS: "linux", Status: "assigned", BusinessScopeID: scope.ID, BusinessScopeName: scope.Name, DeptID: 20}
	foreignHost := deployTestHost{Hostname: "host-c", IP: "10.41.1.1", OS: "linux", Status: "assigned", BusinessScopeID: foreignScope.ID, BusinessScopeName: foreignScope.Name, DeptID: 30}
	for _, host := range []*deployTestHost{&hostA, &hostB, &foreignHost} {
		if err := db.Create(host).Error; err != nil {
			t.Fatalf("seed host: %v", err)
		}
	}
	onlyA := createHostFilterTask(t, svc, pkg.ID, "only-a", scope.ID, []uint64{hostA.ID})
	both := createHostFilterTask(t, svc, pkg.ID, "a-and-b", scope.ID, []uint64{hostA.ID, hostB.ID})
	onlyB := createHostFilterTask(t, svc, pkg.ID, "only-b", scope.ID, []uint64{hostB.ID})
	foreign := createHostFilterTask(t, svc, pkg.ID, "foreign", foreignScope.ID, []uint64{foreignHost.ID})
	grouped := DeployTask{Name: "group-history", TargetType: TargetTypeGroup, Status: TaskStatusSuccess,
		TargetIDs: datatypes.JSON([]byte(fmt.Sprintf("[%d]", hostB.ID)))}
	if err := db.Create(&grouped).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&DeployTaskHost{TaskID: grouped.ID, HostID: hostA.ID, Status: TaskHostStatusSuccess}).Error; err != nil {
		t.Fatal(err)
	}
	return hostFilterFixture{
		hostAID:       hostA.ID,
		hostBID:       hostB.ID,
		foreignHostID: foreignHost.ID,
		onlyA:         onlyA,
		both:          both,
		onlyB:         onlyB,
		foreign:       foreign,
		groupedID:     grouped.ID,
	}
}

func createHostFilterTask(t *testing.T, svc *DeployService, pkgID uint64, name string, scopeID uint64, targetIDs []uint64) uint64 {
	t.Helper()
	task, err := svc.CreateTask(CreateTaskRequest{
		Name: name, PackageID: pkgID, BusinessScopeID: scopeID,
		TargetType: "host", TargetIDs: targetIDs, ExecutorType: "manual",
	}, "1", nil)
	if err != nil {
		t.Fatalf("create task %s: %v", name, err)
	}
	return task.ID
}

func listTaskIDSetForHost(t *testing.T, svc *DeployService, hostID uint64, ds *common.DataScopeReq) map[uint64]bool {
	t.Helper()
	resp, err := svc.ListTasks(TaskQuery{HostID: hostID, Page: 1, PageSize: 20}, ds)
	if err != nil {
		t.Fatalf("list host %d: %v", hostID, err)
	}
	out := make(map[uint64]bool, len(resp.Items))
	for _, item := range resp.Items {
		out[item.ID] = true
	}
	return out
}

// T21 S1: the CMDB host detail lists the deployments that targeted the host.
// The filter narrows in SQL but never widens host data-scope visibility.
func TestListTasksFiltersByHostWithinDataScope(t *testing.T) {
	db := setupDeployTestDB(t)
	svc := newDeployTestService(db, cmdb.NewDeployCMDBCapability(db))
	deptScope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 20}
	fx := seedHostFilterFixture(t, db, svc)

	gotA := listTaskIDSetForHost(t, svc, fx.hostAID, deptScope)
	if len(gotA) != 3 || !gotA[fx.onlyA] || !gotA[fx.both] || !gotA[fx.groupedID] {
		t.Fatalf("host A filter returned %v", gotA)
	}
	gotB := listTaskIDSetForHost(t, svc, fx.hostBID, deptScope)
	if len(gotB) != 2 || !gotB[fx.onlyB] || !gotB[fx.both] {
		t.Fatalf("host B filter returned %v", gotB)
	}
	if got := listTaskIDSetForHost(t, svc, fx.foreignHostID, deptScope); len(got) != 0 {
		t.Fatalf("out-of-scope host leaked tasks: %v", got)
	}
	if got := listTaskIDSetForHost(t, svc, fx.foreignHostID, nil); len(got) != 1 || !got[fx.foreign] {
		t.Fatalf("admin host filter returned %v", got)
	}
}
