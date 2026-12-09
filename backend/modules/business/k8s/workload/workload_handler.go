package workload

import (
	"errors"
	"strconv"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/rbac"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/dashboard"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const (
	msgParamInvalid     = "common.param_invalid"
	msgPermissionDenied = "k8s.rbac.permission_denied"
)

// codeConflict is the business code for a stale-resource-version retry. The
// shared envelope defines no conflict constant, so the workload handler maps
// common.ErrConflict to HTTP-style 409 locally.
const codeConflict = 409

// WorkloadHandler exposes Kubernetes workload HTTP endpoints.
//
//nolint:revive // retained as the public handler name for this package.
type WorkloadHandler struct {
	svc     *WorkloadService
	rbacSvc *rbac.K8sRBACService
}

// NewWorkloadHandler creates the Kubernetes workload HTTP handler.
func NewWorkloadHandler(svc *WorkloadService, rbacSvc *rbac.K8sRBACService) *WorkloadHandler {
	return &WorkloadHandler{svc: svc, rbacSvc: rbacSvc}
}

// service binds the request tenant to the workload service.
func (h *WorkloadHandler) service(c *gin.Context) *WorkloadService {
	return h.svc.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes registers Kubernetes workload endpoints.
func (h *WorkloadHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/workloads", h.List)
	r.GET("/clusters/:id/workloads/:namespace/:kind/:name/pods", h.GetPods)
	r.GET("/clusters/:id/workloads/:namespace/:kind/:name/events", h.GetEvents)
	r.GET("/clusters/:id/workloads/:namespace/:kind/:name/yaml", h.GetYAML)
	r.PUT("/clusters/:id/workloads/:namespace/:kind/:name/yaml", h.UpdateYAML)
	r.POST("/clusters/:id/workloads/:namespace/:kind/:name/scale", h.Scale)
	r.POST("/clusters/:id/workloads/:namespace/:kind/:name/restart", h.Restart)
	r.GET("/clusters/:id/pods/:namespace/:podName/logs", h.PodLogs)
}

// List returns workloads visible through a Kubernetes cluster.
func (h *WorkloadHandler) List(c *gin.Context) {
	if c.Query("dashboard") == "true" {
		limit := dashboard.Limit(c.Query("limit"))
		resp := h.service(c).DashboardSummary(limit, common.GetDataScope(c))
		common.Success(c, resp)
		return
	}
	var query WorkloadListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).List(query, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, workloadErrorCode(err), err, "k8s.workload.list_failed")
		return
	}
	common.Success(c, resp)
}

// GetPods returns pods selected by a workload.
func (h *WorkloadHandler) GetPods(c *gin.Context) {
	clusterID, namespace, kind, name, ok := parseWorkloadParams(c)
	if !ok {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	limit, _ := strconv.ParseInt(c.Query("limit"), 10, 64)
	resp, err := h.service(c).GetPods(clusterID, namespace, kind, name, limit, c.Query("continue"), common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, workloadErrorCode(err), err, "k8s.workload.pods_failed")
		return
	}
	common.Success(c, resp)
}

// GetEvents returns Kubernetes events attached to a workload.
func (h *WorkloadHandler) GetEvents(c *gin.Context) {
	clusterID, namespace, kind, name, ok := parseWorkloadParams(c)
	if !ok {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).GetEvents(clusterID, namespace, kind, name, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, workloadErrorCode(err), err, "k8s.workload.events_failed")
		return
	}
	common.Success(c, resp)
}

// Scale changes a deployment or statefulset replica count.
func (h *WorkloadHandler) Scale(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.workload.audit.scale", common.BusinessUpdate)

	clusterID, namespace, kind, name, ok := parseWorkloadParams(c)
	if !ok {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, clusterID, namespace, rbac.ResourceTypeForKind(kind), rbac.ActionUpdate) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	var req ScaleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if err := h.service(c).ScaleWithResourceVersion(clusterID, namespace, kind, name, *req.Replicas, req.ResourceVersion, common.GetDataScope(c)); err != nil {
		common.FailWithError(c, workloadErrorCode(err), err, "k8s.workload.scale_failed")
		return
	}
	common.Success(c, nil)
}

// Restart triggers a workload restart.
func (h *WorkloadHandler) Restart(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.workload.audit.restart", common.BusinessUpdate)

	clusterID, namespace, kind, name, ok := parseWorkloadParams(c)
	if !ok {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, clusterID, namespace, rbac.ResourceTypeForKind(kind), rbac.ActionUpdate) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	if err := h.service(c).RestartWithResourceVersion(clusterID, namespace, kind, name, c.Query("resourceVersion"), common.GetDataScope(c)); err != nil {
		common.FailWithError(c, workloadErrorCode(err), err, "k8s.workload.restart_failed")
		return
	}
	common.Success(c, nil)
}

// GetYAML returns the full YAML manifest of a workload.
func (h *WorkloadHandler) GetYAML(c *gin.Context) {
	clusterID, namespace, kind, name, ok := parseWorkloadParams(c)
	if !ok {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).GetYAML(clusterID, namespace, kind, name, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, workloadErrorCode(err), err, msgWorkloadNotFound)
		return
	}
	common.Success(c, resp)
}

// UpdateYAML applies an edited YAML manifest to an existing workload.
func (h *WorkloadHandler) UpdateYAML(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.workload.audit.update_yaml", common.BusinessUpdate)

	clusterID, namespace, kind, name, ok := parseWorkloadParams(c)
	if !ok {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, clusterID, namespace, rbac.ResourceTypeForKind(kind), rbac.ActionUpdate) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return
	}
	var req UpdateWorkloadYAMLRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).UpdateYAML(clusterID, namespace, kind, name, req.YAML, req.ResourceVersion, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, workloadErrorCode(err), err, msgWorkloadUpdateFail)
		return
	}
	common.Success(c, resp)
}

// workloadErrorCode maps service failures into 400/401/403/404/409 envelope
// codes instead of flattening every error to 500.
func workloadErrorCode(err error) int {
	if errors.Is(err, common.ErrConflict) {
		return codeConflict
	}
	code := common.CodeForError(err)
	if code != common.CodeError || err == nil {
		return code
	}
	switch err.Error() {
	case "k8s.namespace.binding_required", "k8s.namespace.binding_invalid", "k8s.namespace.action_forbidden":
		return common.CodeForbidden
	}
	return common.CodeError
}

func parseWorkloadParams(c *gin.Context) (uint64, string, string, string, bool) {
	clusterID, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		return 0, "", "", "", false
	}
	namespace := c.Param("namespace")
	kind := c.Param("kind")
	name := c.Param("name")
	if namespace == "" || kind == "" || name == "" {
		return 0, "", "", "", false
	}
	return clusterID, namespace, kind, name, true
}
