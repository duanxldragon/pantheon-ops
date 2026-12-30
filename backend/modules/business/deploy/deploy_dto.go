package deploy

import (
	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"time"
)

type PackageQuery struct {
	Page          int    `form:"page"`
	PageSize      int    `form:"pageSize"`
	Keyword       string `form:"keyword"`
	Status        string `form:"status"`
	ExecutionMode string `form:"executionMode"`
	TemplateCode  string `form:"templateCode"`
}

type CreatePackageRequest struct {
	Name             string         `json:"name" binding:"required"`
	Version          string         `json:"version" binding:"required"`
	Description      string         `json:"description"`
	InstallCommand   string         `json:"installCommand"`
	UninstallCommand string         `json:"uninstallCommand"`
	ExecutionMode    string         `json:"executionMode"`
	TemplateCode     string         `json:"templateCode"`
	TemplateConfig   map[string]any `json:"templateConfig"`
	SourceObjectKey  string         `json:"sourceObjectKey"`
	SourceFileName   string         `json:"sourceFileName"`
	SourceURL        string         `json:"sourceUrl"`
	Status           string         `json:"status"`
}

type UpdatePackageRequest struct {
	Name             *string         `json:"name"`
	Version          *string         `json:"version"`
	Description      *string         `json:"description"`
	InstallCommand   *string         `json:"installCommand"`
	UninstallCommand *string         `json:"uninstallCommand"`
	ExecutionMode    *string         `json:"executionMode"`
	TemplateCode     *string         `json:"templateCode"`
	TemplateConfig   *map[string]any `json:"templateConfig"`
	SourceObjectKey  *string         `json:"sourceObjectKey"`
	SourceFileName   *string         `json:"sourceFileName"`
	SourceURL        *string         `json:"sourceUrl"`
	Status           *string         `json:"status"`
}

type PackageResponse struct {
	ID                 uint64         `json:"id"`
	Name               string         `json:"name"`
	Version            string         `json:"version"`
	Description        string         `json:"description"`
	InstallCommand     string         `json:"installCommand"`
	UninstallCommand   string         `json:"uninstallCommand"`
	ExecutionMode      string         `json:"executionMode"`
	TemplateCode       string         `json:"templateCode"`
	TemplateConfig     map[string]any `json:"templateConfig"`
	SourceObjectKey    string         `json:"sourceObjectKey"`
	SourceFileName     string         `json:"sourceFileName"`
	SourceURL          string         `json:"sourceUrl"`
	Status             string         `json:"status"`
	LatestDeployedAt   *time.Time     `json:"latestDeployedAt,omitempty"`
	LatestTaskID       uint64         `json:"latestTaskId"`
	LatestTaskName     string         `json:"latestTaskName"`
	LatestTaskStatus   string         `json:"latestTaskStatus"`
	LatestHostCount    int            `json:"latestHostCount"`
	LatestSuccessCount int            `json:"latestSuccessCount"`
	CreatedAt          time.Time      `json:"createdAt"`
	UpdatedAt          time.Time      `json:"updatedAt"`
	CreatedBy          string         `json:"createdBy"`
	UpdatedBy          string         `json:"updatedBy"`
}

type PackageListResponse struct {
	Items    []PackageResponse `json:"items"`
	Total    int64             `json:"total"`
	Page     int               `json:"page"`
	PageSize int               `json:"pageSize"`
}

type TemplateQuery struct {
	Page          int    `form:"page"`
	PageSize      int    `form:"pageSize"`
	Keyword       string `form:"keyword"`
	Status        string `form:"status"`
	ExecutionMode string `form:"executionMode"`
	Category      string `form:"category"`
}

type TemplateStepPayload struct {
	StepCode              string         `json:"stepCode"`
	StepName              string         `json:"stepName"`
	StepType              string         `json:"stepType"`
	Action                string         `json:"action"`
	PackageID             uint64         `json:"packageId"`
	PackageName           string         `json:"packageName"`
	PackageVersion        string         `json:"packageVersion"`
	TemplateCode          string         `json:"templateCode"`
	TemplateParams        map[string]any `json:"templateParams"`
	StepConfig            map[string]any `json:"stepConfig"`
	ContinueOnHostFailure bool           `json:"continueOnHostFailure"`
	Dependencies          []string       `json:"dependencies,omitempty"`
	Condition             map[string]any `json:"condition,omitempty"`
	FailurePolicy         string         `json:"failurePolicy,omitempty"`
	Sort                  int            `json:"sort"`
}

