package script

import (
	"strings"
	"testing"
)

func floatPtr(value float64) *float64 { return &value }

func TestValidateDefinitionNormalizesCommandAndInspectionScripts(t *testing.T) {
	cmd, err := ValidateDefinition(Request{
		Key:  "disk-clean",
		Name: "磁盘检查",
		Kind: KindCommand,
		Body: "df -h -- {{path}}",
		Parameters: []ParameterDef{
			{Key: "path", Label: "路径", Type: "string", Required: true, Default: "/", Pattern: `^/[A-Za-z0-9._/-]*$`, MaxLength: 100},
		},
		TimeoutSeconds: 0,
		Status:         "",
	})
	if err != nil {
		t.Fatalf("validate command script: %v", err)
	}
	if cmd.TimeoutSeconds != defaultCommandTimeout || cmd.Status != StatusActive || cmd.Kind != KindCommand || cmd.Body != "df -h -- {{path}}" {
		t.Fatalf("unexpected normalized command: %+v", cmd)
	}
	if !strings.Contains(string(cmd.ChecksJSON), "[]") {
		t.Fatalf("command checks must persist empty array, got %s", cmd.ChecksJSON)
	}

	insp, err := ValidateDefinition(Request{
		Key:  "readiness",
		Name: "巡检",
		Kind: KindInspection,
		Checks: []CheckDef{
			{ID: "kernel", Command: "uname -s"},
			{ID: "root", Command: "test -r {{path}}", WarnOnly: true},
		},
		Parameters: []ParameterDef{
			{Key: "path", Type: "string", Default: "/"},
		},
	})
	if err != nil {
		t.Fatalf("validate inspection script: %v", err)
	}
	if insp.TimeoutSeconds != defaultInspectTimeout || insp.Body != "" || len(insp.Checks) != 2 || *insp.Checks[0].ExpectExitCode != 0 {
		t.Fatalf("unexpected normalized inspection: %+v", insp)
	}
}

