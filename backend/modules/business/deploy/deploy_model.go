package deploy

import (
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb"
	"time"

	"gorm.io/datatypes"
	"gorm.io/gorm"
)

// Status, execution-mode, template-code and task-action values persisted in the
// deploy package, template and task tables.
const (
	PackageStatusEnabled          = "enabled"
	PackageStatusDisabled         = "disabled"
	ExecutionModeFixed            = "fixed"
	ExecutionModeOrchestrated     = "orchestrated"
	TemplateCodeNginxSystemd      = "nginx_systemd"
	TemplateCodeMySQLSystemd      = "mysql_systemd"
	TemplateCodeRedisSystemd      = "redis_systemd"
	TemplateCodeMinIOSystemd      = "minio_systemd"
	TemplateCodeHarborOffline     = "harbor_offline"
	TemplateCodeJDKSystemd        = "jdk_systemd"
	TemplateCodePrometheusSystemd = "prometheus_systemd"
	// defaultNginxServiceName is both the nginx component type key and the
	// systemd unit the nginx/harbor templates fall back to when a task omits
	// serviceName.
	defaultNginxServiceName = "nginx"
	TemplateStepTypePackage = "package"
	TemplateStepTypeScript  = "script"

	TemplateStatusEnabled  = "enabled"
	TemplateStatusDisabled = "disabled"

	TaskActionInstall   = "install"
	TaskActionUninstall = "uninstall"
	TaskActionUpgrade   = "upgrade"
	TaskActionReinstall = "reinstall"
	TaskActionStart     = "start"
	TaskActionHealth    = "health"
	TaskActionStop      = "stop"
	TaskActionRollback  = "rollback"
	TaskActionRetire    = "retire"

	TaskActionPause  = "pause"
	TaskActionResume = "resume"
	TaskActionRetry  = "retry"
	TaskActionCancel = "cancel"

	RollbackStrategyAuto   = "auto"
	RollbackStrategyManual = "manual"

	TaskStatusDraft           = "draft"
	TaskStatusPending         = "pending"
	TaskStatusRunning         = "running"
	TaskStatusSuccess         = "success"
	TaskStatusFailed          = "failed"
	TaskStatusCanceled        = "canceled"
	TaskStatusPauseRequested  = "pause_requested"
	TaskStatusPaused          = "paused"
	TaskStatusCancelRequested = "cancel_requested"

	TaskHostStatusPending = "pending"
	TaskHostStatusRunning = "running"
	TaskHostStatusSuccess = "success"
	TaskHostStatusFailed  = "failed"
	TaskHostStatusSkipped = "skipped"

	TargetTypeHost  = "host"
	TargetTypeGroup = "group"

	ExecutorTypeManual    = "manual"
	ExecutorTypeSimulated = "simulated"
	ExecutorTypeAgent     = "agent"
	ExecutorTypeSSH       = "ssh"
)

type DeployPackage struct {
	ID               uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID         uint64         `gorm:"column:tenant_id;not null;default:0;index:uk_deploy_package_name_version_deleted,priority:1" json:"-"`
	Name             string         `gorm:"size:128;not null;index:uk_deploy_package_name_version_deleted,unique,priority:2" json:"name"`
	Version          string         `gorm:"size:64;not null;index:uk_deploy_package_name_version_deleted,unique,priority:3" json:"version"`
	Description      string         `gorm:"size:512" json:"description"`
	InstallCommand   string         `gorm:"type:text" json:"installCommand"`
	UninstallCommand string         `gorm:"type:text" json:"uninstallCommand"`
	ExecutionMode    string         `gorm:"size:32;default:fixed;index" json:"executionMode"`
	TemplateCode     string         `gorm:"size:64;index" json:"templateCode"`
	TemplateConfig   datatypes.JSON `gorm:"type:json" json:"templateConfig"`
	SourceObjectKey  string         `gorm:"size:255" json:"sourceObjectKey"`
	SourceFileName   string         `gorm:"size:255" json:"sourceFileName"`
	SourceURL        string         `gorm:"size:512" json:"sourceUrl"`
	Status           string         `gorm:"size:32;default:enabled;index" json:"status"`
	CreatedAt        time.Time      `json:"createdAt"`
	UpdatedAt        time.Time      `json:"updatedAt"`
	CreatedBy        string         `gorm:"size:64" json:"createdBy"`
	UpdatedBy        string         `gorm:"size:64" json:"updatedBy"`
	DeletedAt        gorm.DeletedAt `gorm:"index:uk_deploy_package_name_version_deleted,unique,priority:4" json:"-"`
}

