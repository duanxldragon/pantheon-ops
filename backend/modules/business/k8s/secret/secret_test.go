package secret

import (
	"context"
	"errors"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func TestUpdateSecretWithClientset(t *testing.T) {
	sc := &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{
			Name:            "db-creds",
			Namespace:       "default",
			ResourceVersion: "42",
		},
		Type: corev1.SecretTypeOpaque,
		Data: map[string][]byte{"user": []byte("admin")},
	}
	clientset := fake.NewSimpleClientset(sc)

	// Stale resourceVersion returns ErrConflict (409).
	_, err := updateSecretWithClientset(context.Background(), clientset, "default", "db-creds", UpdateSecretRequest{
		Data:            map[string]string{"user": "ops"},
		ResourceVersion: "41",
	})
	if !errors.Is(err, common.ErrConflict) {
		t.Fatalf("expected conflict, got %v", err)
	}
	if code := secretErrorCode(err); code != codeConflict {
		t.Fatalf("expected code %d, got %d", codeConflict, code)
	}

	// Matching resourceVersion updates live Secret and returns sorted keys only.
	detail, err := updateSecretWithClientset(context.Background(), clientset, "default", "db-creds", UpdateSecretRequest{
		Data:            map[string]string{"token": "abc", "user": "ops"},
		ResourceVersion: "42",
	})
	if err != nil {
		t.Fatalf("update failed: %v", err)
	}
	if len(detail.Keys) != 2 || detail.Keys[0] != "token" || detail.Keys[1] != "user" {
		t.Fatalf("unexpected keys: %+v", detail.Keys)
	}
	live, err := clientset.CoreV1().Secrets("default").Get(context.Background(), "db-creds", metav1.GetOptions{})
	if err != nil {
		t.Fatalf("get live secret: %v", err)
	}
	if string(live.Data["user"]) != "ops" || string(live.Data["token"]) != "abc" {
		t.Fatalf("unexpected live data: %+v", live.Data)
	}

	// Missing secret returns ErrNotFound (404).
	_, err = updateSecretWithClientset(context.Background(), clientset, "default", "missing", UpdateSecretRequest{
		Data: map[string]string{"k": "v"},
	})
	if !errors.Is(err, common.ErrNotFound) {
		t.Fatalf("expected not found, got %v", err)
	}
	if code := secretErrorCode(err); code != common.CodeNotFound {
		t.Fatalf("expected code %d, got %d", common.CodeNotFound, code)
	}
}

func TestSecretErrorCode(t *testing.T) {
	cases := []struct {
		err  error
		want int
	}{
		{common.NewBadRequest(msgParamInvalid), common.CodeParamInvalid},
		{common.NewForbidden("k8s.rbac.permission_denied"), common.CodeForbidden},
		{errors.New("k8s.namespace.action_forbidden"), common.CodeForbidden},
		{common.NewNotFound(msgNotFound), common.CodeNotFound},
		{common.NewConflict(msgConflict), codeConflict},
		{errors.New("unknown"), common.CodeError},
	}
	for _, tc := range cases {
		if got := secretErrorCode(tc.err); got != tc.want {
			t.Fatalf("secretErrorCode(%v) = %d, want %d", tc.err, got, tc.want)
		}
	}
}
