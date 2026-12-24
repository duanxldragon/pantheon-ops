package deploy

import (
	"errors"
	"reflect"
	"strings"
	"testing"
)

// Detail-bearing template errors must still map to HTTP 400, not fall through
// to a generic 500.
func TestDeployTaskValidationErrorClassifiesTemplateDetail(t *testing.T) {
	cases := []struct {
		message string
		want    bool
	}{
		{message: errDeployTaskTemplateInvalid, want: true},
		{message: errDeployTaskTemplateInvalid + ": step prepare: cycle detected in step dependencies at step prepare", want: true},
		{message: errDeployTaskTemplateParamsInvalid + ": step prepare: missing param target", want: true},
		{message: "database is down", want: false},
	}
	for _, tc := range cases {
		if got := deployTaskValidationError(errors.New(tc.message)); got != tc.want {
			t.Fatalf("deployTaskValidationError(%q) = %v, want %v", tc.message, got, tc.want)
		}
	}
}

// Script steps need no package lookup, so the snapshot builder can be exercised
// without a database.
func newSnapshotContractService() *DeployService {
	return newDeployTestService(nil, nil)
}

func snapshotContractTemplate(steps []TemplateStepResponse) *TemplateResponse {
	return &TemplateResponse{ID: 1, Name: "contract", Steps: steps}
}

func TestValidateStepConfigTypesRejectsWrongShapes(t *testing.T) {
	cases := []struct {
		name   string
		config map[string]any
		want   string
	}{
		{name: "scalar dependencies", config: map[string]any{"dependencies": "prepare"}, want: "dependencies must be an array of strings"},
		{name: "non-string dependency", config: map[string]any{"dependencies": []any{"prepare", 3}}, want: "dependencies must be an array of strings"},
		{name: "scalar condition", config: map[string]any{"condition": "on_success"}, want: "condition must be an object"},
		{name: "non-string condition type", config: map[string]any{"condition": map[string]any{"type": 1}}, want: "condition.type must be a string"},
		{name: "unknown condition type", config: map[string]any{"condition": map[string]any{"type": "sometimes"}}, want: "condition.type is not supported"},
		{name: "non-string failure policy", config: map[string]any{"failurePolicy": 1}, want: "failurePolicy must be a string"},
		{name: "unknown failure policy", config: map[string]any{"failurePolicy": "keep_going"}, want: "failurePolicy is not supported"},
		{name: "scalar platform scripts", config: map[string]any{"platformScripts": "echo linux"}, want: "platformScripts must be an object mapping OS names to script strings"},
		{name: "array platform scripts", config: map[string]any{"platformScripts": []any{"echo linux"}}, want: "platformScripts must be an object mapping OS names to script strings"},
		{name: "non-string platform script", config: map[string]any{"platformScripts": map[string]any{"linux": 1}}, want: "platformScripts must be an object mapping OS names to script strings"},
		{name: "empty platform script", config: map[string]any{"platformScripts": map[string]any{"linux": "  "}}, want: "platformScripts must be an object mapping OS names to script strings"},
		{name: "forged invalid marker", config: map[string]any{"platformScripts": map[string]any{"_invalid": "broken json"}}, want: "platformScripts must be an object mapping OS names to script strings"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := validateStepConfigTypes(tc.config)
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("expected %q, got %v", tc.want, err)
			}
		})
	}
	if err := validateStepConfigTypes(map[string]any{
		"dependencies":    []string{"prepare"},
		"condition":       map[string]any{"type": "on_failure"},
		"failurePolicy":   FailurePolicyContinueHosts,
		"platformScripts": map[string]any{"linux": "echo linux", "redhat": "echo redhat"},
	}); err != nil {
		t.Fatalf("expected valid config, got %v", err)
	}
}

