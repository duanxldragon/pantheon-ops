package sync

import (
	"strings"
	"time"

	"gorm.io/datatypes"
	"gorm.io/gorm"
)

// 5-state unified resource lifecycle model.
const (
	LifecycleDiscovered  = "Discovered"
	LifecycleManaged     = "Managed"
	LifecycleDrifted     = "Drifted"
	LifecycleUnreachable = "Unreachable"
	LifecycleDeleted     = "Deleted"
)

// Three-tier data ownership policies.
const (
	// OwnershipPlatformAuthoritative covers business scope, owner, tags, and
	// approvals — NEVER overwritten by external discovery/sync.
	OwnershipPlatformAuthoritative = "platform_authoritative"
	// OwnershipExternalAuthoritative covers live K8s/infra runtime state,
	// ResourceVersion, capacity, and topology — read-only from platform side.
	OwnershipExternalAuthoritative = "external_authoritative"
	// OwnershipControlledCollab covers managed grants/configs reconciled
	// bidirectionally with explicit drift detection.
	OwnershipControlledCollab = "controlled_collab"
)

// Sync source types across K8s (Stage 3) and non-K8s infra (Stage 5).
const (
	SourceTypeK8sCluster = "k8s_cluster"
	SourceTypeVMHost     = "vm_host"
	SourceTypeMySQL      = "mysql"
	SourceTypeRedis      = "redis"
)

// Sync task trigger and execution statuses.
const (
	TriggerManual    = "manual"
	TriggerScheduled = "scheduled"
	TriggerWatch     = "watch"
	TriggerReconcile = "reconcile"

	TaskStatusPending   = "Pending"
	TaskStatusRunning   = "Running"
	TaskStatusSucceeded = "Succeeded"
	TaskStatusFailed    = "Failed"
	TaskStatusSkipped   = "Skipped"
)

// Drift severities and workflow statuses.
const (
	DriftSeverityInfo     = "info"
	DriftSeverityWarning  = "warning"
	DriftSeverityHigh     = "high"
	DriftSeverityCritical = "critical"

	DriftStatusOpen         = "open"
	DriftStatusAcknowledged = "acknowledged"
	DriftStatusResolved     = "resolved"
)

// Low-frequency K8s skeleton resource kinds permitted in the Sync Center.
const (
	KindCluster     = "Cluster"
	KindNode        = "Node"
	KindNamespace   = "Namespace"
	KindDeployment  = "Deployment"
	KindStatefulSet = "StatefulSet"
	KindDaemonSet   = "DaemonSet"
	KindService     = "Service"
	KindIngress     = "Ingress"
	KindPV          = "PersistentVolume"
	KindPVC         = "PersistentVolumeClaim"

	// Non-K8s infrastructure resource kinds (Stage 5).
	KindVMHost        = "VMHost"
	KindMySQLInstance = "MySQLInstance"
	KindRedisInstance = "RedisInstance"
)

var allowedSkeletonKinds = map[string]struct{}{
	KindCluster:       {},
	KindNode:          {},
	KindNamespace:     {},
	KindDeployment:    {},
	KindStatefulSet:   {},
	KindDaemonSet:     {},
	KindService:       {},
	KindIngress:       {},
	KindPV:            {},
	KindPVC:           {},
	KindVMHost:        {},
	KindMySQLInstance: {},
	KindRedisInstance: {},
}

var blockedHighChurnKinds = map[string]struct{}{
	"pod":       {},
	"pods":      {},
	"event":     {},
	"events":    {},
	"endpoints": {},
}

// IsBlockedHighChurnKind returns true for high-churn Kubernetes objects
// (`Pod`, `Event`) that MUST NEVER be persisted into CMDB / sync state tables.
func IsBlockedHighChurnKind(kind string) bool {
	_, blocked := blockedHighChurnKinds[strings.ToLower(strings.TrimSpace(kind))]
	return blocked
}