type CreateTemplateRequest struct {
	Name            string                `json:"name" binding:"required"`
	Version         string                `json:"version" binding:"required"`
	Description     string                `json:"description"`
	Category        string                `json:"category"`
	ExecutionMode   string                `json:"executionMode"`
	DefaultAction   string                `json:"defaultAction"`
	PackageID       uint64                `json:"packageId"`
	TemplateCode    string                `json:"templateCode"`
	TemplateConfig  map[string]any        `json:"templateConfig"`
	ParameterSchema map[string]any        `json:"parameterSchema"`
	Status          string                `json:"status"`
	Steps           []TemplateStepPayload `json:"steps"`
}

type UpdateTemplateRequest struct {
	Name            *string                `json:"name"`
	Version         *string                `json:"version"`
	Description     *string                `json:"description"`
	Category        *string                `json:"category"`
	ExecutionMode   *string                `json:"executionMode"`
	DefaultAction   *string                `json:"defaultAction"`
	PackageID       *uint64                `json:"packageId"`
	TemplateCode    *string                `json:"templateCode"`
	TemplateConfig  *map[string]any        `json:"templateConfig"`
	ParameterSchema *map[string]any        `json:"parameterSchema"`
	Status          *string                `json:"status"`
	Steps           *[]TemplateStepPayload `json:"steps"`
}

type TemplateStepResponse struct {
	ID                    uint64         `json:"id"`
	TemplateID            uint64         `json:"templateId"`
	StepCode              string         `json:"stepCode"`
	StepName              string         `json:"stepName"`
	StepType              string         `json:"stepType"`
	Action                string         `json:"action"`
	PackageID             uint64         `json:"packageId"`
	PackageName           string         `json:"packageName"`
	PackageVersion        string         `json:"packageVersion"`
	TemplateCode          string         `json:"templateCode"`
	TemplateParams        map[string]any `json:"templateParams"`
	StepConfig            map[string]any `json:"stepConfig"`
	ContinueOnHostFailure bool           `json:"continueOnHostFailure"`
	Dependencies          []string       `json:"dependencies,omitempty"`
	Condition             map[string]any `json:"condition,omitempty"`
	FailurePolicy         string         `json:"failurePolicy,omitempty"`
	Sort                  int            `json:"sort"`
	CreatedAt             time.Time      `json:"createdAt"`
	UpdatedAt             time.Time      `json:"updatedAt"`
}

type TemplateResponse struct {
	ID              uint64                 `json:"id"`
	Name            string                 `json:"name"`
	Version         string                 `json:"version"`
	Description     string                 `json:"description"`
	Category        string                 `json:"category"`
	ExecutionMode   string                 `json:"executionMode"`
	DefaultAction   string                 `json:"defaultAction"`
	PackageID       uint64                 `json:"packageId"`
	PackageName     string                 `json:"packageName"`
	PackageVersion  string                 `json:"packageVersion"`
	TemplateCode    string                 `json:"templateCode"`
	TemplateConfig  map[string]any         `json:"templateConfig"`
	ParameterSchema map[string]any         `json:"parameterSchema"`
	Status          string                 `json:"status"`
	StepCount       int                    `json:"stepCount"`
	Steps           []TemplateStepResponse `json:"steps"`
	CreatedAt       time.Time              `json:"createdAt"`
	UpdatedAt       time.Time              `json:"updatedAt"`
	CreatedBy       string                 `json:"createdBy"`
	UpdatedBy       string                 `json:"updatedBy"`
}

type TemplateListResponse struct {
	Items    []TemplateResponse `json:"items"`
	Total    int64              `json:"total"`
	Page     int                `json:"page"`
	PageSize int                `json:"pageSize"`
}

