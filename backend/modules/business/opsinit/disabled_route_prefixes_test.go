package opsinit

import (
	"sort"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/modulegovernance"
)

func TestDisabledModuleRoutePrefixesIncludesAliasesAndStaysSorted(t *testing.T) {
	if got := DisabledModuleRoutePrefixes(nil); got != nil {
		t.Fatalf("nil plan must yield nil prefixes, got %v", got)
	}
	enabled := modulegovernance.EnabledSet(map[string]modulegovernance.DesiredState{
		"business.k8s":          modulegovernance.DesiredDisabled,
		"business.applications": modulegovernance.DesiredDisabled,
		"business.deploy":       modulegovernance.DesiredDisabled,
	})
	order, err := modulegovernance.TopologicalOrder(enabled)
	if err != nil {
		t.Fatal(err)
	}
	plan := buildModulePlan(enabled, order, nil, nil)
	prefixes := DisabledModuleRoutePrefixes(plan)
	if !sort.StringsAreSorted(prefixes) {
		t.Fatalf("prefixes must be sorted: %v", prefixes)
	}
	want := []string{
		"/api/v1/business/k8s",
		"/api/v1/install",
		"/api/v1/business/service",
		"/api/v1/business/applications",
		"/api/v1/business/deploy",
	}
	for _, w := range want {
		found := false
		for _, got := range prefixes {
			if got == w {
				found = true
				break
			}
		}
		if !found {
			t.Fatalf("missing expected disabled prefix %s in %v", w, prefixes)
		}
	}
	seen := map[string]bool{}
	for _, p := range prefixes {
		if seen[p] {
			t.Fatalf("duplicate prefix %s", p)
		}
		seen[p] = true
	}
}
