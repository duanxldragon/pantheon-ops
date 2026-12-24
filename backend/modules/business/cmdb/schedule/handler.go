package schedule

import (
	"context"
	"errors"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/script"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// PermissionChecker reports whether the current request holds one permission.
type PermissionChecker func(c *gin.Context, permission string) bool

// Handler exposes tenant schedule center routes on the authenticated,
// tenant/DataScope-scoped CMDB group.
type Handler struct {
	service     *Service
	permissions PermissionChecker
}

// NewHandler creates the schedule HTTP handler over the schedule service.
func NewHandler(service *Service, checkers ...PermissionChecker) *Handler {
	checker := PermissionChecker(remote.AllowsPermission)
	if len(checkers) > 0 && checkers[0] != nil {
		checker = checkers[0]
	}
	return &Handler{service: service, permissions: checker}
}

// RegisterRoutes mounts schedule CRUD, preview, state, run-now and history
// routes on the CMDB router group.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/schedules", h.List)
	r.POST("/schedules/preview", h.Preview)
	r.GET("/schedules/:id", h.Get)
	r.POST("/schedules", h.Create)
	r.PUT("/schedules/:id", h.Update)
	r.DELETE("/schedules/:id", h.Delete)
	r.PATCH("/schedules/:id/state", h.SetState)
	r.POST("/schedules/:id/run", h.RunNow)
	r.GET("/schedules/:id/runs", h.ListRuns)
}

func (h *Handler) allowScriptExecution(c *gin.Context, kind string, builtin bool) bool {
	if !h.permissions(c, script.PermissionScriptView) {
		return false
	}
	switch kind {
	case script.KindCommand:
		return h.permissions(c, script.PermissionHostCommandExec)
	case script.KindInspection:
		if !h.permissions(c, script.PermissionHostInspect) {
			return false
		}
		if builtin {
			return true
		}
		return h.permissions(c, script.PermissionHostCommandExec)
	default:
		return false
	}
}

func scheduleErrorCode(key string) int {
	switch key {
	case keyNotFound, script.KeyNotFound, "business.cmdb.host.notFound":
		return common.CodeNotFound
	case remote.MsgPermissionDenied:
		return common.CodeForbidden
	case keyRequestFailed, "":
		return common.CodeError
	}
	if strings.HasPrefix(key, "business.") || strings.HasPrefix(key, "common.") || strings.HasPrefix(key, "permission.") {
		return common.CodeParamInvalid
	}
	return common.CodeError
}

func failSchedule(c *gin.Context, err error) {
	if key := errorKeyOf(err); key != "" {
		common.Fail(c, scheduleErrorCode(key), key)
		return
	}
	common.Fail(c, common.CodeError, keyRequestFailed)
}

func errorKeyOf(err error) string {
	if err == nil {
		return ""
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return keyNotFound
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return remoteaccess.KeyTimeout
	}
	if errors.Is(err, context.Canceled) {
		return remoteaccess.KeyCancelled
	}
	if key := remote.ErrorKey(err); key != "" {
		return key
	}
	return ""
}

func scheduleIDParam(c *gin.Context) (uint64, bool) {
	id, ok := remote.ParsePositiveID(c.Param("id"))
	if !ok {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return 0, false
	}
	return id, true
}

// List returns current-tenant schedule jobs.
func (h *Handler) List(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.schedule.list.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	resp, err := h.service.List(scope.Context, scope.TenantID, ListQuery{
		Keyword:    c.Query("keyword"),
		Enabled:    c.Query("enabled"),
		ScriptKind: c.Query("scriptKind"),
	})
	if err != nil {
		failSchedule(c, err)
		return
	}
	common.Success(c, resp)
}

// Preview validates a cron expression/timezone and returns next fire times.
func (h *Handler) Preview(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.schedule.preview.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	if _, ok := remote.AuthorizeRequest(c); !ok {
		return
	}
	var req PreviewRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	resp, err := h.service.Preview(c.Request.Context(), req)
	if err != nil {
		failSchedule(c, err)
		return
	}
	common.Success(c, resp)
}

// Get returns one current-tenant schedule job.
func (h *Handler) Get(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.schedule.view.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := scheduleIDParam(c)
	if !ok {
		return
	}
	resp, err := h.service.Get(scope.Context, scope.TenantID, id)
	if err != nil {
		failSchedule(c, err)
		return
	}
	common.Success(c, resp)
}

