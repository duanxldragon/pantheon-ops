package applications

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const msgParamInvalid = "common.param_invalid"

// Handler exposes the application, service, and instance HTTP endpoints.
type Handler struct {
	manager *Manager
}

func (h *Handler) reconcileInstanceState(c *gin.Context) {
	common.SetAuditMetadata(c, "business.applications.instance.audit.reconcile", common.BusinessUpdate)
	id, ok := parseID(c)
	if !ok {
		return
	}
	var req ReconcileInstanceRequest
	if c.Request.ContentLength > 0 {
		if err := c.ShouldBindJSON(&req); err != nil {
			common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
			return
		}
	}
	ref, err := h.svc(c).ReconcileInstanceState(c.Request.Context(), id, req, actor(c), common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.instance_reconcile_failed")
		return
	}
	common.Success(c, ref)
}

// NewHandler creates the service module HTTP handler.
func NewHandler(manager *Manager) *Handler { return &Handler{manager: manager} }

// svc binds the request tenant to the manager. Every handler goes through it so
// a request can never reach the unfiltered manager by calling it directly.
func (h *Handler) svc(c *gin.Context) *Manager {
	return h.manager.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes registers the service module endpoints.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/applications", h.listApplications)
	r.GET("/applications/options", h.applicationOptions)
	r.POST("/applications", h.createApplication)
	r.PUT("/applications/:id", h.updateApplication)
	r.DELETE("/applications/:id", h.deleteApplication)
	r.GET("/services", h.listServices)
	r.GET("/services/options", h.serviceOptions)
	r.GET("/services/:id", h.getService)
	r.POST("/services", h.createService)
	r.PUT("/services/:id", h.updateService)
	r.DELETE("/services/:id", h.deleteService)
	r.GET("/summary", h.scopeSummary)
	r.GET("/instances", h.listInstances)
	r.GET("/instances/:id", h.getInstance)
	r.POST("/instances", h.createInstance)
	r.PUT("/instances/:id", h.updateInstance)
	r.DELETE("/instances/:id", h.deleteInstance)
	r.PATCH("/instances/:id/state", h.transitionInstanceState)
	r.POST("/instances/:id/reconcile", h.reconcileInstanceState)
}

func (h *Handler) listApplications(c *gin.Context) {
	var q ApplicationQuery
	if err := c.ShouldBindQuery(&q); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).ListApplications(q, common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.application_list_failed")
		return
	}
	common.Success(c, resp)
}

func (h *Handler) applicationOptions(c *gin.Context) {
	resp, err := h.svc(c).ListApplicationOptions(common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.application_options_failed")
		return
	}
	common.Success(c, resp)
}

func (h *Handler) createApplication(c *gin.Context) {
	common.SetAuditMetadata(c, "business.applications.audit.create", common.BusinessInsert)
	var req CreateApplicationRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).CreateApplication(req, actor(c), common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.application_create_failed")
		return
	}
	common.Success(c, resp)
}

func (h *Handler) updateApplication(c *gin.Context) {
	common.SetAuditMetadata(c, "business.applications.audit.update", common.BusinessUpdate)
	id, ok := parseID(c)
	if !ok {
		return
	}
	var req UpdateApplicationRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).UpdateApplication(id, req, actor(c), common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.application_update_failed")
		return
	}
	common.Success(c, resp)
}

func (h *Handler) deleteApplication(c *gin.Context) {
	common.SetAuditMetadata(c, "business.applications.audit.delete", common.BusinessDelete)
	id, ok := parseID(c)
	if !ok {
		return
	}
	if err := h.svc(c).DeleteApplication(id, common.GetDataScope(c)); err != nil {
		fail(c, err, "business.service.application_delete_failed")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}

func (h *Handler) transitionInstanceState(c *gin.Context) {
	common.SetAuditMetadata(c, "business.applications.instance.audit.state", common.BusinessUpdate)
	id, ok := parseID(c)
	if !ok {
		return
	}
	var req InstanceStateTransitionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	req.InstanceID = id
	ref, err := h.svc(c).TransitionState(c.Request.Context(), req, actor(c), common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.instance_state_update_failed")
		return
	}
	common.Success(c, ref)
}

func (h *Handler) listServices(c *gin.Context) {
	var q ServiceQuery
	if err := c.ShouldBindQuery(&q); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).ListServices(q, common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.service_list_failed")
		return
	}
	common.Success(c, resp)
}

func (h *Handler) serviceOptions(c *gin.Context) {
	var q struct {
		ApplicationID uint64 `form:"applicationId"`
	}
	if err := c.ShouldBindQuery(&q); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).ListServiceOptions(q.ApplicationID, common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.service_options_failed")
		return
	}
	common.Success(c, resp)
}