func (DeployPackage) TableName() string { return "biz_deploy_package" }

type DeployTask struct {
	ID                      uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID                uint64         `gorm:"column:tenant_id;not null;default:0" json:"-"`
	Name                    string         `gorm:"size:128;not null" json:"name"`
	TemplateID              uint64         `gorm:"index" json:"templateId"`
	TemplateName            string         `gorm:"size:128" json:"templateName"`
	TemplateVersion         string         `gorm:"size:64" json:"templateVersion"`
	PackageID               uint64         `gorm:"not null;index" json:"packageId"`
	PackageName             string         `gorm:"size:128" json:"packageName"`
	PackageVersion          string         `gorm:"size:64" json:"packageVersion"`
	BusinessScopeID         uint64         `gorm:"column:business_scope_id;index" json:"businessScopeId"`
	BusinessScopeName       string         `gorm:"column:business_scope_name;size:128" json:"businessScopeName"`
	ServiceID               uint64         `gorm:"column:service_id;index" json:"serviceId"`
	ServiceInstanceID       uint64         `gorm:"column:service_instance_id;index" json:"serviceInstanceId"`
	ServiceName             string         `gorm:"column:service_name;size:255" json:"serviceName"`
	ServiceInstanceName     string         `gorm:"column:service_instance_name;size:255" json:"serviceInstanceName"`
	Action                  string         `gorm:"size:32;default:install;index" json:"action"`
	TargetType              string         `gorm:"size:32;not null;index" json:"targetType"`
	TargetIDs               datatypes.JSON `gorm:"type:json" json:"targetIds"`
	ExecutorType            string         `gorm:"size:32;default:manual;index" json:"executorType"`
	ExecutionMode           string         `gorm:"size:32;default:fixed;index" json:"executionMode"`
	TemplateParams          datatypes.JSON `gorm:"type:json" json:"templateParams"`
	ExecutionSnapshot       datatypes.JSON `gorm:"type:json" json:"executionSnapshot"`
	TargetSnapshot          datatypes.JSON `gorm:"type:json" json:"targetSnapshot"`
	StartRequestKey         string         `gorm:"size:128" json:"startRequestKey"`
	CredentialRefID         uint64         `gorm:"column:credential_ref_id;index" json:"credentialRefId"`
	CredentialRefVersion    uint64         `gorm:"column:credential_ref_version" json:"credentialRefVersion"`
	SSHHostFingerprint      string         `gorm:"column:ssh_host_fingerprint;size:255" json:"-"`
	ExecutionTimeoutSeconds int            `gorm:"column:execution_timeout_seconds;default:1800" json:"executionTimeoutSeconds"`
	Status                  string         `gorm:"size:32;default:draft;index" json:"status"`
	Remark                  string         `gorm:"size:512" json:"remark"`
	ExternalTaskID          string         `gorm:"size:128" json:"externalTaskId"`
	RollbackEnabled         bool           `gorm:"default:false" json:"rollbackEnabled"`
	RollbackTaskID          *uint64        `gorm:"column:rollback_task_id;index" json:"rollbackTaskId,omitempty"`
	SourceTaskID            *uint64        `gorm:"column:source_task_id;index" json:"sourceTaskId,omitempty"`
	RollbackStrategy        string         `gorm:"size:32" json:"rollbackStrategy,omitempty"`
	RollbackSnapshot        datatypes.JSON `gorm:"type:json" json:"rollbackSnapshot,omitempty"`
	StartedAt               *time.Time     `json:"startedAt"`
	FinishedAt              *time.Time     `json:"finishedAt"`
	CreatedAt               time.Time      `json:"createdAt"`
	UpdatedAt               time.Time      `json:"updatedAt"`
	CreatedBy               string         `gorm:"size:64" json:"createdBy"`
	UpdatedBy               string         `gorm:"size:64" json:"updatedBy"`
	DeletedAt               gorm.DeletedAt `gorm:"index" json:"-"`
}

