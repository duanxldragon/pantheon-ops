package storage

import (
	"context"
	"errors"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"k8s.io/client-go/kubernetes/fake"
)

func TestPVCClientsetCreateAndDelete(t *testing.T) {
	clientset := fake.NewSimpleClientset()

	// Invalid quantity returns 400 BadRequest.
	_, err := createPVCWithClientset(context.Background(), clientset, CreatePVCRequest{
		ClusterID:      1,
		Namespace:      "prod",
		Name:           "bad-pvc",
		RequestStorage: "not-a-size",
	})
	if !errors.Is(err, common.ErrBadRequest) {
		t.Fatalf("expected bad request, got %v", err)
	}
	if code := storageErrorCode(err); code != common.CodeParamInvalid {
		t.Fatalf("expected code %d, got %d", common.CodeParamInvalid, code)
	}

	// Valid PVC creation succeeds.
	created, err := createPVCWithClientset(context.Background(), clientset, CreatePVCRequest{
		ClusterID:      1,
		Namespace:      "prod",
		Name:           "data-pvc",
		StorageClass:   "local-path",
		RequestStorage: "10Gi",
		AccessModes:    []string{"ReadWriteOnce"},
	})
	if err != nil {
		t.Fatalf("create pvc failed: %v", err)
	}
	if created.Name != "data-pvc" || storageClassName(created.Spec.StorageClassName) != "local-path" {
		t.Fatalf("unexpected pvc: %+v", created)
	}

	// Duplicate PVC returns 409 Conflict.
	_, err = createPVCWithClientset(context.Background(), clientset, CreatePVCRequest{
		ClusterID:      1,
		Namespace:      "prod",
		Name:           "data-pvc",
		RequestStorage: "10Gi",
	})
	if !errors.Is(err, common.ErrConflict) {
		t.Fatalf("expected conflict on duplicate pvc, got %v", err)
	}
	if code := storageErrorCode(err); code != codeConflict {
		t.Fatalf("expected code %d, got %d", codeConflict, code)
	}

	// Delete removes PVC from cluster and is idempotent.
	if err := deletePVCWithClientset(context.Background(), clientset, "prod", "data-pvc", created.ResourceVersion); err != nil {
		t.Fatalf("delete pvc failed: %v", err)
	}
	if err := deletePVCWithClientset(context.Background(), clientset, "prod", "data-pvc", ""); err != nil {
		t.Fatalf("idempotent delete pvc failed: %v", err)
	}
}
