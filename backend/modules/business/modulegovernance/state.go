package modulegovernance

import (
	"strings"
	"time"
	"unicode"
)

// DesiredState is the administrator's persisted intent for a module.
type DesiredState string

// RuntimeState is what the current process actually assembled.
type RuntimeState string

// Desired and runtime module states reported by module governance.
const (
	DesiredEnabled  DesiredState = "enabled"
	DesiredDisabled DesiredState = "disabled"

	RuntimeStarting        RuntimeState = "starting"
	RuntimeActive          RuntimeState = "active"
	RuntimeBlocked         RuntimeState = "blocked"
	RuntimeFailed          RuntimeState = "failed"
	RuntimeRestartRequired RuntimeState = "restart_required"
	RuntimeDisabled        RuntimeState = "disabled"
)

// ModuleState separates desired intent from the current process runtime state.
type ModuleState struct {
	ModuleID         string                `json:"moduleId"`
	DesiredState     DesiredState          `json:"desiredState"`
	RuntimeState     RuntimeState          `json:"runtimeState"`
	ConfigVersion    uint64                `json:"configVersion"`
	LastStartedAt    *time.Time            `json:"lastStartedAt,omitempty"`
	LastErrorCode    string                `json:"lastErrorCode,omitempty"`
	LastErrorMessage string                `json:"lastErrorMessage,omitempty"`
	RestartRequired  bool                  `json:"restartRequired"`
	DependencyStatus string                `json:"dependencyStatus"`
	UpdatedBy        string                `json:"updatedBy,omitempty"`
	UpdatedAt        time.Time             `json:"updatedAt,omitempty"`
	BackgroundTasks  []BackgroundTaskState `json:"backgroundTasks,omitempty"`
}

// ValidDesiredState reports whether value is a supported desired state.
func ValidDesiredState(value DesiredState) bool {
	return value == DesiredEnabled || value == DesiredDisabled
}

// ValidRuntimeState reports whether value is a supported runtime state.
func ValidRuntimeState(value RuntimeState) bool {
	switch value {
	case RuntimeStarting, RuntimeActive, RuntimeBlocked, RuntimeFailed, RuntimeRestartRequired, RuntimeDisabled:
		return true
	default:
		return false
	}
}

// SanitizeErrorMessage trims control characters and bounds length so stored
// diagnostics never leak secrets or unbounded text.
func SanitizeErrorMessage(message string) string {
	message = strings.TrimSpace(message)
	if message == "" {
		return ""
	}
	var b strings.Builder
	for _, r := range message {
		if unicode.IsControl(r) {
			b.WriteRune(' ')
			continue
		}
		b.WriteRune(r)
	}
	out := strings.Join(strings.Fields(b.String()), " ")
	const maxLen = 240
	runes := []rune(out)
	if len(runes) > maxLen {
		out = string(runes[:maxLen])
	}
	return out
}
