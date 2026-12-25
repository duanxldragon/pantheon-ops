package script

import (
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
)

// Additional least-privilege permissions enforced by script execution
// handlers in addition to the route-level binding.
const (
	PermissionScriptView      = "business:cmdb:script:view"
	PermissionHostCommandExec = "business:cmdb:host:command-exec"
	PermissionHostInspect     = "business:cmdb:host:inspect"
)

// PermissionChecker reports whether the current request holds one permission.
type PermissionChecker func(c *gin.Context, permission string) bool

// Handler exposes the CMDB script marketplace and DSL execution routes on the
// authenticated, tenant/DataScope-scoped CMDB group.
type Handler struct {
	service     *Service
	permissions PermissionChecker
}

// NewHandler creates the script HTTP handler over the script service.
func NewHandler(service *Service, checkers ...PermissionChecker) *Handler {
	checker := PermissionChecker(remote.AllowsPermission)
	if len(checkers) > 0 && checkers[0] != nil {
		checker = checkers[0]
	}
	return &Handler{service: service, permissions: checker}
}

func (h *Handler) requirePermissions(c *gin.Context, permissions ...string) bool {
	for _, permission := range permissions {
		if !h.permissions(c, permission) {
			common.Fail(c, common.CodeForbidden, remote.MsgPermissionDenied)
			return false
		}
	}
	return true
}

// RegisterRoutes mounts script marketplace and host script execution routes.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/scripts", h.List)
	r.GET("/scripts/:id", h.Get)
	r.POST("/scripts", h.Create)
	r.PUT("/scripts/:id", h.Update)
	r.DELETE("/scripts/:id", h.Delete)
	r.POST("/hosts/:id/scripts/commands/:scriptId", h.RunCommand)
	r.POST("/hosts/:id/scripts/inspections/:scriptId", h.RunInspection)
}

func scriptErrorKey(err error) string {
	if key := remote.ErrorKey(err); key != "" {
		return key
	}
	return KeyRequestFailed
}

func scriptErrorCode(key string) int {
	switch key {
	case KeyKeyRequired, KeyKeyInvalid, KeyNameRequired, KeyNameTooLong, KeyDescriptionTooLong,
		KeyKindInvalid, KeyKeyImmutable, KeyKindImmutable, KeyBodyRequired, KeyBodyTooLong, KeyBodyInvalid, KeyParametersInvalid,
		KeyChecksInvalid, KeyTimeoutInvalid, KeyStatusInvalid, KeyBuiltinReadonly, KeyDisabled,
		KeyKindMismatch, KeyParamRequired, KeyParamInvalid, KeyParamType, KeyParamRange,
		KeyRenderedTooLong, "business.cmdb.inspection.invalidCustom",
		inspection.KeyUnsupportedOS, KeyKeyExists, remote.MsgParamInvalid:
		return common.CodeParamInvalid
	case KeyNotFound, "business.cmdb.host.notFound":
		return common.CodeNotFound
	case remote.MsgPermissionDenied:
		return common.CodeForbidden
	default:
		return common.CodeError
	}
}

func failScript(c *gin.Context, err error) {
	key := scriptErrorKey(err)
	common.Fail(c, scriptErrorCode(key), key)
}

func scriptIDParam(c *gin.Context) (uint64, bool) {
	id, ok := remote.ParsePositiveID(c.Param("scriptId"))
	if !ok {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return 0, false
	}
	return id, true
}

// List returns built-in and current-tenant marketplace scripts.
func (h *Handler) List(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.script.list.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, KeyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	resp, err := h.service.List(reqCtx, scope.TenantID, ListQuery{
		Keyword: c.Query("keyword"),
		Kind:    c.Query("kind"),
		Status:  c.Query("status"),
	})
	if err != nil {
		failScript(c, err)
		return
	}
	common.Success(c, resp)
}

// Get returns one visible script.
func (h *Handler) Get(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.script.view.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, KeyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := remote.ParsePositiveID(c.Param("id"))
	if !ok {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	resp, err := h.service.Get(reqCtx, scope.TenantID, id)
	if err != nil {
		failScript(c, err)
		return
	}
	common.Success(c, resp)
}

// Create adds one tenant-owned marketplace script.
func (h *Handler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.script.create.title", common.BusinessInsert)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, KeyRequestFailed)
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
	resp, err := h.service.Create(reqCtx, scope.TenantID, scope.UserID, req)
	if err != nil {
		failScript(c, err)
		return
	}
	common.Success(c, resp)
}

// Update edits one tenant-owned script.
func (h *Handler) Update(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.script.update.title", common.BusinessUpdate)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, KeyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := remote.ParsePositiveID(c.Param("id"))
	if !ok {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	var req Request
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	resp, err := h.service.Update(reqCtx, scope.TenantID, scope.UserID, id, req)
	if err != nil {
		failScript(c, err)
		return
	}
	common.Success(c, resp)
}

// Delete removes one tenant-owned script.
func (h *Handler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.script.delete.title", common.BusinessDelete)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, KeyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	id, ok := remote.ParsePositiveID(c.Param("id"))
	if !ok {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	if err := h.service.Delete(reqCtx, scope.TenantID, id); err != nil {
		failScript(c, err)
		return
	}
	common.Success(c, map[string]interface{}{"deleted": true})
}

func bindScriptRun(c *gin.Context) (RunScriptRequest, bool) {
	var req RunScriptRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return RunScriptRequest{}, false
	}
	return req, true
}

// RunCommand renders and executes one command script on an authorized host.
func (h *Handler) RunCommand(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.script.run.command.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, KeyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeHost(c)
	if !ok {
		return
	}
	if !h.requirePermissions(c, PermissionScriptView, PermissionHostCommandExec) {
		return
	}
	scriptID, ok := scriptIDParam(c)
	if !ok {
		return
	}
	req, ok := bindScriptRun(c)
	if !ok {
		return
	}
	resp, err := h.service.RunCommand(reqCtx, scope.TenantID, scope.UserID, scope.HostID, scriptID, req.Params, common.GetDataScope(c))
	if err != nil {
		failScript(c, err)
		return
	}
	common.Success(c, resp)
}

// RunInspection renders and executes one inspection DSL script on an
// authorized host.
func (h *Handler) RunInspection(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.script.run.inspection.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, KeyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeHost(c)
	if !ok {
		return
	}
	if !h.requirePermissions(c, PermissionScriptView, PermissionHostInspect) {
		return
	}
	scriptID, ok := scriptIDParam(c)
	if !ok {
		return
	}
	scriptRow, err := h.service.Get(reqCtx, scope.TenantID, scriptID)
	if err != nil {
		failScript(c, err)
		return
	}
	// Built-in read-only inspection scripts only run fixed safe checks; tenant
	// authored inspection DSL checks contain arbitrary commands and therefore
	// also require the command-execution permission.
	if !scriptRow.Builtin && !h.permissions(c, PermissionHostCommandExec) {
		common.Fail(c, common.CodeForbidden, remote.MsgPermissionDenied)
		return
	}
	req, ok := bindScriptRun(c)
	if !ok {
		return
	}
	resp, err := h.service.RunInspection(reqCtx, scope.TenantID, scope.UserID, scope.HostID, scriptID, req.Params, common.GetDataScope(c))
	if err != nil {
		failScript(c, err)
		return
	}
	common.Success(c, resp)
}
