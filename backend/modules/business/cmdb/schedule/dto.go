package schedule

const (
	// Stable schedule center validation and state error keys.
	keyNotFound           = "business.cmdb.schedule.notFound"
	keyNameRequired       = "business.cmdb.schedule.nameRequired"
	keyNameInvalid        = "business.cmdb.schedule.nameInvalid"
	keyNameTooLong        = "business.cmdb.schedule.nameTooLong"
	keyNameExists         = "business.cmdb.schedule.nameExists"
	keyDescriptionTooLong = "business.cmdb.schedule.descriptionTooLong"
	keyScriptRequired     = "business.cmdb.schedule.scriptRequired"
	keyHostsRequired      = "business.cmdb.schedule.hostsRequired"
	keyTooManyHosts       = "business.cmdb.schedule.tooManyHosts"
	keyInvalidHost        = "business.cmdb.schedule.invalidHost"
	keyCronInvalid        = "business.cmdb.schedule.cronInvalid"
	keyTimezoneInvalid    = "business.cmdb.schedule.timezoneInvalid"
	keyParamsTooLong      = "business.cmdb.schedule.paramsTooLong"
	keyBusy               = "business.cmdb.schedule.busy"
	keyLeaseLost          = "business.cmdb.schedule.leaseLost"
	keyRequestFailed      = "request.failed"
)

// Request is the create/update payload for one scheduled task.
type Request struct {
	Name        string                 `json:"name"`
	Description string                 `json:"description"`
	ScriptID    uint64                 `json:"scriptId"`
	HostIDs     []uint64               `json:"hostIds"`
	Params      map[string]interface{} `json:"params"`
	CronExpr    string                 `json:"cronExpr"`
	Timezone    string                 `json:"timezone"`
	Enabled     bool                   `json:"enabled"`
}

// StateRequest toggles automatic scheduling without editing other fields.
type StateRequest struct {
	Enabled *bool `json:"enabled"`
}

// PreviewRequest validates a cron expression/timezone and previews its next
// five fire times.
type PreviewRequest struct {
	CronExpr string `json:"cronExpr"`
	Timezone string `json:"timezone"`
}

// PreviewResponse is the server-computed preview of the next fire times.
type PreviewResponse struct {
	CronExpr   string   `json:"cronExpr"`
	Timezone   string   `json:"timezone"`
	NextFireAt []string `json:"nextFireAt"`
}

// ListQuery filters tenant schedule jobs.
type ListQuery struct {
	Keyword    string
	Enabled    string
	ScriptKind string
}

// Response is the schedule job read model returned by the API.
type Response struct {
	ID             uint64                 `json:"id"`
	Name           string                 `json:"name"`
	Description    string                 `json:"description"`
	ScriptID       uint64                 `json:"scriptId"`
	ScriptKey      string                 `json:"scriptKey"`
	ScriptName     string                 `json:"scriptName"`
	ScriptKind     string                 `json:"scriptKind"`
	ScriptBuiltin  bool                   `json:"scriptBuiltin"`
	HostIDs        []uint64               `json:"hostIds"`
	Params         map[string]interface{} `json:"params"`
	CronExpr       string                 `json:"cronExpr"`
	Timezone       string                 `json:"timezone"`
	Enabled        bool                   `json:"enabled"`
	NextFireAt     *string                `json:"nextFireAt,omitempty"`
	LastRunAt      *string                `json:"lastRunAt,omitempty"`
	LastRunID      uint64                 `json:"lastRunId"`
	LastRunStatus  string                 `json:"lastRunStatus"`
	LastErrorKey   string                 `json:"lastErrorKey"`
	LastDurationMs int64                  `json:"lastDurationMs"`
	CreatedBy      string                 `json:"createdBy"`
	UpdatedBy      string                 `json:"updatedBy"`
	CreatedAt      string                 `json:"createdAt"`
	UpdatedAt      string                 `json:"updatedAt"`
}

// HostResult stores metadata-only outcome for one host in a scheduled run.
type HostResult struct {
	HostID                 uint64 `json:"hostId"`
	Result                 string `json:"result"`
	ErrorKey               string `json:"errorKey,omitempty"`
	DurationMs             int64  `json:"durationMs"`
	ExitCode               *int   `json:"exitCode,omitempty"`
	OutputBytes            int64  `json:"outputBytes,omitempty"`
	RecordID               uint64 `json:"recordId,omitempty"`
	InspectionOverallState string `json:"inspectionOverallStatus,omitempty"`
	CheckCount             int    `json:"checkCount,omitempty"`
	PassCount              int    `json:"passCount,omitempty"`
	WarnCount              int    `json:"warnCount,omitempty"`
	FailCount              int    `json:"failCount,omitempty"`
	UnknownCount           int    `json:"unknownCount,omitempty"`
}

// RunResponse is the metadata-only run history model.
type RunResponse struct {
	ID            uint64       `json:"id"`
	JobID         uint64       `json:"jobId"`
	TriggerSource string       `json:"triggerSource"`
	ScheduledFor  *string      `json:"scheduledFor,omitempty"`
	Status        string       `json:"status"`
	HostCount     int          `json:"hostCount"`
	SuccessCount  int          `json:"successCount"`
	FailedCount   int          `json:"failedCount"`
	ErrorKey      string       `json:"errorKey"`
	DurationMs    int64        `json:"durationMs"`
	OperatorID    uint64       `json:"operatorId,omitempty"`
	HostResults   []HostResult `json:"hostResults"`
	StartedAt     string       `json:"startedAt"`
	FinishedAt    *string      `json:"finishedAt,omitempty"`
}