func TestValidateDefinitionRejectsInvalidFields(t *testing.T) {
	base := Request{
		Key:        "demo",
		Name:       "Demo",
		Kind:       KindCommand,
		Body:       "echo {{name}}",
		Parameters: []ParameterDef{{Key: "name", Type: "string", Required: true}},
	}
	cases := []struct {
		name string
		edit func(*Request)
		want string
	}{
		{"empty key", func(r *Request) { r.Key = " " }, KeyKeyRequired},
		{"invalid key", func(r *Request) { r.Key = "Bad Key" }, KeyKeyInvalid},
		{"empty name", func(r *Request) { r.Name = " " }, KeyNameRequired},
		{"invalid kind", func(r *Request) { r.Kind = "other" }, KeyKindInvalid},
		{"invalid status", func(r *Request) { r.Status = "paused" }, KeyStatusInvalid},
		{"empty body", func(r *Request) { r.Body = " " }, KeyBodyRequired},
		{"too long body", func(r *Request) { r.Body = strings.Repeat("a", maxScriptBodyBytes+1) }, KeyBodyTooLong},
		{"nul body", func(r *Request) { r.Body = "echo a\x00b" }, KeyBodyInvalid},
		{"undeclared placeholder", func(r *Request) { r.Body = "echo {{missing}}" }, KeyBodyInvalid},
		{"optional placeholder without default", func(r *Request) { r.Parameters[0].Required = false }, KeyBodyInvalid},
		{"stray braces", func(r *Request) { r.Body = "echo {{name}} {{" }, KeyBodyInvalid},
		{"too many params", func(r *Request) {
			r.Body = "true"
			r.Parameters = nil
			for i := 0; i < maxScriptParameters+1; i++ {
				key := "p" + strconvItoa(i)
				r.Parameters = append(r.Parameters, ParameterDef{Key: key, Type: "string"})
			}
		}, KeyParametersInvalid},
		{"bad param key", func(r *Request) { r.Parameters[0].Key = "1bad" }, KeyParametersInvalid},
		{"bad param type", func(r *Request) { r.Parameters[0].Type = "object" }, KeyParametersInvalid},
		{"enum without options", func(r *Request) {
			r.Parameters = []ParameterDef{{Key: "name", Type: "enum"}}
			r.Body = "echo {{name}}"
		}, KeyParametersInvalid},
		{"enum default not option", func(r *Request) {
			r.Parameters = []ParameterDef{{Key: "name", Type: "enum", Options: []string{"a", "b"}, Default: "c"}}
			r.Body = "echo {{name}}"
		}, KeyParametersInvalid},
		{"enum option exceeds maxLength", func(r *Request) {
			r.Parameters = []ParameterDef{{Key: "name", Type: "enum", Options: []string{"toolong"}, MaxLength: 3}}
			r.Body = "echo {{name}}"
		}, KeyParametersInvalid},
		{"bad pattern", func(r *Request) { r.Parameters[0].Pattern = "(" }, KeyParametersInvalid},
		{"empty matching pattern", func(r *Request) { r.Parameters[0].Pattern = "a*" }, KeyParametersInvalid},
		{"pattern on number", func(r *Request) {
			r.Parameters = []ParameterDef{{Key: "name", Type: "number", Pattern: "^1$", MaxLength: 5}}
			r.Body = "echo {{name}}"
		}, KeyParametersInvalid},
		{"min greater than max", func(r *Request) {
			r.Parameters = []ParameterDef{{Key: "name", Type: "number", Min: floatPtr(9), Max: floatPtr(1)}}
			r.Body = "echo {{name}}"
		}, KeyParametersInvalid},
		{"timeout too large", func(r *Request) { r.TimeoutSeconds = 61 }, KeyTimeoutInvalid},
		{"command with checks", func(r *Request) {
			r.Checks = []CheckDef{{ID: "a", Command: "true"}}
		}, KeyChecksInvalid},
		{"inspection with body", func(r *Request) {
			r.Kind = KindInspection
			r.Checks = []CheckDef{{ID: "a", Command: "true"}}
		}, KeyBodyInvalid},
		{"inspection no checks", func(r *Request) {
			r.Kind = KindInspection
			r.Body = ""
			r.Checks = nil
		}, KeyChecksInvalid},
		{"inspection too many checks", func(r *Request) {
			r.Kind = KindInspection
			r.Body = ""
			r.Checks = nil
			for i := 0; i < maxScriptChecks+1; i++ {
				r.Checks = append(r.Checks, CheckDef{ID: "c" + strconvItoa(i), Command: "true"})
			}
		}, KeyChecksInvalid},
		{"inspection duplicate check id", func(r *Request) {
			r.Kind = KindInspection
			r.Body = ""
			r.Checks = []CheckDef{{ID: "same", Command: "true"}, {ID: "same", Command: "true"}}
		}, KeyChecksInvalid},
		{"inspection invalid check id", func(r *Request) {
			r.Kind = KindInspection
			r.Body = ""
			r.Checks = []CheckDef{{ID: "Bad ID", Command: "true"}}
		}, KeyChecksInvalid},
		{"inspection undeclared placeholder", func(r *Request) {
			r.Kind = KindInspection
			r.Body = ""
			r.Checks = []CheckDef{{ID: "a", Command: "echo {{missing}}"}}
		}, KeyChecksInvalid},
		{"inspection optional placeholder without default", func(r *Request) {
			r.Kind = KindInspection
			r.Body = ""
			r.Parameters = []ParameterDef{{Key: "name", Type: "string"}}
			r.Checks = []CheckDef{{ID: "a", Command: "echo {{name}}"}}
		}, KeyChecksInvalid},
		{"inspection timeout too large", func(r *Request) {
			r.Kind = KindInspection
			r.Body = ""
			r.Checks = []CheckDef{{ID: "a", Command: "true"}}
			r.TimeoutSeconds = 31
		}, KeyTimeoutInvalid},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := base
			req.Parameters = append([]ParameterDef(nil), base.Parameters...)
			tc.edit(&req)
			if _, err := ValidateDefinition(req); err == nil || err.Error() != tc.want {
				t.Fatalf("error = %v, want %q", err, tc.want)
			}
		})
	}
}

func TestValidateDefinitionRejectsOversizedDefinition(t *testing.T) {
	params := make([]ParameterDef, 0, maxScriptParameters)
	for i := 0; i < maxScriptParameters; i++ {
		options := make([]string, 0, maxParamOptions)
		for j := 0; j < maxParamOptions; j++ {
			options = append(options, strconvItoa(i)+"-"+strconvItoa(j)+"-"+strings.Repeat("a", 90))
		}
		params = append(params, ParameterDef{
			Key: "p" + strconvItoa(i), Type: paramTypeEnum, Options: options,
		})
	}
	if _, err := ValidateDefinition(Request{Key: "huge", Name: "Huge", Kind: KindCommand, Body: "uptime", Parameters: params}); err == nil || err.Error() != KeyDefinitionTooLong {
		t.Fatalf("oversized definition error = %v, want %s", err, KeyDefinitionTooLong)
	}
}

