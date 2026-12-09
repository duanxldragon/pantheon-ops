package rbac

import (
	"errors"
	"strconv"
	"strings"

	k8spkg "github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/pkg"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const (
	rbacMsgParamInvalid       = "common.param_invalid"
	rbacMsgOIDCConfigNotFound = "k8s.oidc.config_not_found"
)

// RBACHandler exposes REST endpoints for K8s RBAC templates, tenant-cluster
// grants, user grants, approval/revocation/retry, drift alerts, and OIDC
// identity federation.
type RBACHandler struct { //nolint:revive // domain-prefixed exported type matching RBAC module convention
	svc *K8sRBACService
}

// NewRBACHandler constructs an RBACHandler bound to a K8sRBACService.
func NewRBACHandler(svc *K8sRBACService) *RBACHandler {
	return &RBACHandler{svc: svc}
}

func (h *RBACHandler) service(c *gin.Context) *K8sRBACService {
	return h.svc.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes mounts all K8s RBAC & OIDC federation endpoints onto the
// tenant-scoped k8s business router group.
func (h *RBACHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/rbac/templates", h.ListTemplates)

	r.GET("/rbac/tenant-grants", h.ListTenantClusterGrants)
	r.POST("/rbac/tenant-grants", h.UpsertTenantClusterGrant)
	r.DELETE("/rbac/tenant-grants/:id", h.DeleteTenantClusterGrant)

	r.GET("/rbac/grants", h.ListGrants)
	r.POST("/rbac/grants", h.CreateGrant)
	r.GET("/rbac/grants/:id", h.GetGrant)
	r.PUT("/rbac/grants/:id", h.UpdateGrant)
	r.POST("/rbac/grants/:id/approve", h.ApproveGrant)
	r.POST("/rbac/grants/:id/revoke", h.RevokeGrant)
	r.POST("/rbac/grants/:id/retry", h.RetryGrant)
	r.POST("/rbac/grants/reconcile", h.TriggerReconcile)

	r.GET("/rbac/drifts", h.ListDriftEvents)
	r.POST("/rbac/drifts/:id/acknowledge", h.AcknowledgeDriftEvent)

	r.GET("/rbac/oidc/config/:clusterId", h.GetOIDCConfig)
	r.PUT("/rbac/oidc/config", h.UpsertOIDCConfig)
	r.POST("/rbac/oidc/probe", h.ProbeOIDC)
	r.POST("/rbac/oidc/kubeconfig", h.GenerateOIDCKubeconfig)
}

func actorFromGin(c *gin.Context) string {
	if c == nil {
		return ""
	}
	if uid := common.GetUserID(c); uid > 0 {
		return strconv.FormatUint(uid, 10)
	}
	return "system"
}

// ListTemplates returns the 4 strictly predefined K8s role templates.
func (h *RBACHandler) ListTemplates(c *gin.Context) {
	common.Success(c, ListRoleTemplates())
}

// ListTenantClusterGrants lists tenant-cluster authorizations.
func (h *RBACHandler) ListTenantClusterGrants(c *gin.Context) {
	var q TenantClusterGrantQuery
	if err := c.ShouldBindQuery(&q); err != nil {
		common.Fail(c, common.CodeParamInvalid, rbacMsgParamInvalid)
		return
	}
	resp, err := h.service(c).ListTenantClusterGrants(c.Request.Context(), q)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.tenant_grant_list_failed")
		return
	}
	common.Success(c, resp)
}

// UpsertTenantClusterGrant creates or updates a tenant-cluster ceiling.
func (h *RBACHandler) UpsertTenantClusterGrant(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.rbac.audit.tenant_cluster_grant", common.BusinessGrant)
	if err := k8spkg.RejectSpoofedImpersonationHeaders(c.Request.Header); err != nil {
		common.FailWithError(c, common.CodeForbidden, err, err.Error())
		return
	}
	var req UpsertTenantClusterGrantRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, rbacMsgParamInvalid)
		return
	}
	resp, err := h.service(c).UpsertTenantClusterGrant(c.Request.Context(), req, actorFromGin(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.tenant_grant_upsert_failed")
		return
	}
	common.Success(c, resp)
}

// DeleteTenantClusterGrant removes a tenant-cluster authorization.
func (h *RBACHandler) DeleteTenantClusterGrant(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.rbac.audit.tenant_cluster_grant_delete", common.BusinessDelete)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	if err := h.service(c).DeleteTenantClusterGrant(c.Request.Context(), id); err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.tenant_grant_delete_failed")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}

// ListGrants lists user K8s RBAC grants.
func (h *RBACHandler) ListGrants(c *gin.Context) {
	var q RBACGrantQuery
	if err := c.ShouldBindQuery(&q); err != nil {
		common.Fail(c, common.CodeParamInvalid, rbacMsgParamInvalid)
		return
	}
	resp, err := h.service(c).ListGrants(c.Request.Context(), q)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.grant_list_failed")
		return
	}
	common.Success(c, resp)
}