type TaskQuery struct {
	CreatedFrom     string `form:"createdFrom"`
	CreatedTo       string `form:"createdTo"`
	BusinessScopeID uint64 `form:"businessScopeId"`
	// ServiceID and ServiceInstanceID narrow the list to tasks linked to that
	// service or instance. They only filter: host data-scope visibility is still
	// applied afterwards, so a filter can never widen what the caller may see.
	ServiceID         uint64 `form:"serviceId"`
	ServiceInstanceID uint64 `form:"serviceInstanceId"`
	// HostID matches tasks whose target list contains that CMDB host. It only
	// narrows the visible set; host data scope is still applied afterwards.
	HostID       uint64 `form:"hostId"`
	Page         int    `form:"page"`
	PageSize     int    `form:"pageSize"`
	Keyword      string `form:"keyword"`
	Status       string `form:"status"`
	ExecutorType string `form:"executorType"`
}

type CreateTaskRequest struct {
	TargetSelection   *bizcap.TargetSelection `json:"targetSelection"`
	ScopeVersion      string                  `json:"scopeVersion"`
	Name              string                  `json:"name" binding:"required"`
	TemplateID        uint64                  `json:"templateId"`
	PackageID         uint64                  `json:"packageId"`
	BusinessScopeID   uint64                  `json:"businessScopeId"`
	ServiceID         uint64                  `json:"serviceId"`
	ServiceInstanceID uint64                  `json:"serviceInstanceId"`
	// serviceName is resolved from the linked instance, never bound from input.
	serviceName    string            `json:"-"`
	Action         string            `json:"action"`
	TargetType     string            `json:"targetType"`
	TargetIDs      []uint64          `json:"targetIds"`
	ExecutorType   string            `json:"executorType"`
	TemplateParams map[string]any    `json:"templateParams"`
	SecretParams   map[string]string `json:"secretParams"`
	Remark         string            `json:"remark"`
}

type UpdateTaskRequest struct {
	TargetSelection   *bizcap.TargetSelection `json:"targetSelection"`
	ScopeVersion      string                  `json:"scopeVersion"`
	Name              *string                 `json:"name"`
	TemplateID        *uint64                 `json:"templateId"`
	PackageID         *uint64                 `json:"packageId"`
	BusinessScopeID   *uint64                 `json:"businessScopeId"`
	ServiceID         *uint64                 `json:"serviceId"`
	ServiceInstanceID *uint64                 `json:"serviceInstanceId"`
	Action            *string                 `json:"action"`
	TargetType        *string                 `json:"targetType"`
	TargetIDs         []uint64                `json:"targetIds"`
	ExecutorType      *string                 `json:"executorType"`
	TemplateParams    *map[string]any         `json:"templateParams"`
	SecretParams      *map[string]string      `json:"secretParams"`
	Remark            *string                 `json:"remark"`
}

// StartTaskRequest is the public Start API contract. It accepts only a
// credential reference and execution bounds. SSH secrets and the idempotency
// key are never bound from JSON: the idempotency key arrives via the
// X-Idempotency-Key header, and SSH material is resolved server-side from the
// credential reference. The json:"-" fields are internal-only and populated
// after credential resolution for the executor.
type StartTaskRequest struct {
	IntentVersion   string `json:"intentVersion"`
	RequirePreview  bool   `json:"-"`
	CredentialRefID uint64 `json:"credentialRefId"`
	TimeoutSeconds  int    `json:"timeoutSeconds"`
	HostFingerprint string `json:"hostFingerprint"`
	AutoPinHostKey  bool   `json:"autoPinHostKey"`

	IdempotencyKey string `json:"-"`
	SSHUser        string `json:"-"`
	SSHPassword    string `json:"-"`
	SSHPrivateKey  string `json:"-"`
	AuthMode       string `json:"-"`
}

// CreateDeployCredentialRequest contains the secret material used to create a credential reference.
type CreateDeployCredentialRequest struct {
	Name            string `json:"name" binding:"required"`
	Username        string `json:"username" binding:"required"`
	AuthMode        string `json:"authMode" binding:"required"`
	Secret          string `json:"secret" binding:"required"`
	BusinessScopeID uint64 `json:"businessScopeId" binding:"required"`
}

