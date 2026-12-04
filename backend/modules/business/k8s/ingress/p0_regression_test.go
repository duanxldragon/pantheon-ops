package ingress

import (
	"testing"

	networkingv1 "k8s.io/api/networking/v1"
)

func TestFromK8sRulePathsHandlesNilHTTP(t *testing.T) {
	paths := fromK8sRulePaths(networkingv1.IngressRule{Host: "example.com"})
	if len(paths) != 0 {
		t.Fatalf("expected empty paths for nil HTTP rule, got %+v", paths)
	}
}
