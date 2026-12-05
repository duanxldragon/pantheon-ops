package release

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/kubernetes/fake"
)

func TestReleaseServiceWithTenantContextRebindsClientProvider(t *testing.T) {
	rootCluster := cluster.NewClusterService(nil)
	rootRelease := NewReleaseService(nil, rootCluster)

	cloned := rootRelease.WithTenantContext(&tenant.Context{TenantID: 99, Mode: tenant.ModeMulti})
	if cloned.clusterSvc == rootCluster {
		t.Fatal("expected cloned ReleaseService to hold a cloned ClusterService")
	}
	if cloned.clientProvider == nil {
		t.Fatal("expected cloned ReleaseService to rebuild clientProvider")
	}

	// Custom client provider override must be preserved across WithTenantContext.
	called := false
	rootRelease.SetClientProvider(func(_ uint64, _ *common.DataScopeReq) (kubernetes.Interface, error) {
		called = true
		return fake.NewSimpleClientset(), nil
	})
	clonedCustom := rootRelease.WithTenantContext(&tenant.Context{TenantID: 99, Mode: tenant.ModeMulti})
	if _, err := clonedCustom.clientProvider(1, nil); err != nil || !called {
		t.Fatalf("expected custom clientProvider to be preserved: called=%v err=%v", called, err)
	}
}