// CreateGrant creates a user K8s RBAC grant.
func (h *RBACHandler) CreateGrant(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.rbac.audit.grant_create", common.BusinessGrant)
	if err := k8spkg.RejectSpoofedImpersonationHeaders(c.Request.Header); err != nil {
		common.FailWithError(c, common.CodeForbidden, err, err.Error())
		return
	}
	var req CreateRBACGrantRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, rbacMsgParamInvalid)
		return
	}
	grant, err := h.service(c).CreateGrant(c.Request.Context(), req, actorFromGin(c))
	if err != nil {
		code := common.CodeError
		switch {
		case errors.Is(err, ErrTenantClusterGrantNotFound), errors.Is(err, ErrTenantClusterGrantDisabled):
			code = common.CodeParamInvalid
		case errors.Is(err, ErrTenantClusterCeilingExceed), errors.Is(err, ErrTenantClusterNamespaceDeny):
			code = common.CodeForbidden
		}
		common.FailWithError(c, code, err, "k8s.rbac.grant_create_failed")
		return
	}
	common.Success(c, grant)
}

// GetGrant retrieves a single K8s RBAC grant.
func (h *RBACHandler) GetGrant(c *gin.Context) {
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	grant, err := h.service(c).GetGrant(c.Request.Context(), id)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.grant_not_found")
		return
	}
	common.Success(c, grant)
}

// UpdateGrant modifies a non-revoked K8s RBAC grant.
func (h *RBACHandler) UpdateGrant(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.rbac.audit.grant_update", common.BusinessUpdate)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	var req UpdateRBACGrantRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, rbacMsgParamInvalid)
		return
	}
	grant, err := h.service(c).UpdateGrant(c.Request.Context(), id, req, actorFromGin(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.grant_update_failed")
		return
	}
	common.Success(c, grant)
}

// ApproveGrant approves a pending grant for cluster synchronization.
func (h *RBACHandler) ApproveGrant(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.rbac.audit.grant_approve", common.BusinessGrant)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	grant, err := h.service(c).ApproveGrant(c.Request.Context(), id, actorFromGin(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.grant_approve_failed")
		return
	}
	common.Success(c, grant)
}

// RevokeGrant transitions a grant into high-priority revocation.
func (h *RBACHandler) RevokeGrant(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.rbac.audit.grant_revoke", common.BusinessDelete)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	var req RevokeRBACGrantRequest
	_ = c.ShouldBindJSON(&req)
	grant, err := h.service(c).RevokeGrant(c.Request.Context(), id, actorFromGin(c), req.Reason)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.grant_revoke_failed")
		return
	}
	common.Success(c, grant)
}

// RetryGrant re-queues a Failed or Drifted grant.
func (h *RBACHandler) RetryGrant(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.rbac.audit.grant_retry", common.BusinessUpdate)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	grant, err := h.service(c).RetryGrant(c.Request.Context(), id)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.grant_retry_failed")
		return
	}
	common.Success(c, grant)
}

// TriggerReconcile runs one synchronous reconciliation pass strictly scoped
// to the caller's tenant (and optional clusterId).
func (h *RBACHandler) TriggerReconcile(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.rbac.audit.reconcile_trigger", common.BusinessOther)
	ctrl := h.svc.Controller()
	if ctrl == nil {
		common.Fail(c, common.CodeError, "k8s.rbac.controller_not_initialized")
		return
	}
	var req struct {
		ClusterID uint64 `json:"clusterId"`
	}
	_ = c.ShouldBindJSON(&req)
	svc := h.service(c)
	if err := ctrl.ReconcileOnceForTenant(c.Request.Context(), svc.TenantOwnerID(), req.ClusterID); err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.reconcile_failed")
		return
	}
	common.Success(c, gin.H{"reconciled": true})
}

// ListDriftEvents lists RBAC security drift events.
func (h *RBACHandler) ListDriftEvents(c *gin.Context) {
	var q RBACDriftQuery
	if err := c.ShouldBindQuery(&q); err != nil {
		common.Fail(c, common.CodeParamInvalid, rbacMsgParamInvalid)
		return
	}
	resp, err := h.service(c).ListDriftEvents(c.Request.Context(), q)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.drift_list_failed")
		return
	}
	common.Success(c, resp)
}

// AcknowledgeDriftEvent acknowledges an RBAC drift alert.
func (h *RBACHandler) AcknowledgeDriftEvent(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.rbac.audit.drift_acknowledge", common.BusinessUpdate)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	event, err := h.service(c).AcknowledgeDriftEvent(c.Request.Context(), id, actorFromGin(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.rbac.drift_acknowledge_failed")
		return
	}
	common.Success(c, event)
}

