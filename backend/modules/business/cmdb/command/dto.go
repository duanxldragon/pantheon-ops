package command

// ExecuteRequest is the single-host non-interactive command payload. The
// command text is transient and is never persisted in history.
type ExecuteRequest struct {
	Command        string `json:"command"`
	TimeoutSeconds int    `json:"timeoutSeconds"`
}

// ExecuteResponse is the bounded outcome returned only to the authorized
// caller. Command text is not echoed back; stdout/stderr are transient.
type ExecuteResponse struct {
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
