package orchestrator

import (
	"context"
	"reflect"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/deploy/executor"
)

func TestValidateDAGAcceptsDependencyOrder(t *testing.T) {
	validation := ValidateDAG([]DAGNode{
		{StepKey: "verify", Dependencies: []string{"install"}},
		{StepKey: "prepare"},
		{StepKey: "install", Dependencies: []string{"prepare"}},
	})
	if !validation.Valid {
		t.Fatalf("expected valid DAG, got %v", validation.Errors)
	}
}

func TestValidateDAGRejectsBrokenGraphs(t *testing.T) {
	cases := []struct {
		name  string
		nodes []DAGNode
		want  string
	}{
		{
			name:  "missing dependency",
			nodes: []DAGNode{{StepKey: "install", Dependencies: []string{"prepare"}}},
			want:  "step install depends on unknown step prepare",
		},
		{
			name:  "self dependency",
			nodes: []DAGNode{{StepKey: "install", Dependencies: []string{"install"}}},
			want:  "step install depends on itself",
		},
		{
			name:  "duplicate key",
			nodes: []DAGNode{{StepKey: "a"}, {StepKey: "a"}},
			want:  "duplicate step key: a",
		},
		{
			name:  "empty key",
			nodes: []DAGNode{{StepKey: " "}},
			want:  "step key must not be empty",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			validation := ValidateDAG(tc.nodes)
			if validation.Valid {
				t.Fatalf("expected invalid DAG")
			}
			if !strings.Contains(strings.Join(validation.Errors, "; "), tc.want) {
				t.Fatalf("expected %q in %v", tc.want, validation.Errors)
			}
		})
	}
}

// The DFS starts from a map entry, so the reported cycle step varies; assert it
// names one of the cycle members instead of pinning a map iteration order.
func TestValidateDAGReportsCycleStep(t *testing.T) {
	validation := ValidateDAG([]DAGNode{
		{StepKey: "a", Dependencies: []string{"b"}},
		{StepKey: "b", Dependencies: []string{"a"}},
	})
	if validation.Valid {
		t.Fatalf("expected invalid DAG")
	}
	const prefix = "cycle detected in step dependencies at step "
	_, cycleStep, found := strings.Cut(strings.Join(validation.Errors, "; "), prefix)
	if !found {
		t.Fatalf("expected cycle error in %v", validation.Errors)
	}
	if cycleStep != "a" && cycleStep != "b" {
		t.Fatalf("expected cycle step a or b, got %q", cycleStep)
	}
}

func TestOrderStepsRunsDependenciesFirst(t *testing.T) {
	plan := executor.ExecutionPlan{Steps: []executor.StepPlan{
		{StepKey: "verify", Dependencies: []string{"install"}},
		{StepKey: "install", Dependencies: []string{"prepare"}},
		{StepKey: "prepare"},
	}}
	got := stepKeys(orderSteps(plan))
	want := []string{"prepare", "install", "verify"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("unexpected order: got %v want %v", got, want)
	}
}

func TestOrderStepsKeepsDeclaredOrderWithoutDependencies(t *testing.T) {
	plan := executor.ExecutionPlan{Steps: []executor.StepPlan{
		{StepKey: "c"}, {StepKey: "b"}, {StepKey: "a"},
	}}
	got := stepKeys(orderSteps(plan))
	want := []string{"c", "b", "a"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("unexpected order: got %v want %v", got, want)
	}
}

func TestRunHostStepsHonorsConditionsAndFailurePolicy(t *testing.T) {
	provider := &recordingProvider{results: map[string]executor.StepResult{
		"install": {Status: StatusFailed, ErrorMessage: "boom"},
	}}
	registry := executor.NewRegistry()
	registry.Register(provider)
	run := New(registry).RunHostSteps(context.Background(), executor.ExecutionPlan{
		ExecutorType: "ssh",
		Steps: []executor.StepPlan{
			{StepKey: "prepare"},
			{StepKey: "install", Dependencies: []string{"prepare"}, ContinueOnHostFailure: true},
			// Dependent of a failed step must be skipped; the failed step itself
			// continues because its policy allows it.
			{StepKey: "verify", Dependencies: []string{"install"}, Condition: ConditionOnSuccess},
			{StepKey: "rollback", Dependencies: []string{"install"}, Condition: ConditionOnFailure},
			{StepKey: "report"},
		},
	}, nil)

	if run.Status != StatusFailed {
		t.Fatalf("expected failed host run, got %s", run.Status)
	}
	if !reflect.DeepEqual(provider.ran, []string{"prepare", "install", "rollback", "report"}) {
		t.Fatalf("unexpected executed steps: %v", provider.ran)
	}
	statuses := map[string]string{}
	for _, step := range run.Steps {
		statuses[step.StepKey] = step.Status
	}
	if statuses["verify"] != "skipped" {
		t.Fatalf("expected verify skipped, got %s", statuses["verify"])
	}
	if statuses["rollback"] != StatusSuccess {
		t.Fatalf("expected rollback success, got %s", statuses["rollback"])
	}
}

func TestRunHostStepsStopsOnFailFastAndParamEquals(t *testing.T) {
	provider := &recordingProvider{results: map[string]executor.StepResult{
		"install": {Status: StatusFailed, ErrorMessage: "boom"},
	}}
	registry := executor.NewRegistry()
	registry.Register(provider)
	run := New(registry).RunHostSteps(context.Background(), executor.ExecutionPlan{
		ExecutorType: "ssh",
		Steps: []executor.StepPlan{
			{StepKey: "install"},
			{StepKey: "report"},
		},
	}, nil)
	if run.Status != StatusFailed {
		t.Fatalf("expected failed host run, got %s", run.Status)
	}
	if !reflect.DeepEqual(provider.ran, []string{"install"}) {
		t.Fatalf("fail-fast must stop after install, got %v", provider.ran)
	}

	paramProvider := &recordingProvider{}
	paramRegistry := executor.NewRegistry()
	paramRegistry.Register(paramProvider)
	paramRun := New(paramRegistry).RunHostSteps(context.Background(), executor.ExecutionPlan{
		ExecutorType: "ssh",
		Steps: []executor.StepPlan{
			{StepKey: "install", Condition: ConditionParamEquals, ConditionParams: map[string]any{"current": "install", "value": "repair"}},
			{StepKey: "configure"},
		},
	}, nil)
	if !reflect.DeepEqual(paramProvider.ran, []string{"configure"}) {
		t.Fatalf("param_equals mismatch must skip install, got %v", paramProvider.ran)
	}
	if paramRun.Status != StatusSuccess {
		t.Fatalf("expected success host run, got %s", paramRun.Status)
	}
}

func stepKeys(steps []executor.StepPlan) []string {
	keys := make([]string, 0, len(steps))
	for _, step := range steps {
		keys = append(keys, step.StepKey)
	}
	return keys
}

// recordingProvider is a StepProvider that records execution order.
type recordingProvider struct {
	results map[string]executor.StepResult
	ran     []string
}

func (p *recordingProvider) Type() string { return "ssh" }

func (p *recordingProvider) Validate(context.Context, executor.ExecutionPlan) error { return nil }

func (p *recordingProvider) ExecuteStep(_ context.Context, req executor.StepRequest, _ executor.LogWriter) executor.StepResult {
	p.ran = append(p.ran, req.StepKey)
	if result, ok := p.results[req.StepKey]; ok {
		return result
	}
	return executor.StepResult{Status: StatusSuccess}
}

func (p *recordingProvider) Cancel(context.Context, executor.ExecutionHandle) error { return nil }
