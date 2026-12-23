package sync

import (
	"context"
	"strings"
	"testing"

	"gorm.io/gorm"
)

func TestVMProbeAdapterHonorsIntegrationGate(t *testing.T) {
	adapter := NewVMProbeAdapter(&gorm.DB{}, VMProbeConfig{}, nil)
	adapter.SetIntegrationEnabledChecker(func(id string) bool {
		return id != "k8s.cmdb.vm_discovery"
	})
	source := &SyncSource{TenantID: 7, SourceType: SourceTypeVMHost}
	_, err := adapter.Discover(context.Background(), source)
	if err == nil || !strings.Contains(err.Error(), "business.module_governance.integration_disabled") {
		t.Fatalf("disabled VM discovery integration must fail closed, got %v", err)
	}
}