// UpdateDeployCredentialRequest contains optional credential metadata or secret rotation fields.
type UpdateDeployCredentialRequest struct {
	Name            *string `json:"name"`
	Username        *string `json:"username"`
	AuthMode        *string `json:"authMode"`
	Secret          *string `json:"secret"`
	Status          *string `json:"status"`
	BusinessScopeID *uint64 `json:"businessScopeId"`
}

// DeployCredentialResponse exposes redacted credential reference metadata.
//
//nolint:revive // API name is retained for compatibility with the deploy module contract.
type DeployCredentialResponse struct {
	ID              uint64    `json:"id"`
	BusinessScopeID uint64    `json:"businessScopeId"`
	Name            string    `json:"name"`
	Username        string    `json:"username"`
	AuthMode        string    `json:"authMode"`
	Version         uint64    `json:"version"`
	Status          string    `json:"status"`
	CreatedAt       time.Time `json:"createdAt"`
	UpdatedAt       time.Time `json:"updatedAt"`
}

type MarkHostResultRequest struct {
	RemoteAttemptID  uint64 `json:"remoteAttemptId"`
	ExecutionVersion string `json:"executionVersion"`
	Status           string `json:"status" binding:"required"`
	Stdout           string `json:"stdout"`
	Stderr           string `json:"stderr"`
	ErrorMessage     string `json:"errorMessage"`
	ExecutorID       string `json:"executorId"`
	ReportKey        string `json:"reportKey"`
	HealthState      string `json:"healthState"`
	HealthMessage    string `json:"healthMessage"`
	HealthRevision   string `json:"healthRevision"`
}

// TaskStepResponse exposes persisted execution state, never commands or conditions.
type TaskStepResponse struct {
	ID           uint64     `json:"id"`
	TaskHostID   uint64     `json:"taskHostId"`
	StepKey      string     `json:"stepKey"`
	StepOrder    int        `json:"stepOrder"`
	Status       string     `json:"status"`
	AttemptNo    int        `json:"attemptNo"`
	StateVersion uint64     `json:"stateVersion"`
	StartedAt    *time.Time `json:"startedAt"`
	FinishedAt   *time.Time `json:"finishedAt"`
}

// TaskStepHistoryResponse is the last recorded safe checkpoint in a step attempt.
type TaskStepHistoryResponse struct {
	TaskStepResponse
	CapturedAt time.Time `json:"capturedAt"`
}

// TaskLogAttemptResponse is the identity of one execution attempt on a task host.
type TaskLogAttemptResponse struct {
	TaskHostID uint64 `json:"taskHostId"`
	AttemptNo  int    `json:"attemptNo"`
}

