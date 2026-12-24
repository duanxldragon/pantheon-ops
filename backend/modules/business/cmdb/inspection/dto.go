package inspection

// CheckResult is one fixed baseline check outcome returned to the host
// workbench. Summary contains only technical metric values for that check.
type CheckResult struct {
	ID      string `json:"id"`
	Status  string `json:"status"`
	Summary string `json:"summary"`
}

// RunResponse is the redacted inspection run snapshot returned by the API.
type RunResponse struct {
	ID            uint64        `json:"id"`
	HostID        uint64        `json:"hostId"`
	Actor         string        `json:"actor"`
	Profile       string        `json:"profile"`
	Result        string        `json:"result"`
	OverallStatus string        `json:"overallStatus"`
	ErrorKey      string        `json:"errorKey,omitempty"`
	CheckCount    int           `json:"checkCount"`
	PassCount     int           `json:"passCount"`
	WarnCount     int           `json:"warnCount"`
	FailCount     int           `json:"failCount"`
	UnknownCount  int           `json:"unknownCount"`
	DurationMs    int64         `json:"durationMs"`
	OccurredAt    string        `json:"occurredAt"`
	Checks        []CheckResult `json:"checks"`
}

// CustomCheckSpec describes one bounded declarative inspection check produced
// by the CMDB inspection DSL. Command is transient and never persisted; the
// persisted run snapshot stores only check status and fixed summary text.
type CustomCheckSpec struct {
	ID             string `json:"id"`
	Command        string `json:"command"`
	ExpectExitCode int    `json:"expectExitCode"`
	ExpectContains string `json:"expectContains,omitempty"`
	WarnOnly       bool   `json:"warnOnly,omitempty"`
}

// CustomInspectionRequest is the bounded request for a DSL inspection run.
type CustomInspectionRequest struct {
	Profile        string            `json:"profile"`
	Checks         []CustomCheckSpec `json:"checks"`
	TimeoutSeconds int               `json:"timeoutSeconds"`
}
