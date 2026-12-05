package ingress

import (
	"context"
	"errors"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func TestIngressClientsetCRUD(t *testing.T) {
	clientset := fake.NewSimpleClientset()

	created, err := createIngressWithClientset(context.Background(), clientset, CreateIngressRequest{
		ClusterID:    1,
		Namespace:    "prod",
		Name:         "web-ing",
		IngressClass: "nginx",
		Rules: []IngressRule{
			{
				Host: "app.example.com",
				Paths: []IngressRulePath{
					{Path: "/", PathType: "Prefix", ServiceName: "web-svc", ServicePort: 80},
				},
			},
		},
		TLS: []IngressTLS{
			{Hosts: []string{"app.example.com"}, SecretName: "app-tls"},
		},
		Annotations: map[string]string{"nginx.ingress.kubernetes.io/ssl-redirect": "true"},
	})
	if err != nil {
		t.Fatalf("create ingress failed: %v", err)
	}
	created.ResourceVersion = "10"
	_, _ = clientset.NetworkingV1().Ingresses("prod").Update(context.Background(), created, metav1.UpdateOptions{})

	// Stale RV fails with 409 conflict.
	_, err = updateIngressWithClientset(context.Background(), clientset, "prod", "web-ing", UpdateIngressRequest{
		IngressClass:    "nginx",
		Rules:           []IngressRule{{Host: "v2.example.com", Paths: []IngressRulePath{{Path: "/api", ServiceName: "api-svc", ServicePort: 8080}}}},
		ResourceVersion: "9",
	})
	if !errors.Is(err, common.ErrConflict) {
		t.Fatalf("expected conflict, got %v", err)
	}
	if code := ingressErrorCode(err); code != codeConflict {
		t.Fatalf("expected code %d, got %d", codeConflict, code)
	}

	// Matching RV updates ingress.
	updated, err := updateIngressWithClientset(context.Background(), clientset, "prod", "web-ing", UpdateIngressRequest{
		IngressClass:    "traefik",
		Rules:           []IngressRule{{Host: "v2.example.com", Paths: []IngressRulePath{{Path: "/api", PathType: "Exact", ServiceName: "api-svc", ServicePort: 8080}}}},
		TLS:             []IngressTLS{{Hosts: []string{"v2.example.com"}, SecretName: "v2-tls"}},
		ResourceVersion: "10",
	})
	if err != nil {
		t.Fatalf("update ingress failed: %v", err)
	}
	row := fromK8s(updated, 1, 1, 1, 1)
	detail := toIngressDetail(&row)
	if detail.IngressClass != "traefik" || len(detail.Rules) != 1 || detail.Rules[0].Host != "v2.example.com" || len(detail.TLS) != 1 || detail.TLS[0].SecretName != "v2-tls" {
		t.Fatalf("unexpected detail: %+v", detail)
	}

	// Delete removes from cluster.
	if err := deleteIngressWithClientset(context.Background(), clientset, "prod", "web-ing", updated.ResourceVersion); err != nil {
		t.Fatalf("delete ingress failed: %v", err)
	}
	// Idempotent delete on already-gone resource succeeds.
	if err := deleteIngressWithClientset(context.Background(), clientset, "prod", "web-ing", ""); err != nil {
		t.Fatalf("idempotent delete failed: %v", err)
	}
}
