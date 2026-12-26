package batch

import (
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
)

// Handler exposes bounded batch command and batch inspection routes on the
// authenticated, tenant/DataScope-scoped CMDB group. Base route middleware
// enforces command-exec/inspect permissions before handlers run.
type Handler struct {
	service *Service
}

// NewHandler creates the batch HTTP handler over the batch service.
func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// RegisterRoutes mounts batch routes on the CMDB business router group.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.POST("/hosts/batch/commands", h.ExecuteCommands)
	r.POST("/hosts/batch/inspections", h.RunInspections)
}

func batchErrorCode(key string) int {
	switch key {
	case KeyHostsRequired, KeyTooManyHosts, KeyInvalidHost,
		remote.MsgParamInvalid,
		remoteaccess.KeyCommandRequired, remoteaccess.KeyCommandInvalid,
		remoteaccess.KeyCommandTooLong, remoteaccess.KeyCommandTooMany:
		return common.CodeParamInvalid
	case remote.MsgPermissionDenied:
		return common.CodeForbidden
	case "business.cmdb.host.notFound":
		return common.CodeNotFound
	default:
		return common.CodeError
	}
}

func failBatchError(c *gin.Context, err error) {
	key := remote.ErrorKey(err)
	if key == "" {
		key = KeyRequestFailed
	}
	common.Fail(c, batchErrorCode(key), key)
}

// ExecuteCommands runs one bounded command across the selected hosts.
func (h *Handler) ExecuteCommands(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.batch.command.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, KeyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	var req CommandRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	resp, err := h.service.ExecuteCommands(reqCtx, scope.TenantID, scope.UserID, req, common.GetDataScope(c))
	if err != nil {
		failBatchError(c, err)
		return
	}
	common.Success(c, resp)
}

// RunInspections runs the fixed read-only baseline across the selected hosts.
func (h *Handler) RunInspections(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.batch.inspect.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, KeyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	var req InspectionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	resp, err := h.service.RunInspections(reqCtx, scope.TenantID, scope.UserID, req, common.GetDataScope(c))
	if err != nil {
		failBatchError(c, err)
		return
	}
	common.Success(c, resp)
}
