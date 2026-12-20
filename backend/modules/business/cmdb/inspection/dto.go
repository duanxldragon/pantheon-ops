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
