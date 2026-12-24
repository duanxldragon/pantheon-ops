package agent

const (
	// Stable Agent validation and state error keys.
	keyNotFound       = "business.cmdb.agent.notFound"
	keyNameRequired   = "business.cmdb.agent.nameRequired"
	keyNameInvalid    = "business.cmdb.agent.nameInvalid"
	keyNameTooLong    = "business.cmdb.agent.nameTooLong"
	keyNameExists     = "business.cmdb.agent.nameExists"
	keyHostRequired   = "business.cmdb.agent.hostRequired"
	keyHostNotFound   = "business.cmdb.agent.hostNotFound"
	keyHostRetired    = "business.cmdb.agent.hostRetired"
	keyHostBound      = "business.cmdb.agent.hostBound"
	keyStatusInvalid  = "business.cmdb.agent.statusInvalid"
	keyUnauthorized   = "business.cmdb.agent.unauthorized"
	keyDisabled       = "business.cmdb.agent.disabled"
	keyReportInvalid  = "business.cmdb.agent.reportInvalid"
	keyRequestFailed  = "request.failed"
	msgParamInvalid   = "common.param_invalid"
	msgPermissionDeny = "permission.denied"
)

// ListQuery filters current-tenant agents.
type ListQuery struct {
	Keyword string
	Status  string
}

// Request is the create/update payload for one Agent binding.
type Request struct {
	Name   string `json:"name"`
	HostID uint64 `json:"hostId"`
}

// StateRequest toggles Agent enable state.
type StateRequest struct {
	Status string `json:"status"`
}

// ComponentReport is one allowlisted installed software entry sent by an Agent.
type ComponentReport struct {
	Name    string `json:"name"`
	Version string `json:"version"`
}

// ReportPayload is the bounded one-way read-only Agent report body.
type ReportPayload struct {
	AgentVersion        string            `json:"agentVersion"`
	Hostname            string            `json:"hostname"`
	OS                  string            `json:"os"`
	OSVersion           string            `json:"osVersion"`
	CPUCores            int               `json:"cpuCores"`
	MemoryGB            float64           `json:"memoryGb"`
	DiskGB              float64           `json:"diskGb"`
	InstalledComponents []ComponentReport `json:"installedComponents"`
}

// Response is the Agent read model. Token is set only on create/rotate.
type Response struct {
	ID               uint64  `json:"id"`
	Name             string  `json:"name"`
	HostID           uint64  `json:"hostId"`
	HostName         string  `json:"hostName"`
	HostIP           string  `json:"hostIp"`
	HostStatus       string  `json:"hostStatus"`
	Status           string  `json:"status"`
	TokenHint        string  `json:"tokenHint"`
	Token            string  `json:"token,omitempty"`
	LastReportAt     *string `json:"lastReportAt,omitempty"`
	LastAgentVersion string  `json:"lastAgentVersion"`
	ReportCount      uint64  `json:"reportCount"`
	CreatedBy        string  `json:"createdBy"`
	UpdatedBy        string  `json:"updatedBy"`
	CreatedAt        string  `json:"createdAt"`
	UpdatedAt        string  `json:"updatedAt"`
}

// ReportResponse is the acknowledgement returned to a reporting Agent.
type ReportResponse struct {
	AgentID           uint64 `json:"agentId"`
	HostID            uint64 `json:"hostId"`
	ReportCount       uint64 `json:"reportCount"`
	ConnectivityState string `json:"connectivityState"`
	HostStatus        string `json:"hostStatus"`
}
