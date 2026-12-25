package script

import (
	"encoding/json"
	"errors"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"gorm.io/datatypes"
)

const (
	maxScriptNameRunes        = 100
	maxScriptDescriptionRunes = 500
	maxScriptKeyBytes         = 48
	maxScriptBodyBytes        = 8 << 10
	maxScriptParameters       = 20
	maxScriptChecks           = 5
	maxCheckIDBytes           = 32
	maxCheckLabelRunes        = 120
	maxCheckCommandBytes      = 2 << 10
	maxCheckContainsBytes     = 256
	maxParamLabelRunes        = 100
	maxParamDescriptionRunes  = 300
	maxParamOptions           = 50
	maxParamOptionBytes       = 100
	maxParamPatternBytes      = 256
	maxParamStringRunes       = 500
	maxRenderedCommandBytes   = 8 << 10
	maxDefinitionBytes        = 48 << 10
	maxScriptTimeoutSeconds   = 60
	maxInspectTimeoutSeconds  = 30
	defaultInspectTimeout     = 15
	defaultCommandTimeout     = 30
	paramTypeString           = "string"
	paramTypeNumber           = "number"
	paramTypeBoolean          = "boolean"
	paramTypeEnum             = "enum"
	// MaxInspectionRequestDuration covers five checks at the 30-second
	// inspection DSL timeout ceiling plus persistence/transport overhead.
	MaxInspectionRequestDuration = 3 * time.Minute
)

