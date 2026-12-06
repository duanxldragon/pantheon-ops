package rbac

import (
	"time"

	k8spkg "github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/pkg"
)

// UpsertTenantClusterGrantRequest creates or updates a tenant's cluster ceiling.
type UpsertTenantClusterGrantRequest struct {
	TargetTenantID    uint64   `json:"targetTenantId"`
	ClusterID         uint64   `json:"clusterId" binding:"required"`
	AllowedNamespaces []string `json:"allowedNamespaces"`
	MaxRoleTemplate   string   `json:"maxRoleTemplate" binding:"required"`
	Enabled           *bool    `json:"enabled"`
	Remark            string   `json:"remark"`
}

// TenantClusterGrantQuery filters tenant-cluster grant listings.
type TenantClusterGrantQuery struct {
	ClusterID uint64 `form:"clusterId"`
	Enabled   *bool  `form:"enabled"`
	Page      int    `form:"page"`
	PageSize  int    `form:"pageSize"`
}

// TenantClusterGrantResponse is the API representation of TenantClusterGrant.
type TenantClusterGrantResponse struct {
	ID                uint64   `json:"id"`
	TenantID          uint64   `json:"tenantId"`
	ClusterID         uint64   `json:"clusterId"`
	AllowedNamespaces []string `json:"allowedNamespaces"`
	MaxRoleTemplate   string   `json:"maxRoleTemplate"`
	Enabled           bool     `json:"enabled"`
	GrantedBy         string   `json:"grantedBy"`
	Remark            string   `json:"remark"`
	CreatedBy         string   `json:"createdBy"`
	UpdatedBy         string   `json:"updatedBy"`
	CreatedAt         string   `json:"createdAt"`
	UpdatedAt         string   `json:"updatedAt"`
}

// TenantClusterGrantListResponse paginates tenant-cluster grants.
type TenantClusterGrantListResponse struct {
	Items    []TenantClusterGrantResponse `json:"items"`
	Total    int64                        `json:"total"`
	Page     int                          `json:"page"`
	PageSize int                          `json:"pageSize"`
}

// CreateRBACGrantRequest requests a user-level K8s RBAC grant.
type CreateRBACGrantRequest struct {
	ClusterID    uint64     `json:"clusterId" binding:"required"`
	UserID       uint64     `json:"userId" binding:"required"`
	Username     string     `json:"username"`
	ScopeType    string     `json:"scopeType" binding:"required"`
	Namespace    string     `json:"namespace"`
	RoleTemplate string     `json:"roleTemplate" binding:"required"`
	ExpiresAt    *time.Time `json:"expiresAt"`
	AutoApprove  bool       `json:"autoApprove"`
	Remark       string     `json:"remark"`
}

// UpdateRBACGrantRequest modifies an existing non-revoked K8s RBAC grant.
type UpdateRBACGrantRequest struct {
	RoleTemplate string     `json:"roleTemplate"`
	Namespace    string     `json:"namespace"`
	ExpiresAt    *time.Time `json:"expiresAt"`
	Remark       string     `json:"remark"`
}

// RevokeRBACGrantRequest revokes a grant with an audit reason.
type RevokeRBACGrantRequest struct {
	Reason string `json:"reason"`
}

// RBACGrantQuery filters RBACGrant listings.
type RBACGrantQuery struct { //nolint:revive // domain-prefixed exported type matching RBAC module convention
	ClusterID    uint64 `form:"clusterId"`
	UserID       uint64 `form:"userId"`
	ScopeType    string `form:"scopeType"`
	Namespace    string `form:"namespace"`
	RoleTemplate string `form:"roleTemplate"`
	Status       string `form:"status"`
	Page         int    `form:"page"`
	PageSize     int    `form:"pageSize"`
}

// RBACGrantListResponse paginates RBACGrant rows.
type RBACGrantListResponse struct { //nolint:revive // domain-prefixed exported type matching RBAC module convention
	Items    []RBACGrant `json:"items"`
	Total    int64       `json:"total"`
	Page     int         `json:"page"`
	PageSize int         `json:"pageSize"`
}

// RBACDriftQuery filters RBAC drift events.
type RBACDriftQuery struct { //nolint:revive // domain-prefixed exported type matching RBAC module convention
	ClusterID uint64 `form:"clusterId"`
	Status    string `form:"status"`
	Severity  string `form:"severity"`
	Page      int    `form:"page"`
	PageSize  int    `form:"pageSize"`
}

// RBACDriftListResponse paginates RBACDriftEvent rows.
type RBACDriftListResponse struct { //nolint:revive // domain-prefixed exported type matching RBAC module convention
	Items    []RBACDriftEvent `json:"items"`
	Total    int64            `json:"total"`
	Page     int              `json:"page"`
	PageSize int              `json:"pageSize"`
}

// UpsertOIDCConfigRequest configures tenant/cluster OIDC federation.
type UpsertOIDCConfigRequest struct {
	ClusterID          uint64   `json:"clusterId" binding:"required"`
	IssuerURL          string   `json:"issuerUrl" binding:"required"`
	ClientID           string   `json:"clientId" binding:"required"`
	UsernameClaim      string   `json:"usernameClaim"`
	UsernamePrefix     string   `json:"usernamePrefix"`
	GroupsClaim        string   `json:"groupsClaim"`
	GroupsPrefix       string   `json:"groupsPrefix"`
	TokenTTLSeconds    int      `json:"tokenTtlSeconds"`
	RevocationEndpoint string   `json:"revocationEndpoint"`
	AllowedAudiences   []string `json:"allowedAudiences"`
	Enabled            *bool    `json:"enabled"`
}

// GenerateOIDCKubeconfigAPIRequest requests a non-privileged OIDC kubeconfig.
type GenerateOIDCKubeconfigAPIRequest struct {
	ClusterID    uint64 `json:"clusterId" binding:"required"`
	ClusterName  string `json:"clusterName"`
	APIServerURL string `json:"apiServerUrl"`
	CADataBase64 string `json:"caDataBase64"`
	Namespace    string `json:"namespace"`
}

// GenerateOIDCKubeconfigAPIResponse returns the OIDC kubeconfig and identity summary.
type GenerateOIDCKubeconfigAPIResponse struct {
	Kubeconfig string                        `json:"kubeconfig"`
	Summary    *k8spkg.OIDCKubeconfigSummary `json:"summary"`
}
