package cluster

import (
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const (
	msgParamInvalid = "common.param_invalid"
	clusterIDRoute  = "/clusters/:id"
)

// ClusterHandler exposes Kubernetes cluster HTTP endpoints.
//
//nolint:revive // retained as the public handler name for this package.
type ClusterHandler struct {
	svc *ClusterService
}

// NewClusterHandler creates the Kubernetes cluster HTTP handler.
func NewClusterHandler(svc *ClusterService) *ClusterHandler {
	return &ClusterHandler{svc: svc}
}

// service binds the request tenant to the cluster service.
func (h *ClusterHandler) service(c *gin.Context) *ClusterService {
	return h.svc.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes registers Kubernetes cluster endpoints.
func (h *ClusterHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/clusters", h.List)
	r.POST("/clusters", h.Create)
	r.GET(clusterIDRoute, h.GetByID)
	r.PUT(clusterIDRoute, h.Update)
	r.DELETE(clusterIDRoute, h.Delete)
	r.POST("/clusters/:id/sync", h.Sync)
	r.GET("/clusters/:id/nodes", h.GetNodes)
	r.GET("/clusters/:id/credential", h.GetCredential)
	r.POST("/clusters/:id/credential/rotate", h.RotateCredential)
}

// GetCredential returns redacted credential reference metadata for a cluster.
func (h *ClusterHandler) GetCredential(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).GetCredential(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.cluster.credential_not_found")
		return
	}
	common.Success(c, resp)
}

// RotateCredential replaces a cluster kubeconfig without returning secret material.
func (h *ClusterHandler) RotateCredential(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.cluster.audit.credential_rotate", common.BusinessUpdate)
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req RotateClusterCredentialRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).RotateCredential(id, req, strconv.FormatUint(common.GetUserID(c), 10), common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.cluster.credential_rotate_failed")
		return
	}
	common.Success(c, resp)
}

// List returns Kubernetes clusters visible in the request scope.
func (h *ClusterHandler) List(c *gin.Context) {
	if strings.EqualFold(strings.TrimSpace(c.Query("dashboard")), "true") {
		limit := 8
		if raw := strings.TrimSpace(c.Query("limit")); raw != "" {
			if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 && parsed <= 20 {
				limit = parsed
			}
		}
		resp, err := h.service(c).List(ClusterListQuery{Page: 1, PageSize: limit}, common.GetDataScope(c))
		if err != nil {
			common.FailWithError(c, common.CodeError, err, "k8s.cluster.list_failed")
			return
		}
		type dashboardClusterItem struct {
			ID              uint64 `json:"id"`
			Name            string `json:"name"`
			Status          string `json:"status"`
			BusinessScopeID uint64 `json:"businessScopeId,omitempty"`
			ObservedAt      string `json:"observedAt,omitempty"`
		}
		items := make([]dashboardClusterItem, 0, len(resp.Items))
		for _, item := range resp.Items {
			observedAt := strings.TrimSpace(item.LastSyncedAt)
			if observedAt == "" {
				observedAt = strings.TrimSpace(item.UpdatedAt)
			}
			items = append(items, dashboardClusterItem{
				ID:              item.ID,
				Name:            item.Name,
				Status:          item.Status,
				BusinessScopeID: item.BusinessScopeID,
				ObservedAt:      observedAt,
			})
		}
		common.Success(c, gin.H{
			"items":     items,
			"partial":   resp.Total > int64(len(items)),
			"sampledAt": time.Now().UTC().Format(time.RFC3339Nano),
		})
		return
	}
	var query ClusterListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).List(query, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.cluster.list_failed")
		return
	}
	common.Success(c, resp)
}

// GetByID returns one Kubernetes cluster.
func (h *ClusterHandler) GetByID(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).GetByID(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "request.failed")
		return
	}
	common.Success(c, resp)
}

// Create registers a Kubernetes cluster.
func (h *ClusterHandler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.cluster.audit.create", common.BusinessInsert)

	var req CreateClusterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	deptID := uint64(0)
	if scope := common.GetDataScope(c); scope != nil {
		deptID = scope.DeptID
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	resp, err := h.service(c).Create(req, createdBy, deptID, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.cluster.create_failed")
		return
	}
	common.Success(c, resp)
}

// Update changes a Kubernetes cluster registration.
func (h *ClusterHandler) Update(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.cluster.audit.update", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req UpdateClusterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	updatedBy := strconv.FormatUint(common.GetUserID(c), 10)
	resp, err := h.service(c).Update(id, req, updatedBy, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.cluster.update_failed")
		return
	}
	common.Success(c, resp)
}

// Delete removes a Kubernetes cluster registration.
func (h *ClusterHandler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.cluster.audit.delete", common.BusinessDelete)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if err := h.service(c).Delete(id, common.GetDataScope(c)); err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.cluster.delete_failed")
		return
	}
	common.Success(c, nil)
}

// Sync refreshes Kubernetes cluster metadata.
func (h *ClusterHandler) Sync(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.cluster.audit.sync", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).Sync(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.cluster.sync_failed")
		return
	}
	common.Success(c, resp)
}

// GetNodes returns nodes discovered from a Kubernetes cluster.
func (h *ClusterHandler) GetNodes(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).GetNodes(c.Request.Context(), id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.cluster.nodes_failed")
		return
	}
	common.Success(c, resp)
}