func (DeployTask) TableName() string { return "biz_deploy_task" }

type DeployTemplate struct {
	ID              uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64         `gorm:"column:tenant_id;not null;default:0;index:uk_deploy_template_name_version_deleted,priority:1" json:"-"`
	Name            string         `gorm:"size:128;not null;index:uk_deploy_template_name_version_deleted,unique,priority:2" json:"name"`
	Version         string         `gorm:"size:64;not null;index:uk_deploy_template_name_version_deleted,unique,priority:3" json:"version"`
	Description     string         `gorm:"size:512" json:"description"`
	Category        string         `gorm:"size:64;index" json:"category"`
	ExecutionMode   string         `gorm:"size:32;default:fixed;index" json:"executionMode"`
	DefaultAction   string         `gorm:"size:32;default:install;index" json:"defaultAction"`
	PackageID       uint64         `gorm:"index" json:"packageId"`
	PackageName     string         `gorm:"size:128" json:"packageName"`
	PackageVersion  string         `gorm:"size:64" json:"packageVersion"`
	TemplateCode    string         `gorm:"size:64;index" json:"templateCode"`
	TemplateConfig  datatypes.JSON `gorm:"type:json" json:"templateConfig"`
	ParameterSchema datatypes.JSON `gorm:"type:json" json:"parameterSchema"`
	Status          string         `gorm:"size:32;default:enabled;index" json:"status"`
	CreatedAt       time.Time      `json:"createdAt"`
	UpdatedAt       time.Time      `json:"updatedAt"`
	CreatedBy       string         `gorm:"size:64" json:"createdBy"`
	UpdatedBy       string         `gorm:"size:64" json:"updatedBy"`
	DeletedAt       gorm.DeletedAt `gorm:"index:uk_deploy_template_name_version_deleted,unique,priority:4" json:"-"`
}

func (DeployTemplate) TableName() string { return "biz_deploy_template" }

type DeployTemplateStep struct {
	ID                    uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID              uint64         `gorm:"column:tenant_id;not null;default:0" json:"-"`
	TemplateID            uint64         `gorm:"not null;index" json:"templateId"`
	StepCode              string         `gorm:"size:64;not null" json:"stepCode"`
	StepName              string         `gorm:"size:128;not null" json:"stepName"`
	StepType              string         `gorm:"size:32;not null;index" json:"stepType"`
	Action                string         `gorm:"size:32;default:install;index" json:"action"`
	PackageID             uint64         `gorm:"index" json:"packageId"`
	PackageName           string         `gorm:"size:128" json:"packageName"`
	PackageVersion        string         `gorm:"size:64" json:"packageVersion"`
	TemplateCode          string         `gorm:"size:64;index" json:"templateCode"`
	TemplateParams        datatypes.JSON `gorm:"type:json" json:"templateParams"`
	StepConfig            datatypes.JSON `gorm:"type:json" json:"stepConfig"`
	ContinueOnHostFailure bool           `gorm:"column:continue_on_host_failure;default:0" json:"continueOnHostFailure"`
	Sort                  int            `gorm:"default:1;index" json:"sort"`
	CreatedAt             time.Time      `json:"createdAt"`
	UpdatedAt             time.Time      `json:"updatedAt"`
}

