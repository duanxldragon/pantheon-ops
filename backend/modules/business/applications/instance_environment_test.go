package applications

import (
	"context"
	"testing"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

type fakeEnvironmentReader struct {
	codesByScope  map[uint64][]string
	definedScopes map[uint64]bool
}

func (f *fakeEnvironmentReader) EnvironmentCodes(_ context.Context, scopeID uint64) ([]string, bool, error) {
	return f.codesByScope[scopeID], f.definedScopes[scopeID], nil
}

func setupEnvironmentTestManager(t *testing.T, reader EnvironmentReader) *Manager {
	t.Helper()
	db := testmysql.Open(t)
	manager := NewManager(db, Dependencies{
		BizScopeReader:    fakeBizScopeReader{ref: bizcap.BizScopeRef{ID: 10, Code: "scope-a", Name: "Scope A", Status: StatusActive, DeptID: 7}},
		CMDBReader:        fakeHostReader{ref: bizcap.HostRef{ID: 55, BusinessScopeID: 10, DeptID: 7}},
		K8sReader:         fakeK8sReader{ref: bizcap.K8sTargetRef{ClusterID: 99, Namespace: "prod", WorkloadKind: "Deployment", WorkloadName: "api", BusinessScopeID: 10, DeptID: 7}},
		EnvironmentReader: reader,
	})
	if err := manager.Migrate(); err != nil {
		t.Fatalf("migrate service schema: %v", err)
	}
	manager.SetDeploymentReferenceReader(emptyTestDeploymentReferences{})
	return manager
}

func seedEnvironmentTestService(t *testing.T, manager *Manager, code string) uint64 {
	t.Helper()
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 7}
	app, err := manager.CreateApplication(CreateApplicationRequest{Code: "env-app-" + code, Name: "Env App", BusinessScopeID: 10}, "1", scope)
	if err != nil {
		t.Fatalf("create application: %v", err)
	}
	service, err := manager.CreateService(CreateServiceRequest{ApplicationID: app.ID, Code: "env-api-" + code, Name: "Env API", RuntimeType: "vm"}, "1", scope)
	if err != nil {
		t.Fatalf("create service: %v", err)
	}
	return service.ID
}

// Creation accepts only codes from the service scope's active definitions;
// undefined, inactive, foreign-scope, and foreign-tenant codes are the same
// miss because the reader returns the caller-visible active list.
func TestCreateInstanceValidatesEnvironmentAgainstScopeDefinitions(t *testing.T) {
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 7}
	reader := &fakeEnvironmentReader{
		codesByScope:  map[uint64][]string{10: {"dev", "prod"}, 20: {"staging"}},
		definedScopes: map[uint64]bool{10: true, 20: true},
	}
	manager := setupEnvironmentTestManager(t, reader)
	serviceID := seedEnvironmentTestService(t, manager, "defined")

	if _, err := manager.CreateInstance(context.Background(), CreateInstanceRequest{ServiceID: serviceID, Environment: "prod", TargetType: TargetTypeVM, HostID: 55}, "1", scope); err != nil {
		t.Fatalf("active environment rejected: %v", err)
	}
	for _, code := range []string{"staging", "test"} {
		if _, err := manager.CreateInstance(context.Background(), CreateInstanceRequest{ServiceID: serviceID, Environment: code, TargetType: TargetTypeVM, HostID: 56}, "1", scope); err == nil || err.Error() != errEnvironmentInvalid {
			t.Fatalf("environment %q accepted with error %v", code, err)
		}
	}
}

// A scope with no definitions keeps the legacy vocabulary and rejects anything
// else, so existing catalogs stay operable without accepting arbitrary codes.
func TestCreateInstanceFallsBackToLegacyEnvironmentsWithoutDefinitions(t *testing.T) {
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 7}
	manager := setupEnvironmentTestManager(t, &fakeEnvironmentReader{codesByScope: map[uint64][]string{}})
	serviceID := seedEnvironmentTestService(t, manager, "legacy")

	if _, err := manager.CreateInstance(context.Background(), CreateInstanceRequest{ServiceID: serviceID, Environment: "prod", TargetType: TargetTypeVM, HostID: 55}, "1", scope); err != nil {
		t.Fatalf("legacy environment rejected: %v", err)
	}
	if _, err := manager.CreateInstance(context.Background(), CreateInstanceRequest{ServiceID: serviceID, Environment: "staging", TargetType: TargetTypeVM, HostID: 56}, "1", scope); err == nil || err.Error() != errEnvironmentInvalid {
		t.Fatalf("undefined legacy environment accepted with error %v", err)
	}
}

// A scope whose definitions are all retired is different from a scope that
// never defined any: the legacy fallback must not reopen dev/test/prod.
func TestCreateInstanceRejectsLegacyCodeWhenAllDefinitionsInactive(t *testing.T) {
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 7}
	manager := setupEnvironmentTestManager(t, &fakeEnvironmentReader{
		codesByScope:  map[uint64][]string{},
		definedScopes: map[uint64]bool{10: true},
	})
	serviceID := seedEnvironmentTestService(t, manager, "retired-all")

	if _, err := manager.CreateInstance(context.Background(), CreateInstanceRequest{ServiceID: serviceID, Environment: "prod", TargetType: TargetTypeVM, HostID: 55}, "1", scope); err == nil || err.Error() != errEnvironmentInvalid {
		t.Fatalf("legacy environment accepted while definitions exist but are inactive: %v", err)
	}
}

// Removing or deactivating a definition never invalidates the instances that
// already reference its code: reads and allowed field updates keep working.
func TestExistingInstanceSurvivesEnvironmentDefinitionRemoval(t *testing.T) {
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 7}
	reader := &fakeEnvironmentReader{
		codesByScope:  map[uint64][]string{10: {"prod"}},
		definedScopes: map[uint64]bool{10: true},
	}
	manager := setupEnvironmentTestManager(t, reader)
	serviceID := seedEnvironmentTestService(t, manager, "retired")
	instance, err := manager.CreateInstance(context.Background(), CreateInstanceRequest{ServiceID: serviceID, Environment: "prod", TargetType: TargetTypeVM, HostID: 55}, "1", scope)
	if err != nil {
		t.Fatalf("create instance: %v", err)
	}
	reader.codesByScope[10] = []string{"dev"}

	if _, err := manager.GetInstance(context.Background(), instance.ID, scope); err != nil {
		t.Fatalf("read instance after definition removal: %v", err)
	}
	updated, err := manager.UpdateInstance(instance.ID, UpdateInstanceRequest{DesiredVersion: stringPtr("1.1")}, "1", scope)
	if err != nil {
		t.Fatalf("update instance after definition removal: %v", err)
	}
	if updated.DesiredVersion != "1.1" || updated.Environment != "prod" {
		t.Fatalf("unexpected instance after update: %+v", updated)
	}
}
