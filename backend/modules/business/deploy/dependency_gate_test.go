package deploy

import (
	"strings"
	"testing"
)

func TestDeployScopeResolutionReturnsIntegrationDisabled(t *testing.T) {
	const disabled = "business.module_governance.integration_disabled"
	svc := newDeployTestService(nil, nil)
	if _, err := svc.resolveDeployScopeName(10, []uint64{1}, "install", nil); err == nil || !strings.Contains(err.Error(), disabled) {
		t.Fatalf("missing bizscope reader must return integration_disabled, got %v", err)
	}
	if err := svc.validateActiveExecutionScope(t.Context(), &DeployTask{BusinessScopeID: 10}, nil); err == nil || !strings.Contains(err.Error(), disabled) {
		t.Fatalf("missing bizscope reader must block execution admission, got %v", err)
	}
}