// GetOIDCConfig returns OIDC federation configuration for a cluster.
func (h *RBACHandler) GetOIDCConfig(c *gin.Context) {
	clusterID, ok := common.ParseUintParam(c, "clusterId")
	if !ok {
		return
	}
	cfg, err := h.service(c).GetOIDCConfig(c.Request.Context(), clusterID)
	if err != nil {
		common.FailWithError(c, common.CodeNotFound, err, rbacMsgOIDCConfigNotFound)
		return
	}
	common.Success(c, cfg)
}

// UpsertOIDCConfig saves tenant/cluster OIDC federation settings.
func (h *RBACHandler) UpsertOIDCConfig(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.oidc.audit.config_upsert", common.BusinessUpdate)
	var req UpsertOIDCConfigRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, rbacMsgParamInvalid)
		return
	}
	cfg, err := h.service(c).UpsertOIDCConfig(c.Request.Context(), req, actorFromGin(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.oidc.config_save_failed")
		return
	}
	common.Success(c, cfg)
}

// ProbeOIDC checks OIDC discovery and API server OIDC compatibility using the
// persisted, tenant-scoped OIDC configuration for the requested cluster.
func (h *RBACHandler) ProbeOIDC(c *gin.Context) {
	var req struct {
		ClusterID uint64 `json:"clusterId"`
		Config    *struct {
			ClusterID uint64 `json:"clusterId"`
		} `json:"config"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, rbacMsgParamInvalid)
		return
	}
	clusterID := req.ClusterID
	if clusterID == 0 && req.Config != nil {
		clusterID = req.Config.ClusterID
	}
	if clusterID == 0 {
		common.Fail(c, common.CodeParamInvalid, rbacMsgParamInvalid)
		return
	}
	svc := h.service(c)
	cfg, err := svc.GetOIDCConfig(c.Request.Context(), clusterID)
	if err != nil {
		common.FailWithError(c, common.CodeNotFound, err, rbacMsgOIDCConfigNotFound)
		return
	}
	apiServerURL := ""
	if svc.clusterSvc != nil {
		if cl, clErr := svc.clusterSvc.WithTenantContext(tenant.FromGin(c)).GetByIDWithContext(c.Request.Context(), clusterID, common.GetDataScope(c)); clErr == nil && cl != nil {
			apiServerURL = cl.APIServer
		}
	}
	res, err := k8spkg.ProbeOIDCCompatibility(c.Request.Context(), *cfg, apiServerURL, nil)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.oidc.probe_failed")
		return
	}
	common.Success(c, res)
}

// GenerateOIDCKubeconfig generates a non-privileged kubectl OIDC kubeconfig
// strictly bound to the authenticated caller's server-derived tenantId:userId.
func (h *RBACHandler) GenerateOIDCKubeconfig(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.oidc.audit.kubeconfig_generate", common.BusinessExport)
	if err := k8spkg.RejectSpoofedImpersonationHeaders(c.Request.Header); err != nil {
		common.FailWithError(c, common.CodeForbidden, err, err.Error())
		return
	}
	var req GenerateOIDCKubeconfigAPIRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, rbacMsgParamInvalid)
		return
	}
	userID := common.GetUserID(c)
	if userID == 0 {
		common.Fail(c, common.CodeUnauthorized, "auth.unauthorized")
		return
	}
	svc := h.service(c)
	cfg, err := svc.GetOIDCConfig(c.Request.Context(), req.ClusterID)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, rbacMsgOIDCConfigNotFound)
		return
	}
	if !cfg.Enabled {
		common.Fail(c, common.CodeForbidden, "k8s.oidc.disabled")
		return
	}
	// Always prefer the server-authoritative Cluster APIServer URL & code over
	// any client-supplied value so callers cannot redirect kubeconfig targets.
	apiURL := ""
	clusterName := ""
	if svc.clusterSvc != nil {
		if cl, clErr := svc.clusterSvc.WithTenantContext(tenant.FromGin(c)).GetByIDWithContext(c.Request.Context(), req.ClusterID, common.GetDataScope(c)); clErr == nil && cl != nil {
			apiURL = strings.TrimSpace(cl.APIServer)
			clusterName = strings.TrimSpace(cl.Code)
		}
	}
	if apiURL == "" {
		apiURL = strings.TrimSpace(req.APIServerURL)
	}
	if clusterName == "" {
		clusterName = strings.TrimSpace(req.ClusterName)
	}
	if clusterName == "" {
		clusterName = "cluster-" + strconv.FormatUint(req.ClusterID, 10)
	}

	kubeconfig, summary, err := k8spkg.GenerateOIDCKubeconfig(k8spkg.KubeconfigOIDCRequest{
		ClusterName:  clusterName,
		APIServerURL: apiURL,
		CADataBase64: req.CADataBase64,
		Namespace:    req.Namespace,
		TenantID:     svc.TenantOwnerID(),
		UserID:       userID,
		Config:       *cfg,
	})
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.oidc.kubeconfig_generate_failed")
		return
	}
	common.Success(c, GenerateOIDCKubeconfigAPIResponse{
		Kubeconfig: kubeconfig,
		Summary:    summary,
	})
}