func TestBuildTemplateAggregateRejectsInvalidPlatformScripts(t *testing.T) {
	_, _, err := newSnapshotContractService().buildTemplateAggregate(CreateTemplateRequest{
		Name:          "bad-scripts",
		Version:       "v1",
		ExecutionMode: ExecutionModeOrchestrated,
		DefaultAction: TaskActionInstall,
		Steps: []TemplateStepPayload{{
			StepCode:   "prepare",
			StepType:   TemplateStepTypeScript,
			Action:     TaskActionInstall,
			StepConfig: map[string]any{"platformScripts": "echo linux"},
		}},
	}, "tester")
	if err == nil || !strings.Contains(err.Error(), "step prepare: platformScripts must be an object mapping OS names to script strings") {
		t.Fatalf("expected step-scoped platformScripts error, got %v", err)
	}
}

func TestBuildExecutionSnapshotRejectsBrokenDAGWithStepName(t *testing.T) {
	cases := []struct {
		name  string
		steps []TemplateStepResponse
		want  string
	}{
		{
			name:  "unknown dependency",
			steps: []TemplateStepResponse{{StepCode: "install", StepType: TemplateStepTypeScript, StepConfig: map[string]any{"dependencies": []any{"prepare"}}}},
			want:  "step install depends on unknown step prepare",
		},
		{
			name: "duplicate step key",
			steps: []TemplateStepResponse{
				{StepCode: "install", StepType: TemplateStepTypeScript},
				{StepCode: "install", StepType: TemplateStepTypeScript},
			},
			want: "duplicate step key: install",
		},
		{
			name:  "unsupported condition type",
			steps: []TemplateStepResponse{{StepCode: "install", StepType: TemplateStepTypeScript, StepConfig: map[string]any{"condition": map[string]any{"type": "sometimes"}}}},
			want:  "step install: condition.type is not supported",
		},
		{
			name:  "wrong-typed dependencies",
			steps: []TemplateStepResponse{{StepCode: "install", StepType: TemplateStepTypeScript, StepConfig: map[string]any{"dependencies": "prepare"}}},
			want:  "step install: dependencies must be an array of strings",
		},
		{
			name:  "unsupported failure policy",
			steps: []TemplateStepResponse{{StepCode: "install", StepType: TemplateStepTypeScript, StepConfig: map[string]any{"failurePolicy": "keep_going"}}},
			want:  "step install: failurePolicy is not supported",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := newSnapshotContractService().buildDeployExecutionSnapshot(DeployPackage{}, snapshotContractTemplate(tc.steps), TaskActionInstall, nil)
			if err == nil {
				t.Fatalf("expected snapshot build to fail")
			}
			if !strings.HasPrefix(err.Error(), errDeployTaskTemplateInvalid+": ") || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("expected %q with template prefix, got %q", tc.want, err.Error())
			}
		})
	}
}

func TestResolveTemplateStepRejectsMalformedConfigWithStepCode(t *testing.T) {
	_, err := newSnapshotContractService().resolveTemplateStep(TemplateStepPayload{
		StepCode:   "prepare",
		StepType:   TemplateStepTypeScript,
		StepConfig: map[string]any{"dependencies": "install"},
	}, CreateTemplateRequest{DefaultAction: TaskActionInstall}, templateBasePackage{}, 0)
	if err == nil || !strings.Contains(err.Error(), "step prepare: dependencies must be an array of strings") {
		t.Fatalf("expected step-scoped config error, got %v", err)
	}
}

func TestBuildTemplateAggregateRejectsCycleWithStepCode(t *testing.T) {
	_, _, err := newSnapshotContractService().buildTemplateAggregate(CreateTemplateRequest{
		Name:          "cycle-template",
		Version:       "v1",
		ExecutionMode: ExecutionModeOrchestrated,
		DefaultAction: TaskActionInstall,
		Steps: []TemplateStepPayload{
			{StepCode: "prepare", StepName: "Prepare", StepType: TemplateStepTypeScript, Action: TaskActionInstall, Dependencies: []string{"install"}, StepConfig: map[string]any{"script": "echo prepare"}},
			{StepCode: "install", StepName: "Install", StepType: TemplateStepTypeScript, Action: TaskActionInstall, Dependencies: []string{"prepare"}, StepConfig: map[string]any{"script": "echo install"}},
		},
	}, "tester")
	if err == nil || !strings.HasPrefix(err.Error(), errDeployTaskTemplateInvalid+": ") || !strings.Contains(err.Error(), "cycle detected in step dependencies at step ") {
		t.Fatalf("expected stored template cycle to be rejected with template prefix, got %v", err)
	}
}

