package modulegovernance

import (
	"fmt"
	"sort"
)

// ModulePlanEntry is one row of the read-only activation/shutdown plan shown
// to administrators. It explains which modules reference this module, which
// background tasks are still running, why unmount is blocked or pending and
// whether the module's entry is currently mounted in this process.
type ModulePlanEntry struct {
	ModuleID          string       `json:"moduleId"`
	DesiredState      DesiredState `json:"desiredState"`
	RuntimeState      RuntimeState `json:"runtimeState"`
	EntryMounted      bool         `json:"entryMounted"`
	Dependents        []string     `json:"dependents"`
	RunningTasks      []string     `json:"runningTasks"`
	InFlightTaskCount int          `json:"inFlightTaskCount"`
	BlockReasons      []string     `json:"blockReasons"`
	SafeStopReady     bool         `json:"safeStopReady"`
}

// BuildModulePlanEntries builds a deterministic, secret-free activation plan
// from already-loaded ModuleState rows and the compiled module catalog.
// It performs no I/O and never mutates module state.
func BuildModulePlanEntries(modules []ModuleState, rawRuntime map[string]RuntimeState) []ModulePlanEntry {
	byID := make(map[string]ModuleState, len(modules))
	for _, m := range modules {
		byID[CanonicalModuleID(m.ModuleID)] = m
	}
	isDesiredEnabled := func(id string) bool {
		if m, ok := byID[CanonicalModuleID(id)]; ok {
			return m.DesiredState != DesiredDisabled
		}
		return true
	}

	out := make([]ModulePlanEntry, 0, len(modules))
	for _, m := range modules {
		id := CanonicalModuleID(m.ModuleID)
		desc, hasDesc := FindModule(id)

		dependentSet := map[string]struct{}{}
		hardBlockSet := map[string]struct{}{}
		if hasDesc {
			for _, other := range Catalog() {
				if !isDesiredEnabled(other.ID) {
					continue
				}
				if containsString(append(append([]string{}, other.RequiredModules...), other.OptionalModules...), id) {
					dependentSet[other.ID] = struct{}{}
				}
				if containsString(other.RequiredModules, id) {
					hardBlockSet["required_by:"+other.ID] = struct{}{}
				}
			}
		}

		dependents := make([]string, 0, len(dependentSet))
		for dep := range dependentSet {
			dependents = append(dependents, dep)
		}
		sort.Strings(dependents)

		running := make([]string, 0, len(m.BackgroundTasks))
		for _, task := range m.BackgroundTasks {
			if task.Running {
				running = append(running, task.Name)
			}
		}
		sort.Strings(running)

		entryMounted := m.RuntimeState != RuntimeDisabled
		if raw, ok := rawRuntime[id]; ok && raw != "" {
			entryMounted = raw != RuntimeDisabled
		}
		reasons := hardBlockSet
		if m.DesiredState == DesiredDisabled {
			// Only reasons about safe stop / unload apply once administrator already chose disable.
			reasons = map[string]struct{}{}
			if entryMounted {
				reasons["restart_required_to_unmount"] = struct{}{}
			}
			if len(running) > 0 {
				reasons[fmt.Sprintf("in_flight_tasks:%d", len(running))] = struct{}{}
			}
		} else {
			if hasDesc && !desc.CanDisable {
				reasons["non_disableable_internal"] = struct{}{}
			}
			if !entryMounted {
				reasons["restart_required_to_mount"] = struct{}{}
			}
		}

		blockReasons := make([]string, 0, len(reasons))
		for reason := range reasons {
			blockReasons = append(blockReasons, reason)
		}
		sort.Strings(blockReasons)

		out = append(out, ModulePlanEntry{
			ModuleID:          id,
			DesiredState:      m.DesiredState,
			RuntimeState:      m.RuntimeState,
			EntryMounted:      entryMounted,
			Dependents:        dependents,
			RunningTasks:      running,
			InFlightTaskCount: len(running),
			BlockReasons:      blockReasons,
			SafeStopReady:     len(running) == 0,
		})
	}
	return out
}

func containsString(list []string, target string) bool {
	for _, item := range list {
		if CanonicalModuleID(item) == target {
			return true
		}
	}
	return false
}

// BuildPlanEntries builds activation plan rows using the raw runtime state
// snapshot (before restart_required display overrides) so EntryMounted always
// reflects what is actually mounted in this process.
func (s *Service) BuildPlanEntries(modules []ModuleState) []ModulePlanEntry {
	var raw map[string]RuntimeState
	if s != nil {
		s.mu.RLock()
		raw = make(map[string]RuntimeState, len(s.runtime.States))
		for k, v := range s.runtime.States {
			raw[CanonicalModuleID(k)] = v
		}
		s.mu.RUnlock()
	}
	return BuildModulePlanEntries(modules, raw)
}
