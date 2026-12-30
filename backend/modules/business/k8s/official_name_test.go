package k8s

import (
	"regexp"
	"testing"
)

func TestOfficialKubernetesNameInSeedDisplayValues(t *testing.T) {
	k8sShort := regexp.MustCompile(`\bK8s\b`)
	foundRequired := map[string]bool{}
	for _, seed := range i18nSeeds {
		if k8sShort.MatchString(seed.Value) {
			t.Errorf("i18n seed %s (%s) still uses K8s short display value: %q", seed.Key, seed.Locale, seed.Value)
		}
		switch seed.Key {
		case businessK8sMenu, operationsK8sClusterMenu, k8sRbacPermViewKey, k8sOidcPermViewKey:
			foundRequired[seed.Key] = true
		}
	}
	for _, key := range []string{businessK8sMenu, operationsK8sClusterMenu, k8sRbacPermViewKey, k8sOidcPermViewKey} {
		if !foundRequired[key] {
			t.Fatalf("required i18n seed key removed: %s", key)
		}
	}
	if businessK8sMenu != "business.k8s.menu" || operationsK8sClusterMenu != "operations.k8s.cluster.menu" {
		t.Fatalf("menu title keys must remain unchanged: %q %q", businessK8sMenu, operationsK8sClusterMenu)
	}
}
