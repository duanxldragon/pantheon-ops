package applications

import (
	"context"
	"strings"
	"testing"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestServiceIntegrationGateByTargetType(t *testing.T) {
	const disabled = "business.module_governance.integration_disabled"
	db := testmysql.Open(t)

	bare := NewManager(db, Dependencies{})
	if _, err := bare.CreateApplication(CreateApplicationRequest{Code: "a", Name: "A", BusinessScopeID: 10}, "1", nil); err == nil || !strings.Contains(err.Error(), disabled) {
		t.Fatalf("application create without bizscope must return integration_disabled, got %v", err)
	}
	if err := bare.validateVMTarget(context.Background(), &ServiceInstance{TargetType: TargetTypeVM, HostID: 1}, 10, nil); err == nil || !strings.Contains(err.Error(), disabled) {
		t.Fatalf("VM target without CMDB reader must return integration_disabled, got %v", err)
	}
	k8sRow := &ServiceInstance{TargetType: TargetTypeK8s, K8sClusterID: 99, Namespace: "prod", WorkloadKind: "Deployment", WorkloadName: "api"}
	if err := bare.validateK8sTarget(context.Background(), k8sRow, 10, nil); err == nil || !strings.Contains(err.Error(), disabled) {
		t.Fatalf("K8s target without K8s reader must return integration_disabled, got %v", err)
	}

	// VM instances do not require K8s; K8s instances do not require CMDB.
	vmOnly := NewManager(nil, Dependencies{
		CMDBReader: fakeHostReader{ref: bizcap.HostRef{ID: 55, BusinessScopeID: 10, DeptID: 7}},
	})
	if err := vmOnly.validateVMTarget(context.Background(), &ServiceInstance{TargetType: TargetTypeVM, HostID: 55}, 10, nil); err != nil {
		t.Fatalf("VM target must work without K8s reader: %v", err)
	}
	k8sOnly := NewManager(nil, Dependencies{
		K8sReader: fakeK8sReader{ref: bizcap.K8sTargetRef{ClusterID: 99, Namespace: "prod", WorkloadKind: "Deployment", WorkloadName: "api", BusinessScopeID: 10, DeptID: 7}},
	})
	if err := k8sOnly.validateK8sTarget(context.Background(), &ServiceInstance{TargetType: TargetTypeK8s, K8sClusterID: 99, Namespace: "prod", WorkloadKind: "Deployment", WorkloadName: "api"}, 10, nil); err != nil {
		t.Fatalf("K8s target must work without CMDB reader: %v", err)
	}

	// Disabling the integration gate blocks the matching target type only.
	gated := NewManager(nil, Dependencies{
		BizScopeReader: fakeBizScopeReader{ref: bizcap.BizScopeRef{ID: 10, Code: "scope-a", Name: "Scope A", Status: StatusActive, DeptID: 7}},
		CMDBReader:     fakeHostReader{ref: bizcap.HostRef{ID: 55, BusinessScopeID: 10, DeptID: 7}},
		K8sReader:      fakeK8sReader{ref: bizcap.K8sTargetRef{ClusterID: 99, Namespace: "prod", WorkloadKind: "Deployment", WorkloadName: "api", BusinessScopeID: 10, DeptID: 7}},
	})
	gated.SetIntegrationEnabledChecker(func(id string) bool { return id != "applications.cmdb.host" })
	if err := gated.validateVMTarget(context.Background(), &ServiceInstance{TargetType: TargetTypeVM, HostID: 55}, 10, nil); err == nil || !strings.Contains(err.Error(), disabled) {
		t.Fatalf("disabled CMDB integration must block VM target, got %v", err)
	}
	if err := gated.validateK8sTarget(context.Background(), &ServiceInstance{TargetType: TargetTypeK8s, K8sClusterID: 99, Namespace: "prod", WorkloadKind: "Deployment", WorkloadName: "api"}, 10, nil); err != nil {
		t.Fatalf("K8s target must not depend on CMDB integration: %v", err)
	}
}
