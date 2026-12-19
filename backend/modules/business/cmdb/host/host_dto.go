package host

type LabelEntry struct {
	Key string `json:"key"`
	Val string `json:"val"`
}

type ComponentEntry struct {
	Name           string `json:"name"`
	Version        string `json:"version"`
	DeployedAt     string `json:"deployedAt,omitempty"`
	DeployTaskID   uint64 `json:"deployTaskId,omitempty"`
	DeployTaskName string `json:"deployTaskName,omitempty"`
	ExecutorType   string `json:"executorType,omitempty"`
}

type MatchedGroupEntry struct {
	ID       uint64 `json:"id"`
	ParentID uint64 `json:"parentId"`
	Name     string `json:"name"`
	FullPath string `json:"fullPath"`
}

type HostListQuery struct {
	Page              int    `form:"page" json:"page"`
	PageSize          int    `form:"pageSize" json:"pageSize"`
	Keyword           string `form:"keyword" json:"keyword"`
	Status            string `form:"status" json:"status"`
	LifecycleState    string `form:"lifecycleState" json:"lifecycleState"`
	ConnectivityState string `form:"connectivityState" json:"connectivityState"`
	SourceType        string `form:"sourceType" json:"sourceType"`
	OS                string `form:"os" json:"os"`
	BusinessScopeID   uint64 `form:"businessScopeId" json:"businessScopeId"`
	DeptID            uint64 `form:"deptId" json:"deptId"`
	GroupID           uint64 `form:"groupId" json:"groupId"`
	LabelKey          string `form:"labelKey" json:"labelKey"`
	LabelValue        string `form:"labelValue" json:"labelValue"`
	SortBy            string `form:"sortBy" json:"sortBy"`
	SortOrder         string `form:"sortOrder" json:"sortOrder"`
}

type CreateHostRequest struct {
	Hostname               string       `json:"hostname" binding:"required"`
	IP                     string       `json:"ip" binding:"required"`
	SSHPort                int          `json:"sshPort"`
	DefaultCredentialRefID uint64       `json:"defaultCredentialRefId"`
	OS                     string       `json:"os" binding:"required"`
	OSVersion              string       `json:"osVersion"`
	CPUCores               int          `json:"cpuCores"`
	MemoryGB               float64      `json:"memoryGb"`
	DiskGB                 float64      `json:"diskGb"`
	Labels                 []LabelEntry `json:"labels"`
	BusinessScopeID        uint64       `json:"businessScopeId"`
	DeptID                 uint64       `json:"deptId"`
	Owner                  string       `json:"owner"`
	Remark                 string       `json:"remark"`
}

type UpdateHostRequest struct {
	ExpectedStateVersion   uint64        `json:"expectedStateVersion"`
	Hostname               *string       `json:"hostname"`
	IP                     *string       `json:"ip"`
	SSHPort                *int          `json:"sshPort"`
	DefaultCredentialRefID *uint64       `json:"defaultCredentialRefId"`
	OS                     *string       `json:"os"`
	OSVersion              *string       `json:"osVersion"`
	CPUCores               *int          `json:"cpuCores"`
	MemoryGB               *float64      `json:"memoryGb"`
	DiskGB                 *float64      `json:"diskGb"`
	Labels                 *[]LabelEntry `json:"labels"`
	BusinessScopeID        *uint64       `json:"businessScopeId"`
	DeptID                 *uint64       `json:"deptId"`
	Owner                  *string       `json:"owner"`
	Remark                 *string       `json:"remark"`
}

type CollectRequest struct {
	CredentialID          uint64 `json:"credentialId"`
	SSHUser               string `json:"sshUser"`
	SSHPassword           string `json:"sshPassword"`
	SSHPrivateKey         string `json:"sshPrivateKey"`
	HostFingerprint       string `json:"hostFingerprint"`
	AutoPinHostKey        bool   `json:"autoPinHostKey"`
	TrustNewHostKey       bool   `json:"trustNewHostKey"`
	SaveDefaultCredential bool   `json:"saveDefaultCredential"`
	AuthMode              string `json:"authMode"`
}

type UpdateStatusRequest struct {
	Status string `json:"status" binding:"required"`
}

// HostStateTransitionRequest describes an optimistic-concurrency host transition.
//
//nolint:revive // retained as part of the public CMDB request contract.
type HostStateTransitionRequest struct {
	Action               string  `json:"action" binding:"required"`
	ExpectedStateVersion uint64  `json:"expectedStateVersion"`
	ConnectivityState    string  `json:"connectivityState"`
	ObservedAt           *string `json:"observedAt"`
}

