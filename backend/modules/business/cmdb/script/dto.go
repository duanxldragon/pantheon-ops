package script

// Stable script marketplace and DSL error keys.
const (
	KeyNotFound           = "business.cmdb.script.notFound"
	KeyKeyRequired        = "business.cmdb.script.keyRequired"
	KeyKeyInvalid         = "business.cmdb.script.keyInvalid"
	KeyKeyImmutable       = "business.cmdb.script.keyImmutable"
	KeyKindImmutable      = "business.cmdb.script.kindImmutable"
	KeyDefinitionTooLong  = "business.cmdb.script.definitionTooLong"
	KeyKeyExists          = "business.cmdb.script.keyExists"
	KeyNameRequired       = "business.cmdb.script.nameRequired"
	KeyNameTooLong        = "business.cmdb.script.nameTooLong"
	KeyDescriptionTooLong = "business.cmdb.script.descriptionTooLong"
	KeyKindInvalid        = "business.cmdb.script.kindInvalid"
	KeyBodyRequired       = "business.cmdb.script.bodyRequired"
	KeyBodyTooLong        = "business.cmdb.script.bodyTooLong"
	KeyBodyInvalid        = "business.cmdb.script.bodyInvalid"
	KeyParametersInvalid  = "business.cmdb.script.parametersInvalid"
	KeyChecksInvalid      = "business.cmdb.script.checksInvalid"
	KeyTimeoutInvalid     = "business.cmdb.script.timeoutInvalid"
	KeyStatusInvalid      = "business.cmdb.script.statusInvalid"
	KeyBuiltinReadonly    = "business.cmdb.script.builtinReadonly"
	KeyDisabled           = "business.cmdb.script.disabled"
	KeyKindMismatch       = "business.cmdb.script.kindMismatch"
	KeyParamRequired      = "business.cmdb.script.paramRequired"
	KeyParamInvalid       = "business.cmdb.script.paramInvalid"
	KeyParamType          = "business.cmdb.script.paramType"
	KeyParamRange         = "business.cmdb.script.paramRange"
	KeyRenderedTooLong    = "business.cmdb.script.renderedTooLong"
	KeyRequestFailed      = "request.failed"
)

// ParameterDef declares one validated template parameter. Templates use
// {{key}} placeholders; values are validated then POSIX-shell single-quoted
// before substitution.
type ParameterDef struct {
	Key         string   `json:"key"`
	Label       string   `json:"label,omitempty"`
	Type        string   `json:"type"`
	Required    bool     `json:"required,omitempty"`
	Default     string   `json:"default,omitempty"`
	Pattern     string   `json:"pattern,omitempty"`
	Min         *float64 `json:"min,omitempty"`
	Max         *float64 `json:"max,omitempty"`
	Options     []string `json:"options,omitempty"`
	MaxLength   int      `json:"maxLength,omitempty"`
	Description string   `json:"description,omitempty"`
}

// CheckDef declares one inspection DSL check. Command is transient at run
// time; the persisted inspection snapshot stores only status and fixed summary.
type CheckDef struct {
	ID             string `json:"id"`
	Label          string `json:"label,omitempty"`
	Command        string `json:"command"`
	ExpectExitCode *int   `json:"expectExitCode,omitempty"`
	ExpectContains string `json:"expectContains,omitempty"`
	WarnOnly       bool   `json:"warnOnly,omitempty"`
}

// Request is the create/update payload for one marketplace script.
type Request struct {
	Key            string         `json:"key"`
	Name           string         `json:"name"`
	Description    string         `json:"description"`
	Kind           string         `json:"kind"`
	Body           string         `json:"body"`
	Parameters     []ParameterDef `json:"parameters"`
	Checks         []CheckDef     `json:"checks"`
	TimeoutSeconds int            `json:"timeoutSeconds"`
	Status         string         `json:"status"`
}

// Response is the marketplace/read model returned by the API.
type Response struct {
	ID             uint64         `json:"id"`
	Key            string         `json:"key"`
	Name           string         `json:"name"`
	Description    string         `json:"description"`
	Kind           string         `json:"kind"`
	Body           string         `json:"body"`
	Parameters     []ParameterDef `json:"parameters"`
	Checks         []CheckDef     `json:"checks"`
	TimeoutSeconds int            `json:"timeoutSeconds"`
	Status         string         `json:"status"`
	Version        int            `json:"version"`
	Builtin        bool           `json:"builtin"`
	CreatedBy      string         `json:"createdBy"`
	UpdatedBy      string         `json:"updatedBy"`
	CreatedAt      string         `json:"createdAt"`
	UpdatedAt      string         `json:"updatedAt"`
}

// ListQuery filters the visible marketplace scripts.
type ListQuery struct {
	Keyword string
	Kind    string
	Status  string
}

// RunScriptRequest passes transient parameter values for one script execution.
type RunScriptRequest struct {
	Params map[string]interface{} `json:"params"`
}

// CommandRunResponse is the transient command-script execution response. It
// mirrors command.ExecuteResponse plus script identity; stdout/stderr are never
// persisted by the script layer.
type CommandRunResponse struct {
	ScriptID    uint64 `json:"scriptId"`
	ScriptKey   string `json:"scriptKey"`
	ID          uint64 `json:"id"`
	HostID      uint64 `json:"hostId"`
	Result      string `json:"result"`
	ExitCode    int    `json:"exitCode"`
	Stdout      string `json:"stdout"`
	Stderr      string `json:"stderr"`
	Truncated   bool   `json:"truncated"`
	OutputBytes int64  `json:"outputBytes"`
	DurationMs  int64  `json:"durationMs"`
	OccurredAt  string `json:"occurredAt"`
}
