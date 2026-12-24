package modulegovernance

import (
	"errors"
	"sort"
	"strings"
)

// Stable validation error keys. They are returned as error strings so the
// existing common.Fail mapping can surface them through i18n.
const (
	ErrKeyUnknownModule         = "business.module_governance.module_unknown"
	ErrKeyNotDisableable        = "business.module_governance.module_not_disableable"
	ErrKeyDependencyMissing     = "business.module_governance.dependency_missing"
	ErrKeyDependencyCycle       = "business.module_governance.dependency_cycle"
	ErrKeyDependencyConflict    = "business.module_governance.dependency_conflict"
	ErrKeyInvalidState          = "business.module_governance.invalid_state"
	ErrKeyInvalidIntegration    = "business.module_governance.integration_unknown"
	ErrKeyIntegrationPrereq     = "business.module_governance.integration_prerequisite_missing"
	ErrKeyIntegrationRequired   = "business.module_governance.integration_required"
	ErrKeyInvalidDependencyMode = "business.module_governance.invalid_dependency_mode"
	ErrKeyIntegrationDisabled   = "business.module_governance.integration_disabled"
)

// ValidationError carries a stable error key plus the offending module.
type ValidationError struct {
	Key      string `json:"key"`
	ModuleID string `json:"moduleId,omitempty"`
	Detail   string `json:"detail,omitempty"`
}

func (e *ValidationError) Error() string {
	if e.Detail == "" {
		return e.Key
	}
	return e.Key + ": " + e.Detail
}

// ValidationErrors aggregates all validation findings.
type ValidationErrors []ValidationError

func (v ValidationErrors) Error() string {
	if len(v) == 0 {
		return ""
	}
	parts := make([]string, 0, len(v))
	for _, item := range v {
		parts = append(parts, item.Error())
	}
	return strings.Join(parts, "; ")
}

// Err returns nil when empty so callers can use `if err := ...; err != nil`.
func (v ValidationErrors) Err() error {
	if len(v) == 0 {
		return nil
	}
	return v
}

// EnabledSet derives the enabled module IDs from desired state; unspecified
// modules default to enabled so upgrades never silently disable a module.
func EnabledSet(desired map[string]DesiredState) map[string]bool {
	enabled := make(map[string]bool, len(catalog))
	for _, d := range catalog {
		enabled[d.ID] = true
	}
	for id, state := range desired {
		if _, ok := FindModule(id); !ok {
			continue
		}
		enabled[id] = state != DesiredDisabled
	}
	return enabled
}

// ValidateActivation validates the desired state graph before saving or at
// startup. It checks unknown IDs, non-disableable modules, required
// dependencies, optional-dependency prerequisites, mutual exclusions and
// cycles.
func ValidateActivation(desired map[string]DesiredState) error {
	var findings ValidationErrors
	for id, state := range desired {
		desc, ok := FindModule(id)
		if !ok {
			findings = append(findings, ValidationError{Key: ErrKeyUnknownModule, ModuleID: id})
			continue
		}
		if !ValidDesiredState(state) {
			findings = append(findings, ValidationError{Key: ErrKeyInvalidState, ModuleID: id})
			continue
		}
		if state == DesiredDisabled && !desc.CanDisable {
			findings = append(findings, ValidationError{Key: ErrKeyNotDisableable, ModuleID: id})
		}
	}
	if len(findings) > 0 {
		return findings.Err()
	}

	enabled := EnabledSet(desired)
	for _, d := range catalog {
		if !enabled[d.ID] {
			continue
		}
		for _, req := range d.RequiredModules {
			if !enabled[req] {
				findings = append(findings, ValidationError{Key: ErrKeyDependencyMissing, ModuleID: d.ID, Detail: "requires " + req})
			}
		}
		for _, conflict := range d.ConflictsWith {
			if enabled[conflict] {
				findings = append(findings, ValidationError{Key: ErrKeyDependencyConflict, ModuleID: d.ID, Detail: "conflicts with " + conflict})
			}
		}
	}
	if len(findings) > 0 {
		return findings.Err()
	}
	if _, err := TopologicalOrder(enabled); err != nil {
		return err
	}
	return nil
}

// TopologicalOrder returns enabled module IDs in dependency-first order.
// Required and optional edges are both respected so dependency providers start
// before consumers. Unknown edges are ignored; catalog validation covers them.
func TopologicalOrder(enabled map[string]bool) ([]string, error) {
	ids := make([]string, 0, len(enabled))
	for id, on := range enabled {
		if on {
			ids = append(ids, id)
		}
	}
	sort.Strings(ids)
	inSet := make(map[string]bool, len(ids))
	for _, id := range ids {
		inSet[id] = true
	}
	// Edge dep -> module (dep must come first).
	edges := make(map[string][]string, len(ids))
	indegree := make(map[string]int, len(ids))
	for _, id := range ids {
		indegree[id] = 0
	}
	for _, id := range ids {
		desc, ok := FindModule(id)
		if !ok {
			continue
		}
		deps := append(append([]string{}, desc.RequiredModules...), desc.OptionalModules...)
		for _, dep := range deps {
			if !inSet[dep] {
				continue
			}
			edges[dep] = append(edges[dep], id)
			indegree[id]++
		}
	}
	ready := make([]string, 0, len(ids))
	for _, id := range ids {
		if indegree[id] == 0 {
			ready = append(ready, id)
		}
	}
	sort.Strings(ready)
	order := make([]string, 0, len(ids))
	for len(ready) > 0 {
		id := ready[0]
		ready = ready[1:]
		order = append(order, id)
		next := edges[id]
		sort.Strings(next)
		for _, dep := range next {
			indegree[dep]--
			if indegree[dep] == 0 {
				ready = append(ready, dep)
				sort.Strings(ready)
			}
		}
	}
	if len(order) != len(ids) {
		return nil, &ValidationError{Key: ErrKeyDependencyCycle}
	}
	return order, nil
}

// ValidateIntegration checks that an integration's source/target modules are
// enabled and that a required integration is never disabled.
func ValidateIntegration(integration IntegrationDescriptor, enabled map[string]bool) error {
	if integration.Required && !integration.DefaultEnabled {
		return &ValidationError{Key: ErrKeyInvalidIntegration, ModuleID: integration.ID}
	}
	if !enabled[integration.SourceModule] || !enabled[integration.TargetModule] {
		return &ValidationError{Key: ErrKeyIntegrationPrereq, ModuleID: integration.ID}
	}
	return nil
}

// IsValidationErrorKey reports whether err carries the given stable key.
func IsValidationErrorKey(err error, key string) bool {
	var ve *ValidationError
	if errors.As(err, &ve) {
		return ve.Key == key
	}
	var ves ValidationErrors
	if errors.As(err, &ves) {
		for _, item := range ves {
			if item.Key == key {
				return true
			}
		}
	}
	return false
}