type HostResponse struct {
	ID                     uint64              `json:"id"`
	Hostname               string              `json:"hostname"`
	IP                     string              `json:"ip"`
	SSHPort                int                 `json:"sshPort"`
	SSHHostFingerprint     string              `json:"sshHostFingerprint"`
	DefaultCredentialRefID uint64              `json:"defaultCredentialRefId"`
	OS                     string              `json:"os"`
	OSVersion              string              `json:"osVersion"`
	CPUCores               int                 `json:"cpuCores"`
	MemoryGB               float64             `json:"memoryGb"`
	DiskGB                 float64             `json:"diskGb"`
	LabelValues            []LabelEntry        `json:"labelValues"`
	InstalledComponents    []ComponentEntry    `json:"installedComponents"`
	MatchedGroups          []MatchedGroupEntry `json:"matchedGroups"`
	MatchedGroupCount      int                 `json:"matchedGroupCount"`
	Status                 string              `json:"status"`
	LifecycleState         string              `json:"lifecycleState"`
	ConnectivityState      string              `json:"connectivityState"`
	ConnectivityObservedAt string              `json:"connectivityObservedAt"`
	SourceType             string              `json:"sourceType"`
	StateVersion           uint64              `json:"stateVersion"`
	BusinessScopeID        uint64              `json:"businessScopeId"`
	BusinessScopeCode      string              `json:"businessScopeCode"`
	BusinessScopeName      string              `json:"businessScopeName"`
	DeptID                 uint64              `json:"deptId"`
	Owner                  string              `json:"owner"`
	Remark                 string              `json:"remark"`
	CreatedAt              string              `json:"createdAt"`
	UpdatedAt              string              `json:"updatedAt"`
	CreatedBy              string              `json:"createdBy"`
	UpdatedBy              string              `json:"updatedBy"`
}

type HostListResponse struct {
	Items    []HostResponse `json:"items"`
	Total    int64          `json:"total"`
	Page     int            `json:"page"`
	PageSize int            `json:"pageSize"`
}

// CollectionRunResponse is the redacted outcome of one host collection run.
type CollectionRunResponse struct {
	ID                uint64 `json:"id"`
	HostID            uint64 `json:"hostId"`
	Status            string `json:"status"`
	ErrorKey          string `json:"errorKey"`
	DurationMs        int64  `json:"durationMs"`
	Actor             string `json:"actor"`
	TrustedNewHostKey bool   `json:"trustedNewHostKey"`
	CollectedAt       string `json:"collectedAt"`
}

// CollectionRunListResponse wraps recent collection runs for a host.
type CollectionRunListResponse struct {
	Items []CollectionRunResponse `json:"items"`
}

// BatchLabelRequest applies add/remove label operations to selected hosts.
type BatchLabelRequest struct {
	HostIDs    []uint64     `json:"hostIds" binding:"required"`
	AddLabels  []LabelEntry `json:"addLabels"`
	RemoveKeys []string     `json:"removeLabelKeys"`
}

// BatchLabelItem reports the per-host outcome of a batch label operation.
type BatchLabelItem struct {
	HostID       uint64 `json:"hostId"`
	Success      bool   `json:"success"`
	StateVersion uint64 `json:"stateVersion,omitempty"`
	ErrorKey     string `json:"errorKey,omitempty"`
}

// BatchLabelResponse summarizes per-host outcomes for a batch label update.
type BatchLabelResponse struct {
	SuccessCount int              `json:"successCount"`
	FailedCount  int              `json:"failedCount"`
	Items        []BatchLabelItem `json:"items"`
}

// ImportPreview describes the dry-run outcome of a host CSV upload. It is
// returned before any write happens so callers can inspect create/update
// counts and row-level validation errors and explicitly confirm the import.
type ImportPreview struct {
	Total   int              `json:"total"`
	Create  int              `json:"create"`
	Update  int              `json:"update"`
	Failed  int              `json:"failed"`
	Errors  []ImportRowError `json:"errors"`
	Applied bool             `json:"applied"`
}

// ImportRowError mirrors impexp.ImportError with stable JSON fields for the
// preview contract without changing the shared import result schema.
type ImportRowError struct {
	Row     int    `json:"row"`
	Field   string `json:"field"`
	Message string `json:"message"`
}