// IsAllowedSkeletonKind returns true only for approved low-frequency skeleton
// or infrastructure resource kinds. High-churn `Pod` and `Event` always return false.
func IsAllowedSkeletonKind(kind string) bool {
	if IsBlockedHighChurnKind(kind) {
		return false
	}
	_, ok := allowedSkeletonKinds[strings.TrimSpace(kind)]
	return ok
}

// SyncSource defines a configured external synchronization source.
type SyncSource struct { //nolint:revive // domain-prefixed exported type matching Sync Center module convention
	ID              uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64         `gorm:"column:tenant_id;not null;default:0;index:idx_sync_source_tenant_type,priority:1;index:idx_sync_source_target_ref,priority:1" json:"tenantId"`
	Name            string         `gorm:"column:name;size:255;not null" json:"name"`
	SourceType      string         `gorm:"column:source_type;size:64;not null;index:idx_sync_source_tenant_type,priority:2" json:"sourceType"`
	TargetRefID     uint64         `gorm:"column:target_ref_id;not null;default:0;index:idx_sync_source_target_ref,priority:2" json:"targetRefId"`
	Endpoint        string         `gorm:"column:endpoint;size:512;not null;default:''" json:"endpoint"`
	ConfigJSON      datatypes.JSON `gorm:"column:config_json;type:json" json:"configJson"`
	Enabled         bool           `gorm:"column:enabled;not null;default:true" json:"enabled"`
	SyncIntervalSec int            `gorm:"column:sync_interval_sec;not null;default:300" json:"syncIntervalSec"`
	WatchEnabled    bool           `gorm:"column:watch_enabled;not null;default:false" json:"watchEnabled"`
	OwnershipPolicy string         `gorm:"column:ownership_policy;size:64;not null;default:external_authoritative" json:"ownershipPolicy"`
	Status          string         `gorm:"column:status;size:32;not null;default:idle" json:"status"`
	LastSyncAt      *time.Time     `gorm:"column:last_sync_at" json:"lastSyncAt"`
	LastError       string         `gorm:"column:last_error;type:text" json:"lastError"`
	CreatedBy       string         `gorm:"column:created_by;size:64;not null;default:''" json:"createdBy"`
	UpdatedBy       string         `gorm:"column:updated_by;size:64;not null;default:''" json:"updatedBy"`
	CreatedAt       time.Time      `json:"createdAt"`
	UpdatedAt       time.Time      `json:"updatedAt"`
	DeletedAt       gorm.DeletedAt `gorm:"index:idx_sync_source_deleted_at" json:"-"`
}

// TableName returns the backing table name for SyncSource.
func (SyncSource) TableName() string { return "biz_sync_source" }

