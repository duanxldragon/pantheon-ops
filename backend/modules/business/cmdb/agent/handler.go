package agent

import (
	"context"
	"errors"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// PermissionChecker reports whether the current request holds one permission.
type PermissionChecker func(c *gin.Context, permission string) bool

const permissionHostView = "business:cmdb:host:view"

// Handler exposes Agent management routes on the authenticated CMDB group and
// the independent token-authenticated report route on the /api/v1 root group.
type Handler struct {
	service     *Service
	permissions PermissionChecker
}

// NewHandler creates the Agent HTTP handler over the Agent service.
func NewHandler(service *Service, checkers ...PermissionChecker) *Handler {
	checker := PermissionChecker(remote.AllowsPermission)
	if len(checkers) > 0 && checkers[0] != nil {
		checker = checkers[0]
	}
	return &Handler{service: service, permissions: checker}
}

// RegisterRoutes mounts Agent management routes on the authenticated CMDB group.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/agents", h.List)
	r.POST("/agents", h.Create)
	r.GET("/agents/:id", h.Get)
	r.PUT("/agents/:id", h.Update)
	r.PATCH("/agents/:id/state", h.SetState)
	r.POST("/agents/:id/rotate", h.Rotate)
	r.DELETE("/agents/:id", h.Delete)
}

// RegisterReportRoute mounts the Agent report endpoint on the /api/v1 root
// group outside user session/RBAC routing.
func (h *Handler) RegisterReportRoute(r gin.IRoutes) {
	r.POST("/business/cmdb/agent/report", h.Report)
}

func agentErrorCode(key string) int {
	switch key {
	case keyNotFound, keyHostNotFound:
		return common.CodeNotFound
	case keyUnauthorized:
		return common.CodeUnauthorized
	case keyDisabled, msgPermissionDeny:
		return common.CodeForbidden
	case keyNameRequired, keyNameInvalid, keyNameTooLong, keyNameExists,
		keyHostRequired, keyHostRetired, keyHostBound, keyStatusInvalid,
		keyReportInvalid, msgParamInvalid:
		return common.CodeParamInvalid
	default:
		return common.CodeError
	}
}

func failAgent(c *gin.Context, err error) {
	key := agentErrorKeyOf(err)
	common.Fail(c, agentErrorCode(key), key)
}

func agentErrorKeyOf(err error) string {
	if err == nil {
		return keyRequestFailed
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
	return keyRequestFailed
}

func agentIDParam(c *gin.Context) (uint64, bool) {
	id, ok := remote.ParsePositiveID(c.Param("id"))
	if !ok {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return 0, false
	}
	return id, true
}

func (h *Handler) requirePermission(c *gin.Context, permission string) bool {
	if h == nil || h.permissions == nil || !h.permissions(c, permission) {
		common.Fail(c, common.CodeForbidden, remote.MsgPermissionDenied)
		return false
	}
	return true
}

// List returns current-tenant agents.
func (h *Handler) List(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.agent.list.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	resp, err := h.service.List(reqCtx, scope.TenantID, ListQuery{
		Keyword: c.Query("keyword"),
		Status:  c.Query("status"),
	})
	if err != nil {
		failAgent(c, err)
		return
	}
	common.Success(c, resp)
}

// Get returns one current-tenant agent.
func (h *Handler) Get(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.agent.view.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := agentIDParam(c)
	if !ok {
		return
	}
	resp, err := h.service.Get(reqCtx, scope.TenantID, id)
	if err != nil {
		failAgent(c, err)
		return
	}
	common.Success(c, resp)
}

// Create registers one agent after checking host:view and returns its token once.
func (h *Handler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.agent.create.title", common.BusinessInsert)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	var req Request
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	if !h.requirePermission(c, permissionHostView) {
		return
	}
	resp, err := h.service.Create(reqCtx, scope.TenantID, scope.UserID, req, common.GetDataScope(c))
	if err != nil {
		failAgent(c, err)
		return
	}
	common.Success(c, resp)
}

// Update edits one agent binding without rotating its token.
func (h *Handler) Update(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.agent.update.title", common.BusinessUpdate)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := agentIDParam(c)
	if !ok {
		return
	}
	var req Request
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	if !h.requirePermission(c, permissionHostView) {
		return
	}
	resp, err := h.service.Update(reqCtx, scope.TenantID, scope.UserID, id, req, common.GetDataScope(c))
	if err != nil {
		failAgent(c, err)
		return
	}
	common.Success(c, resp)
}

// SetState enables or disables one agent.
func (h *Handler) SetState(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.agent.state.title", common.BusinessUpdate)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := agentIDParam(c)
	if !ok {
		return
	}
	var req StateRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	resp, err := h.service.SetState(reqCtx, scope.TenantID, scope.UserID, id, req.Status)
	if err != nil {
		failAgent(c, err)
		return
	}
	common.Success(c, resp)
}

// Rotate replaces the agent token and returns the new token once.
func (h *Handler) Rotate(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.agent.rotate.title", common.BusinessUpdate)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := agentIDParam(c)
	if !ok {
		return
	}
	resp, err := h.service.Rotate(reqCtx, scope.TenantID, scope.UserID, id)
	if err != nil {
		failAgent(c, err)
		return
	}
	common.Success(c, resp)
}

// Delete removes one agent; its token stops working immediately.
func (h *Handler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.agent.delete.title", common.BusinessDelete)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := agentIDParam(c)
	if !ok {
		return
	}
	if err := h.service.Delete(reqCtx, scope.TenantID, id); err != nil {
		failAgent(c, err)
		return
	}
	common.Success(c, map[string]interface{}{"deleted": true})
}

func bearerToken(c *gin.Context) string {
	header := strings.TrimSpace(c.GetHeader("Authorization"))
	if len(header) < 7 || !strings.EqualFold(header[:7], "Bearer ") {
		return ""
	}
	return strings.TrimSpace(header[7:])
}

// Report handles the token-authenticated, one-way read-only Agent report.
func (h *Handler) Report(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.agent.report.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	token := bearerToken(c)
	if token == "" {
		common.Fail(c, common.CodeUnauthorized, keyUnauthorized)
		return
	}
	var req ReportPayload
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	resp, err := h.service.Report(c.Request.Context(), token, req, func(tenantID uint64) {
		auditpolicy.SetMetadata(c, auditpolicy.SafeMetadata{TenantID: tenantID, ActorID: 0})
	})
	if err != nil {
		failAgent(c, err)
		return
	}
	common.Success(c, resp)
}
