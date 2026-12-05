package backup

import (
	"context"
	"testing"

	appsv1 "k8s.io/api/apps/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func TestVeleroClientGetVersionHandlesEmptyContainers(t *testing.T) {
	cs := fake.NewSimpleClientset(&appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{Name: "velero", Namespace: veleroNamespace},
	})
	vc := NewVeleroClient(cs, nil)
	version, err := vc.GetVersion(context.Background())
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if version != "" {
		t.Fatalf("expected empty version when containers slice is empty, got %q", version)
	}
}

func TestNormalizeBackupPageBounds(t *testing.T) {
	p, ps := normalizeBackupPage(0, 999)
	if p != 1 || ps != 200 {
		t.Fatalf("normalizeBackupPage(0, 999) = (%d, %d), want (1, 200)", p, ps)
	}
}
