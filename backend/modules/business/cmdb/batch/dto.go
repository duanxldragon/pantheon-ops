package batch

import (
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
)

const (
	// MaxHosts bounds one batch request so response memory and remote work stay
	// finite.
	MaxHosts = 20
	// WorkerConcurrency aligns with the per-user and per-host command provider
	// limits so one batch does not reject its own queued hosts.
	WorkerConcurrency = 2
	// DefaultCommandTimeoutSeconds is used when timeoutSeconds is omitted.
	DefaultCommandTimeoutSeconds = 30
	// MaxCommandTimeoutSeconds is the per-host command timeout ceiling for a
	// batch request.
	MaxCommandTimeoutSeconds = 60
	// MaxRequestDuration covers MaxHosts at WorkerConcurrency with the maximum
	// per-host timeout plus overhead for persistence and transport.
	MaxRequestDuration = 11 * time.Minute
)

// CommandRequest is the payload for one bounded batch command execution.
// Command text is transient and never persisted by the batch layer.
type CommandRequest struct {
	HostIDs        []uint64 `json:"hostIds"`
	Command        string   `json:"command"`
	TimeoutSeconds int      `json:"timeoutSeconds"`
}

// CommandHostResult is the bounded per-host outcome returned to the caller.
// Stdout and stderr are transient response data only.
type CommandHostResult struct {
	HostID      uint64 `json:"hostId"`
	Result      string `json:"result"`
	ExitCode    int    `json:"exitCode"`
	Stdout      string `json:"stdout"`
	Stderr      string `json:"stderr"`
	Truncated   bool   `json:"truncated"`
	OutputBytes int64  `json:"outputBytes"`
	DurationMs  int64  `json:"durationMs"`
	ErrorKey    string `json:"errorKey,omitempty"`
}

// CommandResponse aggregates ordered per-host command outcomes.
type CommandResponse struct {
	Requested int                 `json:"requested"`
	Succeeded int                 `json:"succeeded"`
	Failed    int                 `json:"failed"`
	Results   []CommandHostResult `json:"results"`
}

// InspectionRequest is the payload for fixed baseline batch inspections.
type InspectionRequest struct {
	HostIDs []uint64 `json:"hostIds"`
}

// InspectionHostResult is the per-host fixed inspection outcome. Checks are
// the redacted technical snapshot stored by the single-host inspection service.
type InspectionHostResult struct {
	HostID        uint64                   `json:"hostId"`
	Result        string                   `json:"result"`
	RunID         uint64                   `json:"runId,omitempty"`
	OverallStatus string                   `json:"overallStatus,omitempty"`
	ErrorKey      string                   `json:"errorKey,omitempty"`
	CheckCount    int                      `json:"checkCount"`
	PassCount     int                      `json:"passCount"`
	WarnCount     int                      `json:"warnCount"`
	FailCount     int                      `json:"failCount"`
	UnknownCount  int                      `json:"unknownCount"`
	DurationMs    int64                    `json:"durationMs"`
	Checks        []inspection.CheckResult `json:"checks"`
}

// InspectionResponse aggregates ordered per-host inspection outcomes.
type InspectionResponse struct {
	Requested int                    `json:"requested"`
	Succeeded int                    `json:"succeeded"`
	Failed    int                    `json:"failed"`
	Results   []InspectionHostResult `json:"results"`
}