func (h *Handler) getService(c *gin.Context) {
	id, ok := parseID(c)
	if !ok {
		return
	}
	response, err := h.svc(c).GetServiceDetail(c.Request.Context(), id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, serviceErrorCode(err), err, "request.failed")
		return
	}
	common.Success(c, response)
}

func (h *Handler) createService(c *gin.Context) {
	common.SetAuditMetadata(c, "business.applications.service.audit.create", common.BusinessInsert)
	var req CreateServiceRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).CreateService(req, actor(c), common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.service_create_failed")
		return
	}
	common.Success(c, resp)
}

func (h *Handler) updateService(c *gin.Context) {
	common.SetAuditMetadata(c, "business.applications.service.audit.update", common.BusinessUpdate)
	id, ok := parseID(c)
	if !ok {
		return
	}
	var req UpdateServiceRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).UpdateServiceWithContext(c.Request.Context(), id, req, actor(c), common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.service_update_failed")
		return
	}
	common.Success(c, resp)
}

func (h *Handler) deleteService(c *gin.Context) {
	common.SetAuditMetadata(c, "business.applications.service.audit.delete", common.BusinessDelete)
	id, ok := parseID(c)
	if !ok {
		return
	}
	if err := h.svc(c).DeleteService(id, common.GetDataScope(c)); err != nil {
		fail(c, err, "business.service.service_delete_failed")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}

func (h *Handler) scopeSummary(c *gin.Context) {
	scopeID, err := strconv.ParseUint(strings.TrimSpace(c.Query("businessScopeId")), 10, 64)
	if err != nil || scopeID == 0 {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	summary, err := h.svc(c).ScopeSummary(c.Request.Context(), scopeID, common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.summary_failed")
		return
	}
	common.Success(c, summary)
}

func (h *Handler) listInstances(c *gin.Context) {
	var q InstanceQuery
	if err := c.ShouldBindQuery(&q); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).ListInstances(q, common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.instance_list_failed")
		return
	}
	common.Success(c, resp)
}

func (h *Handler) getInstance(c *gin.Context) {
	id, ok := parseID(c)
	if !ok {
		return
	}
	ref, err := h.svc(c).GetInstance(c.Request.Context(), id, common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.instance_not_found")
		return
	}
	common.Success(c, ref)
}

func (h *Handler) createInstance(c *gin.Context) {
	common.SetAuditMetadata(c, "business.applications.instance.audit.create", common.BusinessInsert)
	var req CreateInstanceRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	ref, err := h.svc(c).CreateInstance(c.Request.Context(), req, actor(c), common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.instance_create_failed")
		return
	}
	common.Success(c, ref)
}

func (h *Handler) updateInstance(c *gin.Context) {
	common.SetAuditMetadata(c, "business.applications.instance.audit.update", common.BusinessUpdate)
	id, ok := parseID(c)
	if !ok {
		return
	}
	var req UpdateInstanceRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.ExpectedLifecycleVersion == nil || req.CurrentVersion != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).UpdateInstanceWithContext(c.Request.Context(), id, req, actor(c), common.GetDataScope(c))
	if err != nil {
		fail(c, err, "business.service.instance_update_failed")
		return
	}
	common.Success(c, resp)
}

func (h *Handler) deleteInstance(c *gin.Context) {
	common.SetAuditMetadata(c, "business.applications.instance.audit.delete", common.BusinessDelete)
	id, ok := parseID(c)
	if !ok {
		return
	}
	if err := h.svc(c).DeleteInstance(id, common.GetDataScope(c)); err != nil {
		fail(c, err, "business.service.instance_delete_failed")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}

func parseID(c *gin.Context) (uint64, bool) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return 0, false
	}
	return id, true
}

func actor(c *gin.Context) string {
	return strconv.FormatUint(common.GetUserID(c), 10)
}

func serviceErrorCode(err error) int {
	if err == nil {
		return common.CodeError
	}
	switch strings.TrimSpace(err.Error()) {
	case errTargetInvalid,
		errScopeInvalid,
		errEnvironmentInvalid,
		errStateInvalid,
		"business.service.businessScopeRequired",
		"param.invalid",
		msgParamInvalid:
		return common.CodeParamInvalid
	case "permission.denied", "common.forbidden":
		return common.CodeForbidden
	case errApplicationNotFound,
		errServiceNotFound,
		errInstanceNotFound,
		errTargetNotFound,
		"business.service.k8s_target_not_found":
		return common.CodeNotFound
	case errApplicationCodeExist,
		errApplicationInUse,
		errServiceCodeExist,
		errServiceInUse,
		errInstanceInUse,
		"business.service.service_inactive",
		errTargetConflict,
		errStateStale:
		return http.StatusConflict
	default:
		return common.CodeError
	}
}

func fail(c *gin.Context, err error, fallback string) {
	common.FailWithError(c, serviceErrorCode(err), err, fallback)
}
