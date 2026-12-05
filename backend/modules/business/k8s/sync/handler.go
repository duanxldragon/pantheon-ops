package sync

import (
	"strconv"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const syncMsgParamInvalid = "common.param_invalid"

// SyncHandler exposes Unified Resource Sync Center REST endpoints.
type SyncHandler struct { //nolint:revive // domain-prefixed exported type matching Sync Center module convention
	engine *SyncEngine
}

// NewSyncHandler creates a SyncHandler bound to a SyncEngine.
func NewSyncHandler(engine *SyncEngine) *SyncHandler {
	return &SyncHandler{engine: engine}
}

func (h *SyncHandler) service(c *gin.Context) *SyncEngine {
	return h.engine.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes mounts Sync Center endpoints on the tenant-scoped router group.
func (h *SyncHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/sync/health", h.HealthOverview)

	r.GET("/sync/sources", h.ListSources)
	r.POST("/sync/sources", h.CreateSource)
	r.GET("/sync/sources/:id", h.GetSource)
	r.PUT("/sync/sources/:id", h.UpdateSource)
	r.DELETE("/sync/sources/:id", h.DeleteSource)
	r.POST("/sync/sources/:id/trigger", h.TriggerSync)

	r.GET("/sync/tasks", h.ListTasks)

	r.GET("/sync/resources", h.ListResources)
	r.PUT("/sync/resources/:id/ownership", h.UpdatePlatformOwnership)

	r.GET("/sync/drifts", h.ListDrifts)
	r.POST("/sync/drifts/:id/acknowledge", h.AcknowledgeDrift)
	r.POST("/sync/drifts/:id/resolve", h.ResolveDrift)

	r.GET("/sync/lineage", h.QueryLineage)
}

func syncActor(c *gin.Context) string {
	if c == nil {
		return "system"
	}
	if uid := common.GetUserID(c); uid > 0 {
		return strconv.FormatUint(uid, 10)
	}
	return "system"
}

// HealthOverview returns Sync Center health metrics.
func (h *SyncHandler) HealthOverview(c *gin.Context) {
	resp, err := h.service(c).GetHealthOverview(c.Request.Context())
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.health_failed")
		return
	}
	common.Success(c, resp)
}

// ListSources lists configured sync sources.
func (h *SyncHandler) ListSources(c *gin.Context) {
	page, _ := strconv.Atoi(c.Query("page"))
	pageSize, _ := strconv.Atoi(c.Query("pageSize"))
	items, total, err := h.service(c).ListSources(c.Request.Context(), c.Query("sourceType"), page, pageSize)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.source_list_failed")
		return
	}
	common.Success(c, gin.H{"items": items, "total": total})
}

// CreateSource creates a new sync source.
func (h *SyncHandler) CreateSource(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.sync.audit.source_create", common.BusinessInsert)
	var req UpsertSyncSourceRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, syncMsgParamInvalid)
		return
	}
	src, err := h.service(c).CreateSource(c.Request.Context(), req, syncActor(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.source_create_failed")
		return
	}
	common.Success(c, src)
}

// GetSource retrieves one sync source.
func (h *SyncHandler) GetSource(c *gin.Context) {
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	src, err := h.service(c).GetSource(c.Request.Context(), id)
	if err != nil {
		common.FailWithError(c, common.CodeNotFound, err, "sync.source.not_found")
		return
	}
	common.Success(c, src)
}

// UpdateSource updates a sync source.
func (h *SyncHandler) UpdateSource(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.sync.audit.source_update", common.BusinessUpdate)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	var req UpsertSyncSourceRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, syncMsgParamInvalid)
		return
	}
	src, err := h.service(c).UpdateSource(c.Request.Context(), id, req, syncActor(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.source_update_failed")
		return
	}
	common.Success(c, src)
}

// DeleteSource soft-deletes a sync source.
func (h *SyncHandler) DeleteSource(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.sync.audit.source_delete", common.BusinessDelete)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	if err := h.service(c).DeleteSource(c.Request.Context(), id); err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.source_delete_failed")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}

