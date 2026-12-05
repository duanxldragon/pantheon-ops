package helm

import (
	"context"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/kubernetes/fake"
)

type stubCLIRunner struct {
	available bool
	output    string
	err       error
}

func (s stubCLIRunner) Available() bool { return s.available }
func (s stubCLIRunner) Run(_ context.Context, _ ...string) (string, error) {
	return s.output, s.err
}

func TestHelmRealLifecycleDryRunUpgradeRollbackSyncUninstall(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&HelmRelease{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	clientset := fake.NewSimpleClientset()
	svc := NewHelmService(db)
	svc.clientsetFactory = func(_ context.Context, _ uint64, _ *common.DataScopeReq) (kubernetes.Interface, error) {
		return clientset, nil
	}
	svc.cliRunner = stubCLIRunner{available: false}

	manifestV1 := `apiVersion: v1
kind: ConfigMap
metadata:
  name: redis-cfg
  namespace: prod
data:
  maxmemory: "256mb"
`
	manifestV2 := `apiVersion: v1
kind: ConfigMap
metadata:
  name: redis-cfg
  namespace: prod
data:
  maxmemory: "512mb"
`

	// 1. DryRun parses manifest without touching cluster.
	dry, err := svc.DryRun(DryRunHelmReleaseRequest{
		ClusterID:     1,
		Namespace:     "prod",
		Name:          "redis",
		Chart:         "bitnami/redis",
		Version:       "18.0.0",
		ManifestsYAML: manifestV1,
	}, nil)
	if err != nil {
		t.Fatalf("dry-run failed: %v", err)
	}
	if !dry.Valid || len(dry.Resources) != 1 || dry.Resources[0].Kind != "ConfigMap" || dry.Resources[0].Name != "redis-cfg" {
		t.Fatalf("unexpected dry-run result: %+v", dry)
	}

	// 2. Install (Upgrade rev 1) applies ConfigMap and writes sh.helm.release.v1.redis.v1 Secret.
	r1, err := svc.Upgrade(UpgradeHelmReleaseRequest{
		ClusterID:     1,
		Namespace:     "prod",
		Name:          "redis",
		Chart:         "bitnami/redis",
		Version:       "18.0.0",
		AppVersion:    "7.2.0",
		ManifestsYAML: manifestV1,
	}, nil)
	if err != nil {
		t.Fatalf("upgrade v1 failed: %v", err)
	}
	if r1.Status != helmStatusDeployed || r1.EffectiveStatus != helmStatusDeployed || r1.Revision != 1 {
		t.Fatalf("unexpected v1 release: %+v", r1)
	}
	cm, err := clientset.CoreV1().ConfigMaps("prod").Get(context.Background(), "redis-cfg", metav1.GetOptions{})
	if err != nil || cm.Data["maxmemory"] != "256mb" {
		t.Fatalf("v1 configmap not applied: %+v, err=%v", cm, err)
	}

	// 3. Upgrade rev 2 updates ConfigMap and marks rev 1 superseded.
	r2, err := svc.Upgrade(UpgradeHelmReleaseRequest{
		ClusterID:     1,
		Namespace:     "prod",
		Name:          "redis",
		Chart:         "bitnami/redis",
		Version:       "18.1.0",
		AppVersion:    "7.2.4",
		ManifestsYAML: manifestV2,
	}, nil)
	if err != nil {
		t.Fatalf("upgrade v2 failed: %v", err)
	}
	if r2.Revision != 2 || r2.Status != helmStatusDeployed {
		t.Fatalf("unexpected v2 release: %+v", r2)
	}
	cm, _ = clientset.CoreV1().ConfigMaps("prod").Get(context.Background(), "redis-cfg", metav1.GetOptions{})
	if cm.Data["maxmemory"] != "512mb" {
		t.Fatalf("v2 configmap not updated: %+v", cm.Data)
	}

	// 4. History returns both revisions with rev 1 superseded and rev 2 deployed.
	hist, err := svc.History(r2.ID, nil)
	if err != nil {
		t.Fatalf("history failed: %v", err)
	}
	if len(hist) != 2 || hist[0].Status != helmStatusSuperseded || hist[1].Status != helmStatusDeployed {
		t.Fatalf("unexpected history: %+v", hist)
	}

	// 5. Rollback to rev 1 restores 256mb and writes rev 3.
	r3, err := svc.Rollback(r2.ID, 1, nil)
	if err != nil {
		t.Fatalf("rollback failed: %v", err)
	}
	if r3.Revision != 3 || r3.Status != helmStatusDeployed || !strings.Contains(r3.Notes, "Rollback to 1") {
		t.Fatalf("unexpected rollback release: %+v", r3)
	}
	cm, _ = clientset.CoreV1().ConfigMaps("prod").Get(context.Background(), "redis-cfg", metav1.GetOptions{})
	if cm.Data["maxmemory"] != "256mb" {
		t.Fatalf("rollback configmap not restored: %+v", cm.Data)
	}

	// 6. SyncFromCluster discovers real Helm release Secrets even after DB row deletion.
	if err := db.Delete(&HelmRelease{}, r3.ID).Error; err != nil {
		t.Fatalf("delete row: %v", err)
	}
	synced, err := svc.SyncFromCluster(1, "prod", nil)
	if err != nil {
		t.Fatalf("sync failed: %v", err)
	}
	if synced.Synced != 1 || synced.Items[0].Revision != 3 || synced.Items[0].Status != helmStatusDeployed {
		t.Fatalf("unexpected sync result: %+v", synced)
	}

	// 7. Uninstall deletes cluster resources + secrets and marks DB row uninstalled.
	uninstalled, err := svc.Uninstall(synced.Items[0].ID, nil)
	if err != nil {
		t.Fatalf("uninstall failed: %v", err)
	}
	if uninstalled.Status != helmStatusUninstall {
		t.Fatalf("expected uninstalled status, got %q", uninstalled.Status)
	}
	if _, err := clientset.CoreV1().ConfigMaps("prod").Get(context.Background(), "redis-cfg", metav1.GetOptions{}); err == nil {
		t.Fatal("expected configmap to be deleted on uninstall")
	}
}