func (DeployTemplateStep) TableName() string { return "biz_deploy_template_step" }

type DeployTaskHost struct {
	ID              uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64         `gorm:"column:tenant_id;not null;default:0" json:"-"`
	TaskID          uint64         `gorm:"not null;index;uniqueIndex:uk_deploy_task_host" json:"taskId"`
	HostID          uint64         `gorm:"not null;index;uniqueIndex:uk_deploy_task_host" json:"hostId"`
	Hostname        string         `gorm:"size:128" json:"hostname"`
	HostIP          string         `gorm:"size:45" json:"hostIp"`
	SSHPort         int            `gorm:"default:22" json:"sshPort"`
	OS              string         `gorm:"size:32" json:"os"`
	BusinessScopeID uint64         `gorm:"column:business_scope_id;index" json:"businessScopeId"`
	Status          string         `gorm:"size:32;default:pending;index" json:"status"`
	Stdout          string         `gorm:"type:text" json:"stdout"`
	Stderr          string         `gorm:"type:text" json:"stderr"`
	ErrorMessage    string         `gorm:"size:512" json:"errorMessage"`
	ExecutorID      string         `gorm:"size:128" json:"executorId"`
	ReportKey       string         `gorm:"size:128" json:"reportKey"`
	TraceSteps      datatypes.JSON `gorm:"type:json" json:"traceSteps"`
	StartedAt       *time.Time     `json:"startedAt"`
	FinishedAt      *time.Time     `json:"finishedAt"`
	ReportedAt      *time.Time     `json:"reportedAt"`
	ResolvedAt      *time.Time     `json:"resolvedAt"`
	CreatedAt       time.Time      `json:"createdAt"`
	UpdatedAt       time.Time      `json:"updatedAt"`
	UpdatedBy       string         `gorm:"size:64" json:"updatedBy"`
}

func (DeployTaskHost) TableName() string { return "biz_deploy_task_host" }

// DeployHostLease records the active execution lease for a deployment host.
//
//nolint:revive // Public model names retain the deploy domain prefix for API clarity.
type DeployHostLease struct {
	ID              uint64    `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64    `gorm:"column:tenant_id;not null;default:0" json:"-"`
	HostID          uint64    `gorm:"not null;uniqueIndex:uk_deploy_host_lease_host" json:"hostId"`
	TaskID          uint64    `gorm:"not null;index" json:"taskId"`
	Owner           string    `gorm:"size:128;not null" json:"owner"`
	RemoteAttemptID uint64    `gorm:"not null;default:0" json:"-"`
	ExpiresAt       time.Time `gorm:"index" json:"expiresAt"`
	CreatedAt       time.Time `json:"createdAt"`
	UpdatedAt       time.Time `json:"updatedAt"`
}

// TableName returns the deployment host lease table name.
func (DeployHostLease) TableName() string { return "biz_deploy_host_lease" }

// DeployTaskAttempt records one durable worker execution claim per host.
//
//nolint:revive // Public model name retains the deploy domain prefix for compatibility.
type DeployTaskAttempt struct {
	ID             uint64     `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID       uint64     `gorm:"column:tenant_id;not null;default:0" json:"-"`
	TaskID         uint64     `gorm:"not null;index" json:"taskId"`
	TaskHostID     uint64     `gorm:"not null;index" json:"taskHostId"`
	AttemptNo      int        `gorm:"not null" json:"attemptNo"`
	Status         string     `gorm:"size:32;not null;index" json:"status"`
	WorkerID       string     `gorm:"size:128" json:"workerId"`
	LeaseExpiresAt *time.Time `gorm:"index" json:"leaseExpiresAt"`
	StartedAt      *time.Time `json:"startedAt"`
	FinishedAt     *time.Time `json:"finishedAt"`
	ErrorMessage   string     `gorm:"size:512" json:"errorMessage"`
	CreatedAt      time.Time  `json:"createdAt"`
	UpdatedAt      time.Time  `json:"updatedAt"`
}

