package modulegovernance

import (
	"errors"
	"testing"
)

func TestCatalogIsUniqueAndValid(t *testing.T) {
	if err := ValidateCatalog(); err != nil {
		t.Fatalf("catalog invalid: %v", err)
	}
	seen := map[string]bool{}
	for _, d := range Catalog() {
		if seen[d.ID] {
			t.Fatalf("duplicate module id %s", d.ID)
		}
		seen[d.ID] = true
	}
	visible := VisibleCatalog()
	if len(visible) != 8 {
		t.Fatalf("expected 8 visible modules, got %d", len(visible))
	}
	for _, d := range visible {
		if !d.CanDisable {
			t.Fatalf("visible module %s must be disableable", d.ID)
		}
	}
	for _, d := range Catalog() {
		if d.Category == CategoryInternal && d.Visible {
			t.Fatalf("internal module %s must not be visible", d.ID)
		}
		if d.Category == CategoryInternal && d.CanDisable {
			t.Fatalf("internal module %s must not be disableable", d.ID)
		}
	}
}

func TestValidateActivationRequiredDependencies(t *testing.T) {
	if err := ValidateActivation(map[string]DesiredState{"business.service": DesiredDisabled}); !IsValidationErrorKey(err, ErrKeyDependencyMissing) {
		t.Fatalf("disabling service while deploy enabled must fail, got %v", err)
	}
	if err := ValidateActivation(map[string]DesiredState{
		"business.service": DesiredDisabled,
		"business.deploy":  DesiredDisabled,
	}); err != nil {
		t.Fatalf("disabling service and deploy together must pass, got %v", err)
	}
	if err := ValidateActivation(map[string]DesiredState{"business.cmdb": DesiredDisabled}); !IsValidationErrorKey(err, ErrKeyDependencyMissing) {
		t.Fatalf("disabling cmdb while deploy enabled must fail, got %v", err)
	}
}

func TestValidateActivationRejectsUnknownAndInternal(t *testing.T) {
	if err := ValidateActivation(map[string]DesiredState{"business.unknown": DesiredDisabled}); !IsValidationErrorKey(err, ErrKeyUnknownModule) {
		t.Fatalf("unknown module must fail, got %v", err)
	}
	if err := ValidateActivation(map[string]DesiredState{"credential": DesiredDisabled}); !IsValidationErrorKey(err, ErrKeyNotDisableable) {
		t.Fatalf("internal module must fail, got %v", err)
	}
	if err := ValidateActivation(map[string]DesiredState{"business.cmdb": DesiredState("bogus")}); !IsValidationErrorKey(err, ErrKeyInvalidState) {
		t.Fatalf("invalid state must fail, got %v", err)
	}
}

func TestTopologicalOrderPutsDependenciesFirst(t *testing.T) {
	order, err := TopologicalOrder(EnabledSet(map[string]DesiredState{}))
	if err != nil {
		t.Fatalf("topological order: %v", err)
	}
	position := map[string]int{}
	for i, id := range order {
		position[id] = i
	}
	for _, d := range Catalog() {
		for _, dep := range d.RequiredModules {
			if position[dep] >= position[d.ID] {
				t.Fatalf("required dependency %s must start before %s", dep, d.ID)
			}
		}
	}
}

func TestTopologicalOrderDetectsCycle(t *testing.T) {
	original := catalog
	defer func() { catalog = original }()
	catalog = []ModuleDescriptor{
		{ID: "a", Name: "A", Category: CategoryCore, RequiredModules: []string{"b"}, CanDisable: true, Visible: true, Scope: ScopeInstance},
		{ID: "b", Name: "B", Category: CategoryCore, RequiredModules: []string{"a"}, CanDisable: true, Visible: true, Scope: ScopeInstance},
	}
	_, err := TopologicalOrder(map[string]bool{"a": true, "b": true})
	if !IsValidationErrorKey(err, ErrKeyDependencyCycle) {
		t.Fatalf("expected cycle error, got %v", err)
	}
}

func TestValidateIntegrationRequiresEnabledModules(t *testing.T) {
	desc, ok := FindIntegration("k8s.cmdb.remote_install")
	if !ok {
		t.Fatal("missing integration k8s.cmdb.remote_install")
	}
	if err := ValidateIntegration(desc, map[string]bool{"business.k8s": true, "business.cmdb": false}); !IsValidationErrorKey(err, ErrKeyIntegrationPrereq) {
		t.Fatalf("expected prerequisite error, got %v", err)
	}
	if err := ValidateIntegration(desc, map[string]bool{"business.k8s": true, "business.cmdb": true}); err != nil {
		t.Fatalf("expected valid integration, got %v", err)
	}
	required, ok := FindIntegration("deploy.service.state")
	if !ok || !required.Required {
		t.Fatal("deploy.service.state must be required")
	}
}

func TestSanitizeErrorMessageBoundsAndStripsControlChars(t *testing.T) {
	got := SanitizeErrorMessage("  line1\nline2\t\x00  " + string(make([]byte, 0)))
	if got != "line1 line2" {
		t.Fatalf("unexpected sanitized message: %q", got)
	}
	long := make([]rune, 400)
	for i := range long {
		long[i] = 'x'
	}
	if len([]rune(SanitizeErrorMessage(string(long)))) != 240 {
		t.Fatal("message must be bounded to 240 runes")
	}
}

func TestIntegrationCatalogUniqueAndReferencesValidModules(t *testing.T) {
	seen := map[string]bool{}
	for _, item := range Integrations() {
		if seen[item.ID] {
			t.Fatalf("duplicate integration id %s", item.ID)
		}
		seen[item.ID] = true
		if _, ok := FindModule(item.SourceModule); !ok {
			t.Fatalf("integration %s source module unknown: %s", item.ID, item.SourceModule)
		}
		if _, ok := FindModule(item.TargetModule); !ok {
			t.Fatalf("integration %s target module unknown: %s", item.ID, item.TargetModule)
		}
	}
	if !errors.Is(ErrInvalidCatalog, ErrInvalidCatalog) {
		t.Fatal("sentinel")
	}
}
