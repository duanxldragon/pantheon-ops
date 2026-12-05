package pkg

import (
	"strings"
	"testing"
)

func TestRESTConfigRejectsProxyURLAndSetsSSRFDialer(t *testing.T) {
	withProxy := `apiVersion: v1
kind: Config
clusters:
- name: c1
  cluster:
    server: https://8.8.8.8:6443
    proxy-url: http://169.254.169.254:80
contexts:
- name: ctx
  context:
    cluster: c1
    user: u1
current-context: ctx
users:
- name: u1
  user:
    token: tok
`
	if _, err := RESTConfigFromKubeconfig(withProxy); err == nil || !strings.Contains(err.Error(), "proxy URL") {
		t.Fatalf("expected proxy-url kubeconfig to be rejected, got err=%v", err)
	}

	valid := `apiVersion: v1
kind: Config
clusters:
- name: c1
  cluster:
    server: https://8.8.8.8:6443
contexts:
- name: ctx
  context:
    cluster: c1
    user: u1
current-context: ctx
users:
- name: u1
  user:
    token: tok
`
	cfg, err := RESTConfigFromKubeconfig(valid)
	if err != nil {
		t.Fatalf("expected valid kubeconfig, got err=%v", err)
	}
	if cfg.Proxy != nil {
		t.Fatal("expected RESTConfig.Proxy to be nil")
	}
	if cfg.Dial == nil {
		t.Fatal("expected SSRF-checked Dial to be configured on RESTConfig")
	}
}