// TableName returns the deployment task attempt table name.
func (DeployTaskAttempt) TableName() string { return "biz_deploy_task_attempt" }

// DeployCredentialRef holds an encrypted SSH secret. The plaintext is never
// serialized and a task stores only this immutable reference id/version.
//
//nolint:revive // Public model name retains the deploy domain prefix for compatibility.
type DeployCredentialRef struct {
	ID              uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64         `gorm:"column:tenant_id;not null;default:0;uniqueIndex:uk_deploy_credential_name_deleted,priority:1" json:"-"`
	BusinessScopeID uint64         `gorm:"column:business_scope_id;index" json:"businessScopeId"`
	Name            string         `gorm:"size:128;not null;uniqueIndex:uk_deploy_credential_name_deleted,priority:2" json:"name"`
	Username        string         `gorm:"size:128;not null" json:"username"`
	AuthMode        string         `gorm:"size:32;not null" json:"authMode"`
	SecretEncrypted string         `gorm:"type:text;not null" json:"-"`
	Version         uint64         `gorm:"not null;default:1" json:"version"`
	Status          string         `gorm:"size:32;not null;default:active" json:"status"`
	CreatedAt       time.Time      `json:"createdAt"`
	UpdatedAt       time.Time      `json:"updatedAt"`
	DeletedAt       gorm.DeletedAt `gorm:"index:uk_deploy_credential_name_deleted,priority:3" json:"-"`
}

// TableName returns the deployment credential reference table name.
func (DeployCredentialRef) TableName() string { return "biz_deploy_credential_ref" }

type cmdbHostSnapshot struct {
	StateVersion           uint64
	UpdatedAt              time.Time
	InstalledComponents    datatypes.JSON
	ID                     uint64         `gorm:"column:id"`
	Hostname               string         `gorm:"column:hostname"`
	IP                     string         `gorm:"column:ip"`
	SSHPort                int            `gorm:"column:ssh_port"`
	SSHHostFingerprint     string         `gorm:"column:ssh_host_fingerprint"`
	DefaultCredentialRefID uint64         `gorm:"column:default_credential_ref_id"`
	OS                     string         `gorm:"column:os"`
	Status                 string         `gorm:"column:status"`
	BusinessScopeID        uint64         `gorm:"column:business_scope_id"`
	BusinessScopeName      string         `gorm:"column:business_scope_name"`
	LabelValues            datatypes.JSON `gorm:"column:label_values"`
	DeptID                 uint64         `gorm:"column:dept_id"`
}

// deployPackageSnapshot is the immutable execution-definition view of a package
// captured at task creation. It never reads the live package row at run time.
type deployPackageSnapshot struct {
	ID               uint64         `json:"id"`
	Name             string         `json:"name"`
	Version          string         `json:"version"`
	InstallCommand   string         `json:"installCommand"`
	UninstallCommand string         `json:"uninstallCommand"`
	ExecutionMode    string         `json:"executionMode"`
	TemplateCode     string         `json:"templateCode"`
	TemplateConfig   map[string]any `json:"templateConfig"`
	SourceObjectKey  string         `json:"sourceObjectKey"`
	SourceFileName   string         `json:"sourceFileName"`
	SourceURL        string         `json:"sourceUrl"`
}

// deployStepSnapshot is a frozen template step with its fully resolved package.
type deployStepSnapshot struct {
	StepCode              string                `json:"stepCode"`
	StepName              string                `json:"stepName"`
	StepType              string                `json:"stepType"`
	Action                string                `json:"action"`
	ContinueOnHostFailure bool                  `json:"continueOnHostFailure,omitempty"`
	Dependencies          []string              `json:"dependencies,omitempty"`
	Condition             map[string]any        `json:"condition,omitempty"`
	FailurePolicy         string                `json:"failurePolicy,omitempty"`
	Package               deployPackageSnapshot `json:"package"`
	TemplateParams        map[string]any        `json:"templateParams"`
	StepConfig            map[string]any        `json:"stepConfig"`
}