// SyncTask records one synchronization execution run.
type SyncTask struct { //nolint:revive // domain-prefixed exported type matching Sync Center module convention
	ID                     uint64     `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID               uint64     `gorm:"column:tenant_id;not null;default:0;index:idx_sync_task_tenant_source,priority:1" json:"tenantId"`
	SourceID               uint64     `gorm:"column:source_id;not null;index:idx_sync_task_tenant_source,priority:2" json:"sourceId"`
	ClusterID              uint64     `gorm:"column:cluster_id;not null;default:0" json:"clusterId"`
	SourceType             string     `gorm:"column:source_type;size:64;not null" json:"sourceType"`
	TriggerType            string     `gorm:"column:trigger_type;size:32;not null;default:manual" json:"triggerType"`
	Status                 string     `gorm:"column:status;size:32;not null;default:Pending;index:idx_sync_task_status" json:"status"`
	FencingToken           uint64     `gorm:"column:fencing_token;not null;default:0" json:"fencingToken"`
	StartedAt              *time.Time `gorm:"column:started_at" json:"startedAt"`
	FinishedAt             *time.Time `gorm:"column:finished_at" json:"finishedAt"`
	DurationMs             int64      `gorm:"column:duration_ms;not null;default:0" json:"durationMs"`
	DiscoveredCount        int        `gorm:"column:discovered_count;not null;default:0" json:"discoveredCount"`
	UpdatedCount           int        `gorm:"column:updated_count;not null;default:0" json:"updatedCount"`
	DriftedCount           int        `gorm:"column:drifted_count;not null;default:0" json:"driftedCount"`
	DeletedCount           int        `gorm:"column:deleted_count;not null;default:0" json:"deletedCount"`
	RejectedHighChurnCount int        `gorm:"column:rejected_high_churn_count;not null;default:0" json:"rejectedHighChurnCount"`
	ErrorMessage           string     `gorm:"column:error_message;type:text" json:"errorMessage"`
	TriggeredBy            string     `gorm:"column:triggered_by;size:64;not null;default:''" json:"triggeredBy"`
	CreatedAt              time.Time  `gorm:"index:idx_sync_task_tenant_source,priority:3" json:"createdAt"`
	UpdatedAt              time.Time  `json:"updatedAt"`
}

// TableName returns the backing table name for SyncTask.
func (SyncTask) TableName() string { return "biz_sync_task" }

// SyncResourceState persists discovered low-frequency skeleton and
// infrastructure resource metadata with strict platform-vs-external ownership
// boundaries and a 5-state lifecycle.
type SyncResourceState struct { //nolint:revive // domain-prefixed exported type matching Sync Center module convention
	ID               uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID         uint64         `gorm:"column:tenant_id;not null;default:0;uniqueIndex:uk_sync_resource_identity,priority:1;index:idx_sync_resource_cluster_kind,priority:1;index:idx_sync_resource_lifecycle,priority:1;index:idx_sync_resource_bizscope,priority:1" json:"tenantId"`
	SourceID         uint64         `gorm:"column:source_id;not null;uniqueIndex:uk_sync_resource_identity,priority:2" json:"sourceId"`
	ClusterID        uint64         `gorm:"column:cluster_id;not null;default:0;index:idx_sync_resource_cluster_kind,priority:2" json:"clusterId"`
	ResourceKind     string         `gorm:"column:resource_kind;size:64;not null;uniqueIndex:uk_sync_resource_identity,priority:3;index:idx_sync_resource_cluster_kind,priority:3" json:"resourceKind"`
	Namespace        string         `gorm:"column:namespace;size:255;not null;default:'';uniqueIndex:uk_sync_resource_identity,priority:4" json:"namespace"`
	ResourceName     string         `gorm:"column:resource_name;size:255;not null;uniqueIndex:uk_sync_resource_identity,priority:5" json:"resourceName"`
	ExternalUID      string         `gorm:"column:external_uid;size:128;not null;default:''" json:"externalUid"`
	ResourceVersion  string         `gorm:"column:resource_version;size:128;not null;default:''" json:"resourceVersion"`
	LifecycleState   string         `gorm:"column:lifecycle_state;size:32;not null;default:Discovered;index:idx_sync_resource_lifecycle,priority:2" json:"lifecycleState"`
	OwnershipMode    string         `gorm:"column:ownership_mode;size:64;not null;default:external_authoritative" json:"ownershipMode"`
	BusinessScopeID  uint64         `gorm:"column:business_scope_id;not null;default:0;index:idx_sync_resource_bizscope,priority:2" json:"businessScopeId"`
	AppName          string         `gorm:"column:app_name;size:255;not null;default:''" json:"appName"`
	Owner            string         `gorm:"column:owner;size:128;not null;default:''" json:"owner"`
	LabelsJSON       datatypes.JSON `gorm:"column:labels_json;type:json" json:"labelsJson"`
	ExternalSpecJSON datatypes.JSON `gorm:"column:external_spec_json;type:json" json:"externalSpecJson"`
	DesiredSpecJSON  datatypes.JSON `gorm:"column:desired_spec_json;type:json" json:"desiredSpecJson"`
	Checksum         string         `gorm:"column:checksum;size:64;not null;default:''" json:"checksum"`
	FirstSeenAt      time.Time      `gorm:"column:first_seen_at;not null" json:"firstSeenAt"`
	LastSeenAt       time.Time      `gorm:"column:last_seen_at;not null" json:"lastSeenAt"`
	DeletedAtExt     *time.Time     `gorm:"column:deleted_at_ext" json:"deletedAtExt"`
	CreatedAt        time.Time      `json:"createdAt"`
	UpdatedAt        time.Time      `json:"updatedAt"`
}

// TableName returns the backing table name for SyncResourceState.
func (SyncResourceState) TableName() string { return "biz_sync_resource_state" }

// SyncDriftEvent records detected state/config/topology divergence.
type SyncDriftEvent struct { //nolint:revive // domain-prefixed exported type matching Sync Center module convention
	ID              uint64     `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64     `gorm:"column:tenant_id;not null;default:0;index:idx_sync_drift_tenant_status,priority:1" json:"tenantId"`
	SourceID        uint64     `gorm:"column:source_id;not null;index:idx_sync_drift_source" json:"sourceId"`
	ClusterID       uint64     `gorm:"column:cluster_id;not null;default:0" json:"clusterId"`
	ResourceStateID uint64     `gorm:"column:resource_state_id;not null;default:0;index:idx_sync_drift_resource" json:"resourceStateId"`
	ResourceKind    string     `gorm:"column:resource_kind;size:64;not null" json:"resourceKind"`
	Namespace       string     `gorm:"column:namespace;size:255;not null;default:''" json:"namespace"`
	ResourceName    string     `gorm:"column:resource_name;size:255;not null" json:"resourceName"`
	DriftType       string     `gorm:"column:drift_type;size:64;not null" json:"driftType"`
	Severity        string     `gorm:"column:severity;size:32;not null;default:warning;index:idx_sync_drift_tenant_status,priority:3" json:"severity"`
	FieldPath       string     `gorm:"column:field_path;size:255;not null;default:''" json:"fieldPath"`
	ExpectedValue   string     `gorm:"column:expected_value;type:text" json:"expectedValue"`
	ObservedValue   string     `gorm:"column:observed_value;type:text" json:"observedValue"`
	Status          string     `gorm:"column:status;size:32;not null;default:open;index:idx_sync_drift_tenant_status,priority:2" json:"status"`
	AcknowledgedBy  string     `gorm:"column:acknowledged_by;size:64;not null;default:''" json:"acknowledgedBy"`
	AcknowledgedAt  *time.Time `gorm:"column:acknowledged_at" json:"acknowledgedAt"`
	Remark          string     `gorm:"column:remark;type:text" json:"remark"`
	DetectedAt      time.Time  `gorm:"column:detected_at;not null" json:"detectedAt"`
	CreatedAt       time.Time  `json:"createdAt"`
	UpdatedAt       time.Time  `json:"updatedAt"`
}

// TableName returns the backing table name for SyncDriftEvent.
func (SyncDriftEvent) TableName() string { return "biz_sync_drift_event" }

// SyncLease implements durable distributed single-cluster lease locking with
// monotonic fencing tokens to prevent multi-replica split-brain sync runs.
type SyncLease struct { //nolint:revive // domain-prefixed exported type matching Sync Center module convention
	LeaseKey     string    `gorm:"column:lease_key;size:255;primaryKey" json:"leaseKey"`
	HolderID     string    `gorm:"column:holder_id;size:255;not null" json:"holderId"`
	FencingToken uint64    `gorm:"column:fencing_token;not null;default:1" json:"fencingToken"`
	ExpiresAt    time.Time `gorm:"column:expires_at;not null;index:idx_sync_lease_expires" json:"expiresAt"`
	UpdatedAt    time.Time `gorm:"column:updated_at;not null" json:"updatedAt"`
}

// TableName returns the backing table name for SyncLease.
func (SyncLease) TableName() string { return "biz_sync_lease" }
