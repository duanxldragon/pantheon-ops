package command

import (
	"context"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const (
	msgParamInvalid = "common.param_invalid"
	permissionDeny  = "permission.denied"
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

func parseID(value string) (uint64, bool) {
	id, err := strconv.ParseUint(strings.TrimSpace(value), 10, 64)
	if err != nil || id == 0 {
		return 0, false
	}
	return id, true
}

func requestIdentity(c *gin.Context) (tenantID, userID uint64, ctx context.Context, ok bool) {
	tenantCtx := tenant.FromGin(c)
	userID = common.GetUserID(c)
	if tenantCtx == nil || userID == 0 {
		return 0, 0, nil, false
	}
	return tenantCtx.TenantID, userID, tenantcontext.With(c.Request.Context(), tenantCtx), true
}

func commandErrorCode(key string) int {
	switch key {
	case remoteaccess.KeyCommandRequired, remoteaccess.KeyCommandInvalid, remoteaccess.KeyCommandTooLong:
		return common.CodeParamInvalid
	case permissionDeny, remoteaccess.KeyCommandTooMany:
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
	hostID, ok := parseID(c.Param("id"))
	if !ok {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	tenantID, userID, ctx, ok := requestIdentity(c)
	if !ok {
		common.Fail(c, common.CodeForbidden, permissionDeny)
		return
	}
	remote.SetSafeAuditIdentity(c, tenantID, userID)
	var req ExecuteRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service.Execute(ctx, tenantID, userID, hostID, req, common.GetDataScope(c))
	if err != nil {
		failCommandError(c, err)
		return
	}
	common.Success(c, resp)
}