// deployExecutionSnapshot is the immutable execution intent persisted on a task.
type deployExecutionSnapshot struct {
	Kind            string               `json:"kind,omitempty"`
	TemplateID      uint64               `json:"templateId"`
	TemplateName    string               `json:"templateName"`
	TemplateVersion string               `json:"templateVersion"`
	Steps           []deployStepSnapshot `json:"steps"`
}

// deployTargetHostSnapshot is a frozen host connection fact captured at Start.
type deployTargetHostSnapshot struct {
	HostID            uint64 `json:"hostId"`
	Hostname          string `json:"hostname"`
	IP                string `json:"ip"`
	SSHPort           int    `json:"sshPort"`
	OS                string `json:"os"`
	BusinessScopeID   uint64 `json:"businessScopeId"`
	BusinessScopeName string `json:"businessScopeName"`
	DeptID            uint64 `json:"deptId"`
	Status            string `json:"status"`
}

// deployTargetSnapshot is the immutable target intent frozen at Start.
type deployTargetSnapshot struct {
	ExecutionGeneration uint64                      `json:"executionGeneration,omitempty"`
	ServiceState        *deployServiceStateSnapshot `json:"serviceState,omitempty"`
	Selection           *cmdb.TargetSelection       `json:"selection,omitempty"`
	ScopeVersion        string                      `json:"scopeVersion,omitempty"`
	Sources             map[string]int              `json:"sources,omitempty"`
	TargetType          string                      `json:"targetType"`
	ResolvedAt          string                      `json:"resolvedAt"`
	Hosts               []deployTargetHostSnapshot  `json:"hosts"`
}

type deployServiceStateSnapshot struct {
	InstanceID       uint64 `json:"instanceId"`
	LifecycleVersion uint64 `json:"lifecycleVersion"`
	TransitionID     string `json:"transitionId"`
}

// --- FZ-03: Persisted step and event models for checkpoint recovery ---

// Lifecycle values for a persisted deploy task step and its failure policy.
const (
	StepStatusPending  = "pending"
	StepStatusRunning  = "running"
	StepStatusSuccess  = "success"
	StepStatusFailed   = "failed"
	StepStatusSkipped  = "skipped"
	StepStatusCanceled = "canceled"

	FailurePolicyFailFast      = "fail_fast"
	FailurePolicyContinueHosts = "continue_hosts"
	FailurePolicyContinueSteps = "continue_steps"
)

// DeployTaskStep stores one executable step within a task host. The worker
// persists progress here so recovery after restart can resume from the last
// successful step instead of re-executing the entire task.
//
//nolint:revive // Public model name retains the deploy domain prefix for compatibility.
type DeployTaskStep struct {
	ID             uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID       uint64         `gorm:"column:tenant_id;not null;default:0" json:"-"`
	TaskID         uint64         `gorm:"not null;uniqueIndex:uk_deploy_task_step_key" json:"taskId"`
	TaskHostID     uint64         `gorm:"not null;uniqueIndex:uk_deploy_task_step_key" json:"taskHostId"`
	StepKey        string         `gorm:"size:128;not null;uniqueIndex:uk_deploy_task_step_key" json:"stepKey"`
	StepOrder      int            `gorm:"not null;default:1" json:"stepOrder"`
	StepType       string         `gorm:"size:32;not null;default:script" json:"stepType"`
	Action         string         `gorm:"size:32;not null;default:install" json:"action"`
	DependencyJSON datatypes.JSON `gorm:"type:json" json:"dependencyJson"`
	ConditionJSON  datatypes.JSON `gorm:"type:json" json:"conditionJson"`
	FailurePolicy  string         `gorm:"size:32;not null;default:fail_fast" json:"failurePolicy"`
	Status         string         `gorm:"size:32;not null;default:pending;index:idx_deploy_task_step_status" json:"status"`
	Changed        bool           `gorm:"not null;default:false" json:"changed"`
	AttemptNo      int            `gorm:"not null;default:0" json:"attemptNo"`
	ErrorCode      string         `gorm:"size:255" json:"errorCode"`
	ErrorMessage   string         `gorm:"size:1024" json:"errorMessage"`
	StateVersion   uint64         `gorm:"not null;default:1" json:"stateVersion"`
	StartedAt      *time.Time     `json:"startedAt"`
	FinishedAt     *time.Time     `json:"finishedAt"`
	CreatedAt      time.Time      `json:"createdAt"`
	UpdatedAt      time.Time      `json:"updatedAt"`
}

