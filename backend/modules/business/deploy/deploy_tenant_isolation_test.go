package deploy

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
)

const deployTenantCredentialKey = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

func deployMultiTenant(tenantID uint64) *tenant.Context {
	return &tenant.Context{TenantID: tenantID, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject}
}

func deployCompatTenant() *tenant.Context {
	return &tenant.Context{TenantID: tenant.PlatformGlobalTenantID, Mode: tenant.ModeCompat, ResolvedBy: tenant.ResolvedByCompatFallback}
}

func deployTenantRowTenantID(t *testing.T, db *gorm.DB, model any, id uint64) uint64 {
	t.Helper()
	var tenantID uint64
	if err := db.Model(model).Where("id = ?", id).Pluck("tenant_id", &tenantID).Error; err != nil {
		t.Fatalf("load tenant_id for %T %d: %v", model, id, err)
	}
	return tenantID
}

func TestDeployTenantIsolationAcrossPackagesTemplatesCredentialsAndTasks(t *testing.T) {
	db := setupDeployTestDB(t)
	t.Setenv("PANTHEON_DEPLOY_CREDENTIAL_KEY", deployTenantCredentialKey)
	tenantOne := NewDeployService(db, cmdb.NewDeployCMDBCapability(db)).WithTenantContext(deployMultiTenant(11))
	tenantTwo := NewDeployService(db, cmdb.NewDeployCMDBCapability(db)).WithTenantContext(deployMultiTenant(22))

	// Packages: tenant-local name/version, invisible to the other tenant.
	pkgA, err := tenantOne.CreatePackage(CreatePackageRequest{Name: "shared-pkg", Version: "1.0.0", InstallCommand: "true", Status: PackageStatusEnabled}, "1")
	if err != nil {
		t.Fatalf("tenant one package: %v", err)
	}
	if got := deployTenantRowTenantID(t, db, &DeployPackage{}, pkgA.ID); got != 11 {
		t.Fatalf("package ownership: %d", got)
	}
	pkgB, err := tenantTwo.CreatePackage(CreatePackageRequest{Name: "shared-pkg", Version: "1.0.0", InstallCommand: "true", Status: PackageStatusEnabled}, "2")
	if err != nil {
		t.Fatalf("tenant two reuse of the same package name/version: %v", err)
	}
	list, err := tenantTwo.ListPackages(PackageQuery{})
	if err != nil {
		t.Fatalf("tenant two package list: %v", err)
	}
	for _, item := range list.Items {
		if item.ID == pkgA.ID {
			t.Fatal("package list leaked tenant one row")
		}
	}
	if _, err := tenantTwo.GetPackage(pkgA.ID); err == nil {
		t.Fatal("cross-tenant package read was allowed")
	}
	name := "hijacked"
	if _, err := tenantTwo.UpdatePackage(pkgA.ID, UpdatePackageRequest{Name: &name}, "2"); err == nil {
		t.Fatal("cross-tenant package update was allowed")
	}
	if err := tenantTwo.DeletePackage(pkgA.ID); err == nil {
		t.Fatal("cross-tenant package delete was allowed")
	}

	// Templates: same tenant-local key semantics as packages.
	tplA, err := tenantOne.CreateTemplate(CreateTemplateRequest{
		Name: "shared-tpl", Version: "1.0.0", PackageID: pkgA.ID, DefaultAction: TaskActionInstall, Status: TemplateStatusEnabled,
	}, "1")
	if err != nil {
		t.Fatalf("tenant one template: %v", err)
	}
	if got := deployTenantRowTenantID(t, db, &DeployTemplate{}, tplA.ID); got != 11 {
		t.Fatalf("template ownership: %d", got)
	}
	if _, err := tenantTwo.CreateTemplate(CreateTemplateRequest{
		Name: "shared-tpl", Version: "1.0.0", PackageID: pkgB.ID, DefaultAction: TaskActionInstall, Status: TemplateStatusEnabled,
	}, "2"); err != nil {
		t.Fatalf("tenant two reuse of the same template name/version: %v", err)
	}
	tplList, err := tenantTwo.ListTemplates(TemplateQuery{})
	if err != nil {
		t.Fatalf("tenant two template list: %v", err)
	}
	for _, item := range tplList.Items {
		if item.ID == tplA.ID {
			t.Fatal("template list leaked tenant one row")
		}
	}
	if _, err := tenantTwo.GetTemplate(tplA.ID); err == nil {
		t.Fatal("cross-tenant template read was allowed")
	}
	if _, err := tenantTwo.UpdateTemplate(tplA.ID, UpdateTemplateRequest{Name: &name}, "2"); err == nil {
		t.Fatal("cross-tenant template update was allowed")
	}
	if err := tenantTwo.DeleteTemplate(tplA.ID); err == nil {
		t.Fatal("cross-tenant template delete was allowed")
	}

	// Credentials: metadata is invisible and the same name is tenant-local.
	credA, err := tenantOne.CreateCredential(CreateDeployCredentialRequest{
		Name: "shared-cred", Username: "root", AuthMode: deployCredentialAuthModePassword, Secret: "secret-a",
	}, "1", nil)
	if err != nil {
		t.Fatalf("tenant one credential: %v", err)
	}
	if got := deployTenantRowTenantID(t, db, &DeployCredentialRef{}, credA.ID); got != 11 {
		t.Fatalf("credential ownership: %d", got)
	}
	if _, err := tenantTwo.CreateCredential(CreateDeployCredentialRequest{
		Name: "shared-cred", Username: "root", AuthMode: deployCredentialAuthModePassword, Secret: "secret-b",
	}, "2", nil); err != nil {
		t.Fatalf("tenant two reuse of the same credential name: %v", err)
	}
	creds, err := tenantTwo.ListCredentials(nil)
	if err != nil {
		t.Fatalf("tenant two credential list: %v", err)
	}
	for _, item := range creds {
		if item.ID == credA.ID {
			t.Fatal("credential list leaked tenant one row")
		}
	}
	if _, err := tenantTwo.UpdateCredential(credA.ID, UpdateDeployCredentialRequest{Name: &name}, "2", nil); err == nil {
		t.Fatal("cross-tenant credential update was allowed")
	}
	if err := tenantTwo.DeleteCredential(credA.ID, nil); err == nil {
		t.Fatal("cross-tenant credential delete was allowed")
	}

	// Tasks: the root row carries the tenant; every child access is reached
	// through the task id, so list/detail/control refuse the foreign root.
	scopeID, hostID := seedDeployReliabilityFixture(t, db, "tenant-isolation-host", "10.40.0.211")
	scopeTwoID, hostTwoID := seedDeployReliabilityFixture(t, db, "tenant-isolation-host-two", "10.40.0.212")
	setDeployFixtureTenant(t, db, scopeID, hostID, 11)
	setDeployFixtureTenant(t, db, scopeTwoID, hostTwoID, 22)
	if _, err := tenantTwo.CreateTask(CreateTaskRequest{
		Name: "foreign-target", PackageID: pkgB.ID, BusinessScopeID: scopeTwoID,
		TargetType: TargetTypeHost, TargetIDs: []uint64{hostID}, ExecutorType: ExecutorTypeManual,
	}, "2", nil); err == nil {
		t.Fatal("tenant two targeted a host owned by tenant one")
	}
	taskA, err := tenantOne.CreateTask(CreateTaskRequest{
		Name: "shared-task", PackageID: pkgA.ID, BusinessScopeID: scopeID,
		TargetType: TargetTypeHost, TargetIDs: []uint64{hostID}, ExecutorType: ExecutorTypeManual,
	}, "1", nil)
	if err != nil {
		t.Fatalf("tenant one task: %v", err)
	}
	if got := deployTenantRowTenantID(t, db, &DeployTask{}, taskA.ID); got != 11 {
		t.Fatalf("task ownership: %d", got)
	}
	taskList, err := tenantTwo.ListTasks(TaskQuery{}, nil)
	if err != nil {
		t.Fatalf("tenant two task list: %v", err)
	}
	for _, item := range taskList.Items {
		if item.ID == taskA.ID {
			t.Fatal("task list leaked tenant one row")
		}
	}
	if _, err := tenantTwo.GetTask(taskA.ID, nil); err == nil {
		t.Fatal("cross-tenant task read was allowed")
	}
	if _, err := tenantTwo.UpdateTask(taskA.ID, UpdateTaskRequest{Name: &name}, "2", nil); err == nil {
		t.Fatal("cross-tenant task update was allowed")
	}
	if _, err := tenantTwo.CancelTask(taskA.ID, "2", nil); err == nil {
		t.Fatal("cross-tenant task cancel was allowed")
	}
	if err := tenantTwo.DeleteTask(taskA.ID, "2", nil); err == nil {
		t.Fatal("cross-tenant task delete was allowed")
	}
	taskB, err := tenantTwo.CreateTask(CreateTaskRequest{
		Name: "shared-task", PackageID: pkgB.ID, BusinessScopeID: scopeTwoID,
		TargetType: TargetTypeHost, TargetIDs: []uint64{hostTwoID}, ExecutorType: ExecutorTypeManual,
	}, "2", nil)
	if err != nil {
		t.Fatalf("tenant two task with the same name: %v", err)
	}
	if got := deployTenantRowTenantID(t, db, &DeployTask{}, taskB.ID); got != 22 {
		t.Fatalf("second task ownership: %d", got)
	}
	// The refused cross-tenant writes left tenant one's task untouched.
	var taskRow DeployTask
	if err := db.First(&taskRow, taskA.ID).Error; err != nil {
		t.Fatalf("reload tenant one task: %v", err)
	}
	if taskRow.Name != "shared-task" || taskRow.Status != TaskStatusDraft {
		t.Fatalf("tenant one task changed after foreign writes: %+v", taskRow)
	}
}

