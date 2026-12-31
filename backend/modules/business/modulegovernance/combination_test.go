package modulegovernance_test

import (
	"errors"
	"sort"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/modulegovernance"
)

// combinationVisibleModules is the visible business module set used by the
// three acceptance combinations. Internal support modules are always enabled
// and are not toggled by administrators.
var combinationVisibleModules = []string{
	"business.applications",
	"business.bizscope",
	"business.cicd",
	"business.cmdb",
	"business.deploy",
	"business.filedist",
	"business.k8s",
	"business.observability",
}

func desiredForVisible(disabled ...string) map[string]modulegovernance.DesiredState {
	disabledSet := make(map[string]bool, len(disabled))
	for _, id := range disabled {
		disabledSet[id] = true
	}
	desired := make(map[string]modulegovernance.DesiredState, len(combinationVisibleModules))
	for _, id := range combinationVisibleModules {
		if disabledSet[id] {
			desired[id] = modulegovernance.DesiredDisabled
			continue
		}
		desired[id] = modulegovernance.DesiredEnabled
	}
	return desired
}

func assertEnabledMatches(t *testing.T, combo string, enabled map[string]bool, want map[string]bool) {
	t.Helper()
	for _, d := range modulegovernance.Catalog() {
		wantOn, specified := want[d.ID]
		if !specified {
			if d.Visible {
				continue
			}
			wantOn = true
		}
		if enabled[d.ID] != wantOn {
			t.Fatalf("%s: module %s enabled=%v, want %v", combo, d.ID, enabled[d.ID], wantOn)
		}
	}
}

func assertTopologicalOrderCoversEnabled(t *testing.T, combo string, enabled map[string]bool) {
	t.Helper()
	order, err := modulegovernance.TopologicalOrder(enabled)
	if err != nil {
		t.Fatalf("%s: topological order failed: %v", combo, err)
	}
	want := make([]string, 0, len(enabled))
	for id, on := range enabled {
		if on {
			want = append(want, id)
		}
	}
	sort.Strings(want)
	got := append([]string{}, order...)
	sort.Strings(got)
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("%s: topological order=%v, want enabled set %v", combo, order, want)
	}
	for id, on := range enabled {
		if on {
			continue
		}
		for _, placed := range order {
			if placed == id {
				t.Fatalf("%s: disabled module %s must not be in startup order %v", combo, id, order)
			}
		}
	}
}

func assertIntegrationPrerequisites(t *testing.T, combo string, enabled map[string]bool) {
	t.Helper()
	for _, integration := range modulegovernance.Integrations() {
		err := modulegovernance.ValidateIntegration(integration, enabled)
		bothEnabled := enabled[integration.SourceModule] && enabled[integration.TargetModule]
		switch {
		case bothEnabled && integration.DefaultEnabled:
			if err != nil {
				t.Fatalf("%s: integration %s must be valid when both modules are enabled: %v", combo, integration.ID, err)
			}
		case !bothEnabled:
			if err == nil || !modulegovernance.IsValidationErrorKey(err, modulegovernance.ErrKeyIntegrationPrereq) {
				t.Fatalf("%s: integration %s must fail with integration prerequisite missing when a module is disabled, got %v", combo, integration.ID, err)
			}
		}
	}
}