// TableName returns the deploy task step table name.
func (DeployTaskStep) TableName() string { return "biz_deploy_task_step" }

// DeployTaskEvent stores an append-only log of state transitions for a task,
// host, or step. Events are never updated or deleted.
//
//nolint:revive // Public model name retains the deploy domain prefix for compatibility.
type DeployTaskEvent struct {
	ID         uint64    `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID   uint64    `gorm:"column:tenant_id;not null;default:0" json:"-"`
	TaskID     uint64    `gorm:"not null;uniqueIndex:uk_deploy_task_event_seq" json:"taskId"`
	TaskHostID uint64    `gorm:"not null;default:0" json:"taskHostId"`
	TaskStepID uint64    `gorm:"not null;default:0" json:"taskStepId"`
	Sequence   uint64    `gorm:"not null;uniqueIndex:uk_deploy_task_event_seq" json:"sequence"`
	EventType  string    `gorm:"size:64;not null;index:idx_deploy_task_event_type" json:"eventType"`
	FromStatus string    `gorm:"size:32" json:"fromStatus"`
	ToStatus   string    `gorm:"size:32" json:"toStatus"`
	Actor      string    `gorm:"size:128;not null;default:''" json:"actor"`
	RequestID  string    `gorm:"size:128" json:"requestId"`
	Reason     string    `gorm:"size:1024" json:"reason"`
	CreatedAt  time.Time `json:"createdAt"`
}

// TableName returns the deploy task event table name.
func (DeployTaskEvent) TableName() string { return "biz_deploy_task_event" }

// --- FZ-04: Append-only log chunks for streaming task output ---

// DeployTaskLogChunk stores an append-only segment of task output. Chunks are
// never updated or deleted. Maximum chunk size is 16 KiB.
//
//nolint:revive // Public model name retains the deploy domain prefix for compatibility.
type DeployTaskLogChunk struct {
	ID         uint64    `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID   uint64    `gorm:"column:tenant_id;not null;default:0" json:"-"`
	TaskID     uint64    `gorm:"not null;index:idx_deploy_task_log_chunk_task;uniqueIndex:uk_deploy_task_log_chunk_seq,priority:1" json:"taskId"`
	TaskHostID uint64    `gorm:"not null;default:0;index:idx_deploy_task_log_chunk_host" json:"taskHostId"`
	TaskStepID uint64    `gorm:"not null;default:0" json:"taskStepId"`
	AttemptNo  int       `gorm:"not null;default:0" json:"attemptNo"`
	Sequence   uint64    `gorm:"not null;uniqueIndex:uk_deploy_task_log_chunk_seq,priority:2" json:"sequence"`
	Stream     string    `gorm:"size:16;not null;default:stdout" json:"stream"`
	Content    string    `gorm:"type:text;not null" json:"content"`
	CreatedAt  time.Time `json:"createdAt"`
}

// TableName returns the deploy task log chunk table name.
func (DeployTaskLogChunk) TableName() string { return "biz_deploy_task_log_chunk" }