var (
	scriptKeyRe     = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,47}$`)
	paramKeyRe      = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9_]{0,31}$`)
	checkIDRe       = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,31}$`)
	placeholderRe   = regexp.MustCompile(`\{\{\s*([a-zA-Z][a-zA-Z0-9_]{0,31})\s*\}\}`)
	validParamTypes = map[string]struct{}{
		paramTypeString: {}, paramTypeNumber: {}, paramTypeBoolean: {}, paramTypeEnum: {},
	}
)

// ValidatedDefinition is the normalized definition persisted for one script.
type ValidatedDefinition struct {
	Key            string
	Name           string
	Description    string
	Kind           string
	Body           string
	Parameters     []ParameterDef
	Checks         []CheckDef
	TimeoutSeconds int
	Status         string
	ParametersJSON datatypes.JSON
	ChecksJSON     datatypes.JSON
}

func hasControlChars(value string, allowWhitespace bool) bool {
	for _, r := range value {
		if r == 0 {
			return true
		}
		if allowWhitespace && (r == '\n' || r == '\r' || r == '\t') {
			continue
		}
		if unicode.IsControl(r) {
			return true
		}
	}
	return false
}

func templatePlaceholders(template string) ([]string, bool) {
	remaining := placeholderRe.ReplaceAllString(template, "")
	if strings.Contains(remaining, "{{") || strings.Contains(remaining, "}}") {
		return nil, false
	}
	matches := placeholderRe.FindAllStringSubmatch(template, -1)
	keys := make([]string, 0, len(matches))
	seen := make(map[string]struct{}, len(matches))
	for _, match := range matches {
		key := match[1]
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		keys = append(keys, key)
	}
	return keys, true
}

func compilePattern(pattern string) (*regexp.Regexp, bool) {
	if pattern == "" {
		return nil, true
	}
	if len(pattern) > maxParamPatternBytes || strings.ContainsRune(pattern, '\x00') {
		return nil, false
	}
	re, err := regexp.Compile(pattern)
	if err != nil || re.MatchString("") {
		// Empty-matching patterns are usually mistakes and make validation
		// semantics ambiguous; reject them fail-closed.
		return nil, false
	}
	return re, true
}

func validateParameterDefs(defs []ParameterDef) ([]ParameterDef, map[string]ParameterDef, error) {
	if len(defs) > maxScriptParameters {
		return nil, nil, errors.New(KeyParametersInvalid)
	}
	out := make([]ParameterDef, 0, len(defs))
	byKey := make(map[string]ParameterDef, len(defs))
	for _, raw := range defs {
		def := raw
		def.Key = strings.TrimSpace(def.Key)
		def.Label = strings.TrimSpace(def.Label)
		def.Description = strings.TrimSpace(def.Description)
		def.Type = strings.ToLower(strings.TrimSpace(def.Type))
		if !paramKeyRe.MatchString(def.Key) {
			return nil, nil, errors.New(KeyParametersInvalid)
		}
		if _, duplicate := byKey[def.Key]; duplicate {
			return nil, nil, errors.New(KeyParametersInvalid)
		}
		if _, ok := validParamTypes[def.Type]; !ok {
			return nil, nil, errors.New(KeyParametersInvalid)
		}
		if hasControlChars(def.Label, false) || utf8.RuneCountInString(def.Label) > maxParamLabelRunes ||
			hasControlChars(def.Description, false) || utf8.RuneCountInString(def.Description) > maxParamDescriptionRunes {
			return nil, nil, errors.New(KeyParametersInvalid)
		}
		if def.MaxLength < 0 || def.MaxLength > maxParamStringRunes {
			return nil, nil, errors.New(KeyParametersInvalid)
		}
		if def.MaxLength > 0 && def.Type != paramTypeString && def.Type != paramTypeEnum {
			return nil, nil, errors.New(KeyParametersInvalid)
		}
		if def.Type == paramTypeEnum {
			if len(def.Options) == 0 || len(def.Options) > maxParamOptions {
				return nil, nil, errors.New(KeyParametersInvalid)
			}
			seenOptions := make(map[string]struct{}, len(def.Options))
			for i, option := range def.Options {
				option = strings.TrimSpace(option)
				if option == "" || len(option) > maxParamOptionBytes || hasControlChars(option, false) {
					return nil, nil, errors.New(KeyParametersInvalid)
				}
				if _, dup := seenOptions[option]; dup {
					return nil, nil, errors.New(KeyParametersInvalid)
				}
				if def.MaxLength > 0 && (utf8.RuneCountInString(option) > def.MaxLength || len(option) > def.MaxLength*4) {
					return nil, nil, errors.New(KeyParametersInvalid)
				}
				seenOptions[option] = struct{}{}
				def.Options[i] = option
			}
		} else if len(def.Options) > 0 {
			return nil, nil, errors.New(KeyParametersInvalid)
		}
		if def.Pattern != "" {
			if def.Type != paramTypeString && def.Type != paramTypeEnum {
				return nil, nil, errors.New(KeyParametersInvalid)
			}
			if _, ok := compilePattern(def.Pattern); !ok {
				return nil, nil, errors.New(KeyParametersInvalid)
			}
		}
		if def.Min != nil || def.Max != nil {
			if def.Type != paramTypeNumber {
				return nil, nil, errors.New(KeyParametersInvalid)
			}
			if def.Min != nil && (math.IsNaN(*def.Min) || math.IsInf(*def.Min, 0)) {
				return nil, nil, errors.New(KeyParametersInvalid)
			}
			if def.Max != nil && (math.IsNaN(*def.Max) || math.IsInf(*def.Max, 0)) {
				return nil, nil, errors.New(KeyParametersInvalid)
			}
			if def.Min != nil && def.Max != nil && *def.Min > *def.Max {
				return nil, nil, errors.New(KeyParametersInvalid)
			}
		}
		def.Default = strings.TrimSpace(def.Default)
		if def.Default != "" {
			rawDefault, ok := typedDefault(def)
			if !ok {
				return nil, nil, errors.New(KeyParametersInvalid)
			}
			if _, err := prepareParamValue(def, rawDefault); err != nil {
				return nil, nil, errors.New(KeyParametersInvalid)
			}
		}
		out = append(out, def)
		byKey[def.Key] = def
	}
	return out, byKey, nil
}

func validateChecks(checks []CheckDef, params map[string]ParameterDef) ([]CheckDef, error) {
	if len(checks) == 0 || len(checks) > maxScriptChecks {
		return nil, errors.New(KeyChecksInvalid)
	}
	out := make([]CheckDef, 0, len(checks))
	seen := make(map[string]struct{}, len(checks))
	for _, raw := range checks {
		check := raw
		check.ID = strings.TrimSpace(check.ID)
		check.Label = strings.TrimSpace(check.Label)
		if !checkIDRe.MatchString(check.ID) || len(check.ID) > maxCheckIDBytes {
			return nil, errors.New(KeyChecksInvalid)
		}
		if _, dup := seen[check.ID]; dup {
			return nil, errors.New(KeyChecksInvalid)
		}
		seen[check.ID] = struct{}{}
		if hasControlChars(check.Label, false) || utf8.RuneCountInString(check.Label) > maxCheckLabelRunes {
			return nil, errors.New(KeyChecksInvalid)
		}
		check.Command = strings.TrimSpace(check.Command)
		if check.Command == "" || len(check.Command) > maxCheckCommandBytes || hasControlChars(check.Command, true) {
			return nil, errors.New(KeyChecksInvalid)
		}
		placeholders, ok := templatePlaceholders(check.Command)
		if !ok {
			return nil, errors.New(KeyChecksInvalid)
		}
		for _, key := range placeholders {
			def, declared := params[key]
			if !declared || (!def.Required && strings.TrimSpace(def.Default) == "") {
				return nil, errors.New(KeyChecksInvalid)
			}
		}
		if check.ExpectExitCode == nil {
			zero := 0
			check.ExpectExitCode = &zero
		} else if *check.ExpectExitCode < 0 || *check.ExpectExitCode > 255 {
			return nil, errors.New(KeyChecksInvalid)
		}
		check.ExpectContains = strings.TrimSpace(check.ExpectContains)
		if len(check.ExpectContains) > maxCheckContainsBytes || hasControlChars(check.ExpectContains, false) {
			return nil, errors.New(KeyChecksInvalid)
		}
		out = append(out, check)
	}
	return out, nil
}

// ValidateDefinition validates and normalizes one script payload before any
// database write or execution. Validation never echoes parameter/body details.
func ValidateDefinition(req Request) (*ValidatedDefinition, error) {
	key := strings.TrimSpace(req.Key)
	if key == "" {
		return nil, errors.New(KeyKeyRequired)
	}
	if !scriptKeyRe.MatchString(key) || len(key) > maxScriptKeyBytes {
		return nil, errors.New(KeyKeyInvalid)
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return nil, errors.New(KeyNameRequired)
	}
	if utf8.RuneCountInString(name) > maxScriptNameRunes || hasControlChars(name, false) {
		return nil, errors.New(KeyNameTooLong)
	}
	description := strings.TrimSpace(req.Description)
	if utf8.RuneCountInString(description) > maxScriptDescriptionRunes || hasControlChars(description, false) {
		return nil, errors.New(KeyDescriptionTooLong)
	}
	kind := strings.ToLower(strings.TrimSpace(req.Kind))
	if kind != KindCommand && kind != KindInspection {
		return nil, errors.New(KeyKindInvalid)
	}
	status := strings.ToLower(strings.TrimSpace(req.Status))
	if status == "" {
		status = StatusActive
	}
	if status != StatusActive && status != StatusDisabled {
		return nil, errors.New(KeyStatusInvalid)
	}
	params, paramByKey, err := validateParameterDefs(req.Parameters)
	if err != nil {
		return nil, err
	}
	timeout := req.TimeoutSeconds
	switch kind {
	case KindCommand:
		if timeout == 0 {
			timeout = defaultCommandTimeout
		}
		if timeout < 1 || timeout > maxScriptTimeoutSeconds {
			return nil, errors.New(KeyTimeoutInvalid)
		}
		if len(req.Checks) > 0 {
			return nil, errors.New(KeyChecksInvalid)
		}
		body := strings.TrimSpace(req.Body)
		if body == "" {
			return nil, errors.New(KeyBodyRequired)
		}
		if len(body) > maxScriptBodyBytes {
			return nil, errors.New(KeyBodyTooLong)
		}
		if hasControlChars(body, true) {
			return nil, errors.New(KeyBodyInvalid)
		}
		placeholders, ok := templatePlaceholders(body)
		if !ok {
			return nil, errors.New(KeyBodyInvalid)
		}
		for _, key := range placeholders {
			def, declared := paramByKey[key]
			if !declared || (!def.Required && strings.TrimSpace(def.Default) == "") {
				return nil, errors.New(KeyBodyInvalid)
			}
		}
		paramsJSON, _ := json.Marshal(params)
		checksJSON, _ := json.Marshal([]CheckDef{})
		if definitionTooLong(definitionPayload{
			key: key, name: name, description: description, kind: kind, body: body,
			timeout: timeout, status: status, paramsJSON: paramsJSON, checksJSON: checksJSON,
		}) {
			return nil, errors.New(KeyDefinitionTooLong)
		}
		return &ValidatedDefinition{
			Key: key, Name: name, Description: description, Kind: kind, Body: body,
			Parameters: params, Checks: []CheckDef{}, TimeoutSeconds: timeout, Status: status,
			ParametersJSON: datatypes.JSON(paramsJSON), ChecksJSON: datatypes.JSON(checksJSON),
		}, nil
	case KindInspection:
		if timeout == 0 {
			timeout = defaultInspectTimeout
		}
		if timeout < 1 || timeout > maxInspectTimeoutSeconds {
			return nil, errors.New(KeyTimeoutInvalid)
		}
		if strings.TrimSpace(req.Body) != "" {
			return nil, errors.New(KeyBodyInvalid)
		}
		checks, err := validateChecks(req.Checks, paramByKey)
		if err != nil {
			return nil, err
		}
		paramsJSON, _ := json.Marshal(params)
		checksJSON, _ := json.Marshal(checks)
		if definitionTooLong(definitionPayload{
			key: key, name: name, description: description, kind: kind, body: "",
			timeout: timeout, status: status, paramsJSON: paramsJSON, checksJSON: checksJSON,
		}) {
			return nil, errors.New(KeyDefinitionTooLong)
		}
		return &ValidatedDefinition{
			Key: key, Name: name, Description: description, Kind: kind, Body: "",
			Parameters: params, Checks: checks, TimeoutSeconds: timeout, Status: status,
			ParametersJSON: datatypes.JSON(paramsJSON), ChecksJSON: datatypes.JSON(checksJSON),
		}, nil
	default:
		return nil, errors.New(KeyKindInvalid)
	}
}

type definitionPayload struct {
	key, name, description, kind, body string
	timeout                            int
	status                             string
	paramsJSON, checksJSON             []byte
}

func definitionTooLong(input definitionPayload) bool {
	payload, err := json.Marshal(struct {
		Key            string          `json:"key"`
		Name           string          `json:"name"`
		Description    string          `json:"description"`
		Kind           string          `json:"kind"`
		Body           string          `json:"body"`
		Parameters     json.RawMessage `json:"parameters"`
		Checks         json.RawMessage `json:"checks"`
		TimeoutSeconds int             `json:"timeoutSeconds"`
		Status         string          `json:"status"`
	}{input.key, input.name, input.description, input.kind, input.body, input.paramsJSON, input.checksJSON, input.timeout, input.status})
	return err == nil && len(payload) > maxDefinitionBytes
}

func parseParametersJSON(raw []byte) ([]ParameterDef, error) {
	params := make([]ParameterDef, 0)
	if len(raw) == 0 {
		return params, nil
	}
	if err := json.Unmarshal(raw, &params); err != nil {
		return nil, errors.New(KeyParametersInvalid)
	}
	if params == nil {
		params = make([]ParameterDef, 0)
	}
	return params, nil
}

func parseChecksJSON(raw []byte) ([]CheckDef, error) {
	checks := make([]CheckDef, 0)
	if len(raw) == 0 {
		return checks, nil
	}
	if err := json.Unmarshal(raw, &checks); err != nil {
		return nil, errors.New(KeyChecksInvalid)
	}
	if checks == nil {
		checks = make([]CheckDef, 0)
	}
	return checks, nil
}

func shellQuote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "'\\''") + "'"
}

func toNumber(raw interface{}) (float64, bool) {
	switch value := raw.(type) {
	case float64:
		return value, true
	case float32:
		return float64(value), true
	case int:
		return float64(value), true
	case int32:
		return float64(value), true
	case int64:
		return float64(value), true
	case json.Number:
		parsed, err := value.Float64()
		return parsed, err == nil
	default:
		return 0, false
	}
}

func typedDefault(def ParameterDef) (interface{}, bool) {
	switch def.Type {
	case paramTypeNumber:
		parsed, err := strconv.ParseFloat(strings.TrimSpace(def.Default), 64)
		return parsed, err == nil
	case paramTypeBoolean:
		switch strings.ToLower(strings.TrimSpace(def.Default)) {
		case "true":
			return true, true
		case "false":
			return false, true
		default:
			return nil, false
		}
	default:
		return def.Default, true
	}
}

func prepareParamValue(def ParameterDef, raw interface{}) (string, error) {
	switch def.Type {
	case paramTypeString, paramTypeEnum:
		value, ok := raw.(string)
		if !ok {
			return "", errors.New(KeyParamType)
		}
		if def.Required && strings.TrimSpace(value) == "" {
			return "", errors.New(KeyParamRequired)
		}
		if strings.ContainsRune(value, '\x00') {
			return "", errors.New(KeyParamInvalid)
		}
		maxLength := def.MaxLength
		if maxLength <= 0 {
			maxLength = maxParamStringRunes
		}
		if utf8.RuneCountInString(value) > maxLength || len(value) > maxLength*4 {
			return "", errors.New(KeyParamRange)
		}
		if def.Type == paramTypeEnum {
			found := false
			for _, option := range def.Options {
				if option == value {
					found = true
					break
				}
			}
			if !found {
				return "", errors.New(KeyParamRange)
			}
		}
		if def.Pattern != "" {
			re, ok := compilePattern(def.Pattern)
			if !ok || !re.MatchString(value) {
				return "", errors.New(KeyParamInvalid)
			}
		}
		return shellQuote(value), nil
	case paramTypeNumber:
		value, ok := toNumber(raw)
		if !ok || math.IsNaN(value) || math.IsInf(value, 0) {
			return "", errors.New(KeyParamType)
		}
		if def.Min != nil && value < *def.Min {
			return "", errors.New(KeyParamRange)
		}
		if def.Max != nil && value > *def.Max {
			return "", errors.New(KeyParamRange)
		}
		return strconv.FormatFloat(value, 'f', -1, 64), nil
	case paramTypeBoolean:
		value, ok := raw.(bool)
		if !ok {
			return "", errors.New(KeyParamType)
		}
		return strconv.FormatBool(value), nil
	default:
		return "", errors.New(KeyParametersInvalid)
	}
}

func prepareParameters(defs []ParameterDef, values map[string]interface{}) ([]ParameterDef, map[string]ParameterDef, map[string]string, error) {
	normalized, byKey, err := validateParameterDefs(defs)
	if err != nil {
		return nil, nil, nil, err
	}
	prepared := make(map[string]string, len(normalized))
	for key, raw := range values {
		def, ok := byKey[key]
		if !ok {
			return nil, nil, nil, errors.New(KeyParamInvalid)
		}
		if raw == nil {
			continue
		}
		value, prepErr := prepareParamValue(def, raw)
		if prepErr != nil {
			return nil, nil, nil, prepErr
		}
		prepared[key] = value
	}
	for _, def := range normalized {
		if _, ok := prepared[def.Key]; ok {
			continue
		}
		if def.Default != "" {
			rawDefault, ok := typedDefault(def)
			if !ok {
				return nil, nil, nil, errors.New(KeyParametersInvalid)
			}
			value, prepErr := prepareParamValue(def, rawDefault)
			if prepErr != nil {
				return nil, nil, nil, prepErr
			}
			prepared[def.Key] = value
		} else if def.Required {
			if _, supplied := values[def.Key]; !supplied {
				return nil, nil, nil, errors.New(KeyParamRequired)
			}
		}
	}
	return normalized, byKey, prepared, nil
}

// ValidateParameterValues validates runtime parameter values against the
// declared schema (required/default/type/range/enum/pattern) without
// rendering a command template. Callers such as the scheduler use it before
// persisting parameter snapshots; execution still re-validates on render.
func ValidateParameterValues(defs []ParameterDef, values map[string]interface{}) error {
	_, _, _, err := prepareParameters(defs, values)
	return err
}

// RenderTemplate validates transient parameter values against the declared
// schema and substitutes {{key}} placeholders with shell-safe values.
func RenderTemplate(template string, defs []ParameterDef, values map[string]interface{}) (string, error) {
	_, byKey, prepared, err := prepareParameters(defs, values)
	if err != nil {
		return "", err
	}
	placeholders, ok := templatePlaceholders(template)
	if !ok {
		return "", errors.New(KeyBodyInvalid)
	}
	for _, key := range placeholders {
		if _, declared := byKey[key]; !declared {
			return "", errors.New(KeyParamInvalid)
		}
		if _, present := prepared[key]; !present {
			return "", errors.New(KeyParamRequired)
		}
	}
	rendered := placeholderRe.ReplaceAllStringFunc(template, func(token string) string {
		match := placeholderRe.FindStringSubmatch(token)
		if len(match) < 2 {
			return token
		}
		return prepared[match[1]]
	})
	if len(rendered) > maxRenderedCommandBytes || strings.ContainsRune(rendered, '\x00') {
		return "", errors.New(KeyRenderedTooLong)
	}
	return rendered, nil
}

func renderChecks(checks []CheckDef, defs []ParameterDef, values map[string]interface{}) ([]string, error) {
	commands := make([]string, 0, len(checks))
	for _, check := range checks {
		rendered, err := RenderTemplate(check.Command, defs, values)
		if err != nil {
			return nil, err
		}
		commands = append(commands, rendered)
	}
	return commands, nil
}