// TriggerSync manually triggers synchronization for a source under its
// distributed single-cluster/single-source lease.
func (h *SyncHandler) TriggerSync(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.sync.audit.trigger", common.BusinessOther)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	task, err := h.service(c).TriggerSync(c.Request.Context(), id, TriggerManual, syncActor(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.trigger_failed")
		return
	}
	common.Success(c, task)
}

// ListTasks returns sync execution task history.
func (h *SyncHandler) ListTasks(c *gin.Context) {
	sourceID, _ := strconv.ParseUint(c.Query("sourceId"), 10, 64)
	page, _ := strconv.Atoi(c.Query("page"))
	pageSize, _ := strconv.Atoi(c.Query("pageSize"))
	items, total, err := h.service(c).ListTasks(c.Request.Context(), sourceID, c.Query("status"), page, pageSize)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.task_list_failed")
		return
	}
	common.Success(c, gin.H{"items": items, "total": total})
}

// ListResources returns discovered low-frequency skeleton & infra resources.
func (h *SyncHandler) ListResources(c *gin.Context) {
	var q ResourceQuery
	if err := c.ShouldBindQuery(&q); err != nil {
		common.Fail(c, common.CodeParamInvalid, syncMsgParamInvalid)
		return
	}
	items, total, err := h.service(c).ListResources(c.Request.Context(), q)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.resource_list_failed")
		return
	}
	common.Success(c, gin.H{"items": items, "total": total})
}

// UpdatePlatformOwnership updates ONLY platform-authoritative resource fields.
func (h *SyncHandler) UpdatePlatformOwnership(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.sync.audit.ownership_update", common.BusinessUpdate)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	var req UpdatePlatformOwnershipRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, syncMsgParamInvalid)
		return
	}
	row, err := h.service(c).UpdatePlatformOwnership(c.Request.Context(), id, req)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.ownership_update_failed")
		return
	}
	common.Success(c, row)
}

// ListDrifts lists detected drift events.
func (h *SyncHandler) ListDrifts(c *gin.Context) {
	sourceID, _ := strconv.ParseUint(c.Query("sourceId"), 10, 64)
	page, _ := strconv.Atoi(c.Query("page"))
	pageSize, _ := strconv.Atoi(c.Query("pageSize"))
	items, total, err := h.service(c).ListDrifts(c.Request.Context(), sourceID, c.Query("status"), c.Query("severity"), page, pageSize)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.drift_list_failed")
		return
	}
	common.Success(c, gin.H{"items": items, "total": total})
}

// AcknowledgeDrift acknowledges a drift event.
func (h *SyncHandler) AcknowledgeDrift(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.sync.audit.drift_acknowledge", common.BusinessUpdate)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	var body struct {
		Remark string `json:"remark"`
	}
	_ = c.ShouldBindJSON(&body)
	ev, err := h.service(c).AcknowledgeDrift(c.Request.Context(), id, syncActor(c), body.Remark)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.drift_acknowledge_failed")
		return
	}
	common.Success(c, ev)
}

// ResolveDrift marks a drift event resolved.
func (h *SyncHandler) ResolveDrift(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.sync.audit.drift_resolve", common.BusinessUpdate)
	id, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	var body struct {
		Remark string `json:"remark"`
	}
	_ = c.ShouldBindJSON(&body)
	ev, err := h.service(c).ResolveDrift(c.Request.Context(), id, syncActor(c), body.Remark)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.drift_resolve_failed")
		return
	}
	common.Success(c, ev)
}

// QueryLineage returns the `BizScope -> App -> Deployment -> Node -> CMDB VM` graph.
func (h *SyncHandler) QueryLineage(c *gin.Context) {
	var q LineageQuery
	if err := c.ShouldBindQuery(&q); err != nil {
		common.Fail(c, common.CodeParamInvalid, syncMsgParamInvalid)
		return
	}
	resp, err := h.service(c).QueryLineage(c.Request.Context(), q)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "sync.lineage_failed")
		return
	}
	common.Success(c, resp)
}