func TestModuleCombinationPresets(t *testing.T) {
	visible := modulegovernance.VisibleCatalog()
	gotIDs := make([]string, 0, len(visible))
	for _, d := range visible {
		gotIDs = append(gotIDs, d.ID)
	}
	sort.Strings(gotIDs)
	if strings.Join(gotIDs, ",") != strings.Join(combinationVisibleModules, ",") {
		t.Fatalf("visible catalog changed; update the three acceptance combinations: got %v want %v", gotIDs, combinationVisibleModules)
	}

	cases := []struct {
		name           string
		disabled       []string
		enabledLookup  []string
		disabledLookup []string
	}{
		{
			name:           "minimal-kubernetes",
			disabled:       []string{"business.applications", "business.bizscope", "business.cicd", "business.cmdb", "business.deploy", "business.filedist", "business.observability"},
			enabledLookup:  []string{"business.k8s"},
			disabledLookup: []string{"business.cmdb", "business.deploy", "business.applications", "business.observability", "business.bizscope", "business.filedist", "business.cicd"},
		},
		{
			name:           "comprehensive",
			disabled:       nil,
			enabledLookup:  combinationVisibleModules,
			disabledLookup: []string{},
		},
		{
			name:           "traditional-host",
			disabled:       []string{"business.k8s"},
			enabledLookup:  []string{"business.cmdb", "business.bizscope", "business.applications", "business.deploy", "business.filedist", "business.observability", "business.cicd"},
			disabledLookup: []string{"business.k8s"},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			desired := desiredForVisible(tc.disabled...)
			if err := modulegovernance.ValidateActivation(desired); err != nil {
				t.Fatalf("%s combination must pass activation validation: %v", tc.name, err)
			}
			enabled := modulegovernance.EnabledSet(desired)
			for _, id := range tc.enabledLookup {
				if !enabled[id] {
					t.Fatalf("%s: module %s must be enabled", tc.name, id)
				}
			}
			for _, id := range tc.disabledLookup {
				if enabled[id] {
					t.Fatalf("%s: module %s must be disabled", tc.name, id)
				}
			}
			assertEnabledMatches(t, tc.name, enabled, desiredToEnabledLookup(desired))
			assertTopologicalOrderCoversEnabled(t, tc.name, enabled)
			assertIntegrationPrerequisites(t, tc.name, enabled)
		})
	}
}

func desiredToEnabledLookup(desired map[string]modulegovernance.DesiredState) map[string]bool {
	out := make(map[string]bool, len(desired))
	for id, state := range desired {
		out[id] = state == modulegovernance.DesiredEnabled
	}
	return out
}

func TestModuleCombinationNegativeBoundaries(t *testing.T) {
	cases := []struct {
		name    string
		desired map[string]modulegovernance.DesiredState
		key     string
		module  string
	}{
		{
			name: "deploy-without-cmdb",
			desired: map[string]modulegovernance.DesiredState{
				"business.deploy":       modulegovernance.DesiredEnabled,
				"business.applications": modulegovernance.DesiredEnabled,
				"business.cmdb":         modulegovernance.DesiredDisabled,
			},
			key:    modulegovernance.ErrKeyDependencyMissing,
			module: "business.deploy",
		},
		{
			name: "deploy-without-applications",
			desired: map[string]modulegovernance.DesiredState{
				"business.deploy":       modulegovernance.DesiredEnabled,
				"business.applications": modulegovernance.DesiredDisabled,
				"business.cmdb":         modulegovernance.DesiredEnabled,
			},
			key:    modulegovernance.ErrKeyDependencyMissing,
			module: "business.deploy",
		},
		{
			name: "internal-module-not-disableable",
			desired: map[string]modulegovernance.DesiredState{
				"credential": modulegovernance.DesiredDisabled,
			},
			key:    modulegovernance.ErrKeyNotDisableable,
			module: "credential",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := modulegovernance.ValidateActivation(tc.desired)
			if err == nil {
				t.Fatalf("%s must fail activation validation", tc.name)
			}
			if !hasValidationFinding(err, tc.key, tc.module) {
				t.Fatalf("%s: expected validation finding %s for module %s, got %v", tc.name, tc.key, tc.module, err)
			}
		})
	}
}

func hasValidationFinding(err error, key, moduleID string) bool {
	var single *modulegovernance.ValidationError
	if errors.As(err, &single) {
		return single.Key == key && (moduleID == "" || single.ModuleID == moduleID)
	}
	var many modulegovernance.ValidationErrors
	if errors.As(err, &many) {
		for _, item := range many {
			if item.Key == key && (moduleID == "" || item.ModuleID == moduleID) {
				return true
			}
		}
	}
	return false
}
