package rbac

import (
	"time"

	"gorm.io/datatypes"
	"gorm.io/gorm"
)

// 7-state lifecycle for user K8s RBAC grants.
const (
	GrantStatusPending  = "Pending"
	GrantStatusActive   = "Active"
	GrantStatusUpdating = "Updating"
	GrantStatusRevoking = "Revoking"
	GrantStatusRevoked  = "Revoked"
	GrantStatusFailed   = "Failed"
	GrantStatusDrifted  = "Drifted"
)

// Approval workflow states for K8s RBAC grants.
const (
	ApprovalStatusPending  = "pending"
	ApprovalStatusApproved = "approved"
	ApprovalStatusRejected = "rejected"
)

// Drift event types and severities.
const (
	DriftExternalClusterAdmin = "external_cluster_admin_binding"
	DriftManagedTampered      = "managed_binding_tampered"
	DriftManagedMissing       = "managed_binding_missing"
	DriftUnmanagedConflict    = "unmanaged_binding_conflict"
	DriftRevokeFailed         = "grant_revoke_failed"

	DriftSeverityWarning  = "warning"
	DriftSeverityHigh     = "high"
	DriftSeverityCritical = "critical"

	DriftStatusOpen         = "open"
	DriftStatusAcknowledged = "acknowledged"
	DriftStatusResolved     = "resolved"
)

// TenantClusterGrant authorizes a tenant to consume a Kubernetes cluster with
// namespace and maximum role-template ceilings.
type TenantClusterGrant struct {
	ID                uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID          uint64         `gorm:"column:tenant_id;not null;default:0;uniqueIndex:uk_k8s_tenant_cluster_grant,priority:1" json:"tenantId"`
	ClusterID         uint64         `gorm:"column:cluster_id;not null;uniqueIndex:uk_k8s_tenant_cluster_grant,priority:2;index:idx_k8s_tcg_cluster_id" json:"clusterId"`
	AllowedNamespaces datatypes.JSON `gorm:"column:allowed_namespaces;type:json" json:"allowedNamespaces"`
	MaxRoleTemplate   string         `gorm:"column:max_role_template;size:64;not null;default:k8s_viewer" json:"maxRoleTemplate"`
	Enabled           bool           `gorm:"column:enabled;not null;default:true" json:"enabled"`
	GrantedBy         string         `gorm:"column:granted_by;size:64;not null;default:''" json:"grantedBy"`
	Remark            string         `gorm:"column:remark;type:text" json:"remark"`
	CreatedBy         string         `gorm:"column:created_by;size:64;not null;default:''" json:"createdBy"`
	UpdatedBy         string         `gorm:"column:updated_by;size:64;not null;default:''" json:"updatedBy"`
	CreatedAt         time.Time      `json:"createdAt"`
	UpdatedAt         time.Time      `json:"updatedAt"`
	DeletedAt         gorm.DeletedAt `gorm:"index:idx_k8s_tcg_deleted_at" json:"-"`
}

// TableName returns the backing table name for TenantClusterGrant.
func (TenantClusterGrant) TableName() string {
	return "biz_k8s_tenant_cluster_grant"
}

