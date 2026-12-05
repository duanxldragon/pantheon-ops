package configmap

import (
	"context"
	"errors"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func TestUpdateConfigMapWithClientset(t *testing.T) {
	cm := &corev1.ConfigMap{
		ObjectMeta: metav1.ObjectMeta{
			Name:            "app-config",
			Namespace:       "default",
			ResourceVersion: "10",
		},
		Data: map[string]string{"mode": "dev"},
	}
	clientset := fake.NewSimpleClientset(cm)

	// Stale resourceVersion returns ErrConflict (409).
	_, err := updateConfigMapWithClientset(context.Background(), clientset, "default", "app-config", UpdateConfigMapRequest{
		Data:            map[string]string{"mode": "prod"},
		ResourceVersion: "9",
	})
	if !errors.Is(err, common.ErrConflict) {
		t.Fatalf("expected conflict, got %v", err)
	}
	if code := configMapErrorCode(err); code != codeConflict {
		t.Fatalf("expected code %d, got %d", codeConflict, code)
	}

	// Matching resourceVersion updates live ConfigMap.
	updated, err := updateConfigMapWithClientset(context.Background(), clientset, "default", "app-config", UpdateConfigMapRequest{
		Data:            map[string]string{"mode": "prod", "region": "cn"},
		ResourceVersion: "10",
	})
	if err != nil {
		t.Fatalf("update failed: %v", err)
	}
	if updated.Data["mode"] != "prod" || updated.Data["region"] != "cn" {
		t.Fatalf("unexpected data: %+v", updated.Data)
	}

	// Missing ConfigMap returns ErrNotFound (404).
	_, err = updateConfigMapWithClientset(context.Background(), clientset, "default", "missing", UpdateConfigMapRequest{
		Data: map[string]string{"k": "v"},
	})
	if !errors.Is(err, common.ErrNotFound) {
		t.Fatalf("expected not found, got %v", err)
	}
	if code := configMapErrorCode(err); code != common.CodeNotFound {
		t.Fatalf("expected code %d, got %d", common.CodeNotFound, code)
	}
}

func TestConfigMapErrorCode(t *testing.T) {
	cases := []struct {
		err  error
		want int
	}{
		{common.NewBadRequest(msgParamInvalid), common.CodeParamInvalid},
		{common.NewForbidden("k8s.rbac.permission_denied"), common.CodeForbidden},
		{errors.New("k8s.namespace.binding_required"), common.CodeForbidden},
		{common.NewNotFound(msgNotFound), common.CodeNotFound},
		{common.NewConflict(msgConflict), codeConflict},
		{errors.New("unknown"), common.CodeError},
	}
	for _, tc := range cases {
		if got := configMapErrorCode(tc.err); got != tc.want {
			t.Fatalf("configMapErrorCode(%v) = %d, want %d", tc.err, got, tc.want)
		}
	}
}