// Create adds one tenant schedule job after checking script execution rights.
func (h *Handler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.schedule.create.title", common.BusinessInsert)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	var req Request
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	if !h.permissions(c, script.PermissionScriptView) {
		common.Fail(c, common.CodeForbidden, remote.MsgPermissionDenied)
		return
	}
	scriptRow, err := h.service.Script(scope.Context, scope.TenantID, req.ScriptID)
	if err != nil {
		failSchedule(c, err)
		return
	}
	if !h.allowScriptExecution(c, scriptRow.Kind, scriptRow.Builtin) {
		common.Fail(c, common.CodeForbidden, remote.MsgPermissionDenied)
		return
	}
	resp, err := h.service.Create(scope.Context, scope.TenantID, scope.UserID, req, common.GetDataScope(c))
	if err != nil {
		failSchedule(c, err)
		return
	}
	common.Success(c, resp)
}

// Update edits one tenant schedule job after checking script execution rights.
func (h *Handler) Update(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.schedule.update.title", common.BusinessUpdate)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := scheduleIDParam(c)
	if !ok {
		return
	}
	var req Request
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	if !h.permissions(c, script.PermissionScriptView) {
		common.Fail(c, common.CodeForbidden, remote.MsgPermissionDenied)
		return
	}
	scriptRow, err := h.service.Script(scope.Context, scope.TenantID, req.ScriptID)
	if err != nil {
		failSchedule(c, err)
		return
	}
	if !h.allowScriptExecution(c, scriptRow.Kind, scriptRow.Builtin) {
		common.Fail(c, common.CodeForbidden, remote.MsgPermissionDenied)
		return
	}
	resp, err := h.service.Update(scope.Context, scope.TenantID, scope.UserID, id, req, common.GetDataScope(c))
	if err != nil {
		failSchedule(c, err)
		return
	}
	common.Success(c, resp)
}

// Delete removes one tenant schedule job, its lease and run history.
func (h *Handler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.schedule.delete.title", common.BusinessDelete)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := scheduleIDParam(c)
	if !ok {
		return
	}
	if err := h.service.Delete(scope.Context, scope.TenantID, id); err != nil {
		failSchedule(c, err)
		return
	}
	common.Success(c, map[string]interface{}{"deleted": true})
}

// SetState enables or disables automatic scheduling for one job.
func (h *Handler) SetState(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.schedule.state.title", common.BusinessUpdate)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := scheduleIDParam(c)
	if !ok {
		return
	}
	var req StateRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.Enabled == nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	if *req.Enabled {
		job, err := h.service.Get(scope.Context, scope.TenantID, id)
		if err != nil {
			failSchedule(c, err)
			return
		}
		if !h.allowScriptExecution(c, job.ScriptKind, job.ScriptBuiltin) {
			common.Fail(c, common.CodeForbidden, remote.MsgPermissionDenied)
			return
		}
	}
	resp, err := h.service.SetEnabled(scope.Context, scope.TenantID, scope.UserID, id, *req.Enabled)
	if err != nil {
		failSchedule(c, err)
		return
	}
	common.Success(c, resp)
}

// RunNow executes one job immediately and returns metadata-only run history.
func (h *Handler) RunNow(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.schedule.run.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := scheduleIDParam(c)
	if !ok {
		return
	}
	job, err := h.service.Get(scope.Context, scope.TenantID, id)
	if err != nil {
		failSchedule(c, err)
		return
	}
	if !h.allowScriptExecution(c, job.ScriptKind, job.ScriptBuiltin) {
		common.Fail(c, common.CodeForbidden, remote.MsgPermissionDenied)
		return
	}
	resp, err := h.service.RunNow(scope.Context, scope.TenantID, scope.UserID, id, common.GetDataScope(c))
	if err != nil {
		failSchedule(c, err)
		return
	}
	common.Success(c, resp)
}

// ListRuns returns metadata-only execution history for one job.
func (h *Handler) ListRuns(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.schedule.history.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := scheduleIDParam(c)
	if !ok {
		return
	}
	limit := 0
	if raw := strings.TrimSpace(c.Query("limit")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed <= 0 {
			common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
			return
		}
		limit = parsed
	}
	resp, err := h.service.ListRuns(scope.Context, scope.TenantID, id, limit)
	if err != nil {
		failSchedule(c, err)
		return
	}
	common.Success(c, resp)
}