// RBACGrant represents one user's declarative K8s permission grant against a
// cluster or namespace under the 7-state lifecycle model.
type RBACGrant struct { //nolint:revive // domain-prefixed exported type matching RBAC module convention
	ID             uint64     `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID       uint64     `gorm:"column:tenant_id;not null;default:0;index:idx_k8s_rbac_grant_tenant_cluster_status,priority:1;index:idx_k8s_rbac_grant_tenant_user,priority:1" json:"tenantId"`
	ClusterID      uint64     `gorm:"column:cluster_id;not null;index:idx_k8s_rbac_grant_tenant_cluster_status,priority:2" json:"clusterId"`
	UserID         uint64     `gorm:"column:user_id;not null;index:idx_k8s_rbac_grant_tenant_user,priority:2" json:"userId"`
	Username       string     `gorm:"column:username;size:128;not null;default:''" json:"username"`
	ScopeType      string     `gorm:"column:scope_type;size:32;not null;default:namespace" json:"scopeType"`
	Namespace      string     `gorm:"column:namespace;size:255;not null;default:''" json:"namespace"`
	RoleTemplate   string     `gorm:"column:role_template;size:64;not null" json:"roleTemplate"`
	Status         string     `gorm:"column:status;size:32;not null;default:Pending;index:idx_k8s_rbac_grant_tenant_cluster_status,priority:3" json:"status"`
	ApprovalStatus string     `gorm:"column:approval_status;size:32;not null;default:pending" json:"approvalStatus"`
	ApprovedBy     string     `gorm:"column:approved_by;size:64;not null;default:''" json:"approvedBy"`
	ApprovedAt     *time.Time `gorm:"column:approved_at" json:"approvedAt"`
	K8sBindingName string     `gorm:"column:k8s_binding_name;size:255;not null;default:'';index:idx_k8s_rbac_grant_binding_name" json:"k8sBindingName"`
	K8sSubjectName string     `gorm:"column:k8s_subject_name;size:255;not null;default:'';index:idx_k8s_rbac_grant_subject_name" json:"k8sSubjectName"`
	LastSyncedAt   *time.Time `gorm:"column:last_synced_at" json:"lastSyncedAt"`
	LastError      string     `gorm:"column:last_error;type:text" json:"lastError"`
	RetryCount     int        `gorm:"column:retry_count;not null;default:0" json:"retryCount"`
	ExpiresAt      *time.Time `gorm:"column:expires_at;index:idx_k8s_rbac_grant_expires_at" json:"expiresAt"`
	GrantedBy      string     `gorm:"column:granted_by;size:64;not null;default:''" json:"grantedBy"`
	RevokedBy      string     `gorm:"column:revoked_by;size:64;not null;default:''" json:"revokedBy"`
	RevokedAt      *time.Time `gorm:"column:revoked_at" json:"revokedAt"`
	RevokeReason   string     `gorm:"column:revoke_reason;size:512;not null;default:''" json:"revokeReason"`
	Remark         string     `gorm:"column:remark;type:text" json:"remark"`
	CreatedAt      time.Time  `json:"createdAt"`
	UpdatedAt      time.Time  `json:"updatedAt"`
}

// TableName returns the backing table name for RBACGrant.
func (RBACGrant) TableName() string {
	return "biz_k8s_rbac_grant"
}

// RBACDriftEvent records external high-risk RBAC drift (such as unmanaged
// cluster-admin bindings) and managed binding tampering or revocation failures.
type RBACDriftEvent struct { //nolint:revive // domain-prefixed exported type matching RBAC module convention
	ID             uint64     `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID       uint64     `gorm:"column:tenant_id;not null;default:0;index:idx_k8s_rbac_drift_tenant_cluster,priority:1" json:"tenantId"`
	ClusterID      uint64     `gorm:"column:cluster_id;not null;index:idx_k8s_rbac_drift_tenant_cluster,priority:2" json:"clusterId"`
	GrantID        uint64     `gorm:"column:grant_id;not null;default:0;index:idx_k8s_rbac_drift_grant" json:"grantId"`
	DriftType      string     `gorm:"column:drift_type;size:64;not null" json:"driftType"`
	Severity       string     `gorm:"column:severity;size:32;not null;default:high;index:idx_k8s_rbac_drift_severity" json:"severity"`
	BindingKind    string     `gorm:"column:binding_kind;size:64;not null;default:''" json:"bindingKind"`
	Namespace      string     `gorm:"column:namespace;size:255;not null;default:''" json:"namespace"`
	BindingName    string     `gorm:"column:binding_name;size:255;not null;default:''" json:"bindingName"`
	SubjectName    string     `gorm:"column:subject_name;size:255;not null;default:''" json:"subjectName"`
	RoleRefName    string     `gorm:"column:role_ref_name;size:255;not null;default:''" json:"roleRefName"`
	Details        string     `gorm:"column:details;type:text" json:"details"`
	Status         string     `gorm:"column:status;size:32;not null;default:open;index:idx_k8s_rbac_drift_tenant_cluster,priority:3" json:"status"`
	AcknowledgedBy string     `gorm:"column:acknowledged_by;size:64;not null;default:''" json:"acknowledgedBy"`
	AcknowledgedAt *time.Time `gorm:"column:acknowledged_at" json:"acknowledgedAt"`
	DetectedAt     time.Time  `gorm:"column:detected_at;not null" json:"detectedAt"`
	CreatedAt      time.Time  `json:"createdAt"`
	UpdatedAt      time.Time  `json:"updatedAt"`
}

// TableName returns the backing table name for RBACDriftEvent.
func (RBACDriftEvent) TableName() string {
	return "biz_k8s_rbac_drift_event"
}

// OIDCConfigModel stores tenant- and cluster-scoped OIDC federation settings.
type OIDCConfigModel struct {
	ID                 uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID           uint64         `gorm:"column:tenant_id;not null;default:0;uniqueIndex:uk_k8s_oidc_tenant_cluster,priority:1" json:"tenantId"`
	ClusterID          uint64         `gorm:"column:cluster_id;not null;uniqueIndex:uk_k8s_oidc_tenant_cluster,priority:2" json:"clusterId"`
	IssuerURL          string         `gorm:"column:issuer_url;size:512;not null" json:"issuerUrl"`
	ClientID           string         `gorm:"column:client_id;size:255;not null" json:"clientId"`
	UsernamePrefix     string         `gorm:"column:username_prefix;size:128;not null;default:'pantheon:'" json:"usernamePrefix"`
	GroupsClaim        string         `gorm:"column:groups_claim;size:128;not null;default:groups" json:"groupsClaim"`
	TokenTTLSeconds    int            `gorm:"column:token_ttl_seconds;not null;default:3600" json:"tokenTtlSeconds"`
	RevocationEndpoint string         `gorm:"column:revocation_endpoint;size:512;not null;default:''" json:"revocationEndpoint"`
	AllowedAudiences   datatypes.JSON `gorm:"column:allowed_audiences;type:json" json:"allowedAudiences"`
	Enabled            bool           `gorm:"column:enabled;not null;default:true" json:"enabled"`
	UpdatedBy          string         `gorm:"column:updated_by;size:64;not null;default:''" json:"updatedBy"`
	CreatedAt          time.Time      `json:"createdAt"`
	UpdatedAt          time.Time      `json:"updatedAt"`
}

// TableName returns the backing table name for OIDCConfigModel.
func (OIDCConfigModel) TableName() string {
	return "biz_k8s_oidc_config"
}