func TestRenderTemplateQuotesAndValidatesParameters(t *testing.T) {
	defs := []ParameterDef{
		{Key: "path", Type: "string", Required: true, MaxLength: 100},
		{Key: "count", Type: "number", Min: floatPtr(1), Max: floatPtr(10), Default: "3"},
		{Key: "service", Type: "enum", Options: []string{"sshd", "nginx"}, Default: "sshd"},
		{Key: "force", Type: "boolean"},
	}
	rendered, err := RenderTemplate(
		"cmd --path {{path}} --count {{count}} --service {{service}} --force {{force}}",
		defs,
		map[string]interface{}{
			"path":  "/tmp/it's ok; rm -rf /",
			"count": float64(5),
			"force": true,
		},
	)
	if err != nil {
		t.Fatalf("render template: %v", err)
	}
	want := "cmd --path '/tmp/it'\\''s ok; rm -rf /' --count 5 --service 'sshd' --force true"
	if rendered != want {
		t.Fatalf("rendered = %q, want %q", rendered, want)
	}

	// Injection payloads remain inside one single-quoted shell argument.
	injected, err := RenderTemplate("echo {{path}}", defs, map[string]interface{}{"path": "/$(touch /tmp/pwn)"})
	if err != nil {
		t.Fatalf("render injection sample: %v", err)
	}
	if injected != "echo '/$(touch /tmp/pwn)'" {
		t.Fatalf("unexpected injection quote: %q", injected)
	}

	assertRenderTemplateValueErrors(t, defs)
	assertRenderTemplateFormatErrors(t, defs)
}

func assertRenderTemplateValueErrors(t *testing.T, defs []ParameterDef) {
	t.Helper()
	if _, err := RenderTemplate("echo {{path}}", defs, map[string]interface{}{}); err == nil || err.Error() != KeyParamRequired {
		t.Fatalf("missing required error = %v", err)
	}
	if _, err := RenderTemplate("echo {{path}}", defs, map[string]interface{}{"path": 7.0}); err == nil || err.Error() != KeyParamType {
		t.Fatalf("wrong type error = %v", err)
	}
	if _, err := RenderTemplate("echo {{path}}", defs, map[string]interface{}{"path": "/ok", "unknown": "x"}); err == nil || err.Error() != KeyParamInvalid {
		t.Fatalf("unknown param error = %v", err)
	}
	if _, err := RenderTemplate("echo {{count}}", defs, map[string]interface{}{"count": float64(99)}); err == nil || err.Error() != KeyParamRange {
		t.Fatalf("range error = %v", err)
	}
	if _, err := RenderTemplate("echo {{service}}", defs, map[string]interface{}{"service": "apache"}); err == nil || err.Error() != KeyParamRange {
		t.Fatalf("enum error = %v", err)
	}
}

func assertRenderTemplateFormatErrors(t *testing.T, defs []ParameterDef) {
	t.Helper()
	patternDefs := []ParameterDef{{Key: "path", Type: "string", Pattern: `^/[A-Za-z0-9/._-]*$`}}
	if _, err := RenderTemplate("echo {{path}}", patternDefs, map[string]interface{}{"path": "/bad\npath"}); err == nil || err.Error() != KeyParamInvalid {
		t.Fatalf("pattern error = %v", err)
	}
	if _, err := RenderTemplate("echo {{path}}", defs, map[string]interface{}{"path": strings.Repeat("a", maxParamStringRunes+1)}); err == nil || err.Error() != KeyParamRange {
		t.Fatalf("length error = %v", err)
	}
	if _, err := RenderTemplate("echo {{count}}", defs, map[string]interface{}{"count": "not-number"}); err == nil || err.Error() != KeyParamType {
		t.Fatalf("number type error = %v", err)
	}
	if _, err := RenderTemplate("echo {{force}}", defs, map[string]interface{}{"force": "true"}); err == nil || err.Error() != KeyParamType {
		t.Fatalf("boolean type error = %v", err)
	}
}

func TestRenderTemplateRejectsRenderedLimit(t *testing.T) {
	body := strings.Repeat("a", maxRenderedCommandBytes-1) + "{{x}}"
	defs := []ParameterDef{{Key: "x", Type: "string"}}
	if _, err := RenderTemplate(body, defs, map[string]interface{}{"x": "b"}); err == nil || err.Error() != KeyRenderedTooLong {
		t.Fatalf("rendered limit error = %v", err)
	}
}

func strconvItoa(value int) string {
	const digits = "0123456789"
	if value == 0 {
		return "0"
	}
	out := ""
	for value > 0 {
		out = string(digits[value%10]) + out
		value /= 10
	}
	return out
}