func TestBuildExecutionSnapshotRejectsCycle(t *testing.T) {
	_, err := newSnapshotContractService().buildDeployExecutionSnapshot(DeployPackage{}, snapshotContractTemplate([]TemplateStepResponse{
		{StepCode: "a", StepType: TemplateStepTypeScript, StepConfig: map[string]any{"dependencies": []any{"b"}}},
		{StepCode: "b", StepType: TemplateStepTypeScript, StepConfig: map[string]any{"dependencies": []any{"a"}}},
	}), TaskActionInstall, nil)
	if err == nil || !strings.Contains(err.Error(), "cycle detected in step dependencies at step ") {
		t.Fatalf("expected cycle error, got %v", err)
	}
}

func TestBuildExecutionSnapshotFallsBackForLegacyTemplateWithoutSteps(t *testing.T) {
	snapshot, err := newSnapshotContractService().buildDeployExecutionSnapshot(DeployPackage{}, snapshotContractTemplate(nil), TaskActionInstall, map[string]any{"version": "1.0"})
	if err != nil {
		t.Fatalf("build snapshot: %v", err)
	}
	if len(snapshot.Steps) != 1 || snapshot.Steps[0].StepCode != deployStepSnapshotTemplateDefault {
		t.Fatalf("expected single fallback step, got %+v", snapshot.Steps)
	}
	if snapshot.Steps[0].Action != TaskActionInstall || snapshot.Steps[0].TemplateParams["version"] != "1.0" {
		t.Fatalf("fallback step lost the task action or params: %+v", snapshot.Steps[0])
	}
}

func TestBuildExecutionSnapshotKeepsStepDefaultsAndOrder(t *testing.T) {
	snapshot, err := newSnapshotContractService().buildDeployExecutionSnapshot(DeployPackage{}, snapshotContractTemplate([]TemplateStepResponse{
		{
			StepCode:       "verify",
			StepType:       TemplateStepTypeScript,
			StepConfig:     map[string]any{"dependencies": []any{"install"}, "condition": map[string]any{"type": "on_success"}},
			TemplateParams: map[string]any{"target": "verify-default"},
		},
		{
			StepCode:       "install",
			StepType:       TemplateStepTypeScript,
			TemplateParams: map[string]any{"target": "install-default"},
		},
	}), TaskActionInstall, map[string]any{"version": "1.2.3"})
	if err != nil {
		t.Fatalf("build snapshot: %v", err)
	}
	if len(snapshot.Steps) != 2 || snapshot.Steps[0].StepCode != "verify" || snapshot.Steps[1].StepCode != "install" {
		t.Fatalf("expected declared step order, got %+v", snapshot.Steps)
	}
	if !reflect.DeepEqual(snapshot.Steps[0].Dependencies, []string{"install"}) {
		t.Fatalf("expected frozen dependency, got %v", snapshot.Steps[0].Dependencies)
	}
	if conditionType(snapshot.Steps[0].Condition) != "on_success" {
		t.Fatalf("expected frozen condition, got %v", snapshot.Steps[0].Condition)
	}
	for index, want := range []string{"verify-default", "install-default"} {
		params := snapshot.Steps[index].TemplateParams
		if params["target"] != want || params["version"] != "1.2.3" {
			t.Fatalf("step %d lost its own defaults or the task override: %v", index, params)
		}
	}
}