func TestDeployCompatModeKeepsTenantZeroPopulation(t *testing.T) {
	db := setupDeployTestDB(t)
	compat := NewDeployService(db, cmdb.NewDeployCMDBCapability(db)).WithTenantContext(deployCompatTenant())
	multi := NewDeployService(db, cmdb.NewDeployCMDBCapability(db)).WithTenantContext(deployMultiTenant(33))

	compatPkg, err := compat.CreatePackage(CreatePackageRequest{Name: "compat-pkg", Version: "1.0.0", InstallCommand: "true", Status: PackageStatusEnabled}, "1")
	if err != nil {
		t.Fatalf("compat package: %v", err)
	}
	if got := deployTenantRowTenantID(t, db, &DeployPackage{}, compatPkg.ID); got != 0 {
		t.Fatalf("compat package ownership must stay 0: %d", got)
	}
	if _, err := multi.CreatePackage(CreatePackageRequest{Name: "multi-pkg", Version: "1.0.0", InstallCommand: "true", Status: PackageStatusEnabled}, "2"); err != nil {
		t.Fatalf("multi package: %v", err)
	}
	list, err := compat.ListPackages(PackageQuery{})
	if err != nil {
		t.Fatalf("compat package list: %v", err)
	}
	if list.Total != 1 || list.Items[0].ID != compatPkg.ID {
		t.Fatalf("compat package list leaked multi rows: %+v", list.Items)
	}
}

func setDeployFixtureTenant(t *testing.T, db *gorm.DB, scopeID, hostID, tenantID uint64) {
	t.Helper()
	if err := db.Model(&deployTestBizScope{}).Where("id = ?", scopeID).UpdateColumn("tenant_id", tenantID).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&deployTestHost{}).Where("id = ?", hostID).UpdateColumn("tenant_id", tenantID).Error; err != nil {
		t.Fatal(err)
	}
}
