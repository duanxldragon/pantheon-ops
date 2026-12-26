package command

import (
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
)

// Handler exposes the single-host command execution API. Base route
// middleware performs authentication, tenant resolution, RBAC and DataScope
// checks before handlers run.
type Handler struct {
	service *Service
}

// NewHandler creates the command HTTP handler over the service.
func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// RegisterRoutes mounts command routes on the CMDB business router group.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.POST("/hosts/:id/commands", h.Execute)
}

func commandErrorCode(key string) int {
	switch key {
	case remoteaccess.KeyCommandRequired, remoteaccess.KeyCommandInvalid, remoteaccess.KeyCommandTooLong:
		return common.CodeParamInvalid
	case remote.MsgPermissionDenied, remoteaccess.KeyCommandTooMany:
		return common.CodeForbidden
	case "business.cmdb.host.notFound":
		return common.CodeNotFound
	default:
		return common.CodeError
	}
}

func failCommandError(c *gin.Context, err error) {
	key := commandErrorKey(err)
	if key == "" {
		key = "request.failed"
	}
	common.Fail(c, commandErrorCode(key), key)
}

// Execute runs one bounded command on the authorized host and returns its
// transient output. Metadata-only Base Audit protects the request body from
// the legacy audit middleware.
func (h *Handler) Execute(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.command.execute.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, "request.failed")
		return
	}
	scope, reqCtx, ok := remote.AuthorizeHost(c)
	if !ok {
		return
	}
	var req ExecuteRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	resp, err := h.service.Execute(reqCtx, scope.TenantID, scope.UserID, scope.HostID, req, common.GetDataScope(c))
	if err != nil {
		failCommandError(c, err)
		return
	}
	common.Success(c, resp)
}