type TaskResponse struct {
	StepHistory        []TaskStepHistoryResponse `json:"stepHistory"`
	StepHistoryLimited bool                      `json:"stepHistoryLimited"`
	LogAttempts        []TaskLogAttemptResponse  `json:"logAttempts"`
	StateVersion       string                    `json:"stateVersion"`
	TargetSelection    *bizcap.TargetSelection   `json:"targetSelection,omitempty"`
	ScopeVersion       string                    `json:"scopeVersion,omitempty"`
	Steps              []TaskStepResponse        `json:"steps"`

	ID                   uint64               `json:"id"`
	Name                 string               `json:"name"`
	TemplateID           uint64               `json:"templateId"`
	TemplateName         string               `json:"templateName"`
	TemplateVersion      string               `json:"templateVersion"`
	PackageID            uint64               `json:"packageId"`
	PackageName          string               `json:"packageName"`
	PackageVersion       string               `json:"packageVersion"`
	BusinessScopeID      uint64               `json:"businessScopeId"`
	BusinessScopeName    string               `json:"businessScopeName"`
	ServiceID            uint64               `json:"serviceId"`
	ServiceInstanceID    uint64               `json:"serviceInstanceId"`
	ServiceName          string               `json:"serviceName"`
	ServiceInstanceName  string               `json:"serviceInstanceName"`
	Action               string               `json:"action"`
	TargetType           string               `json:"targetType"`
	TargetIDs            []uint64             `json:"targetIds"`
	ExecutorType         string               `json:"executorType"`
	ExecutionMode        string               `json:"executionMode"`
	CredentialRefID      uint64               `json:"credentialRefId"`
	CredentialRefVersion uint64               `json:"credentialRefVersion"`
	TemplateParams       map[string]any       `json:"templateParams"`
	SecretPresence       []SecretPresenceItem `json:"secretPresence"`
	Status               string               `json:"status"`
	Remark               string               `json:"remark"`
	ExternalTaskID       string               `json:"externalTaskId"`
	RollbackEnabled      bool                 `json:"rollbackEnabled"`
	RollbackTaskID       *uint64              `json:"rollbackTaskId,omitempty"`
	SourceTaskID         *uint64              `json:"sourceTaskId,omitempty"`
	RollbackStrategy     string               `json:"rollbackStrategy,omitempty"`
	CanRollback          bool                 `json:"canRollback"`
	StartRequestReused   bool                 `json:"startRequestReused"`
	StartedAt            *time.Time           `json:"startedAt"`
	FinishedAt           *time.Time           `json:"finishedAt"`
	HostCount            int                  `json:"hostCount"`
	SuccessCount         int                  `json:"successCount"`
	FailedCount          int                  `json:"failedCount"`
	RunningCount         int                  `json:"runningCount"`
	SkippedCount         int                  `json:"skippedCount"`
	DurationSeconds      int64                `json:"durationSeconds"`
	CreatedAt            time.Time            `json:"createdAt"`
	UpdatedAt            time.Time            `json:"updatedAt"`
	CreatedBy            string               `json:"createdBy"`
	UpdatedBy            string               `json:"updatedBy"`
	Hosts                []TaskHostResponse   `json:"hosts"`
}

type TaskHostResponse struct {
	RemoteAttemptID  uint64           `json:"remoteAttemptId,omitempty"`
	ExecutionVersion string           `json:"executionVersion,omitempty"`
	ID               uint64           `json:"id"`
	TaskID           uint64           `json:"taskId"`
	HostID           uint64           `json:"hostId"`
	Hostname         string           `json:"hostname"`
	HostIP           string           `json:"hostIp"`
	SSHPort          int              `json:"sshPort"`
	OS               string           `json:"os"`
	BusinessScopeID  uint64           `json:"businessScopeId"`
	Status           string           `json:"status"`
	Stdout           string           `json:"stdout"`
	Stderr           string           `json:"stderr"`
	ErrorMessage     string           `json:"errorMessage"`
	ExecutorID       string           `json:"executorId"`
	ReportKey        string           `json:"reportKey"`
	TraceSteps       []map[string]any `json:"traceSteps"`
	StartedAt        *time.Time       `json:"startedAt"`
	FinishedAt       *time.Time       `json:"finishedAt"`
	ReportedAt       *time.Time       `json:"reportedAt"`
	ResolvedAt       *time.Time       `json:"resolvedAt"`
	DurationSeconds  int64            `json:"durationSeconds"`
	UpdatedAt        time.Time        `json:"updatedAt"`
	UpdatedBy        string           `json:"updatedBy"`
}

type TaskListResponse struct {
	Items    []TaskResponse `json:"items"`
	Total    int64          `json:"total"`
	Page     int            `json:"page"`
	PageSize int            `json:"pageSize"`
}

// RollbackTaskRequest selects the deployment step a task rolls back to.
type RollbackTaskRequest struct {
	SourceTaskID uint64 `json:"sourceTaskId" binding:"required"`
	AutoStart    bool   `json:"autoStart"`
}

// RollbackTaskResponse reports the state of a rollback request.
type RollbackTaskResponse struct {
	RollbackTask *TaskResponse `json:"rollbackTask"`
	SourceTask   *TaskResponse `json:"sourceTask"`
	Message      string        `json:"message"`
}
