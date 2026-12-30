package rbac

import (
	"regexp"
	"strings"
	"testing"
)

func TestOfficialKubernetesRoleTemplateDisplayNames(t *testing.T) {
	k8sShort := regexp.MustCompile(`\bK8s\b`)
	for name, spec := range predefinedTemplates {
		if k8sShort.MatchString(spec.DisplayName) {
			t.Errorf("role template %s DisplayName still uses K8s: %q", name, spec.DisplayName)
		}
		if !strings.Contains(spec.DisplayName, "Kubernetes") {
			t.Errorf("role template %s DisplayName must use Kubernetes full name: %q", name, spec.DisplayName)
		}
		if spec.Name != name || !strings.HasPrefix(spec.ClusterRoleName, ManagedClusterRolePrefix) {
			t.Errorf("role template technical identifiers must remain unchanged: key=%s name=%s clusterRole=%s", name, spec.Name, spec.ClusterRoleName)
		}
	}
}
