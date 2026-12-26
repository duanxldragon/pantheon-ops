package inspection

import (
	"context"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
)

// Handler exposes host inspection run and read APIs. Base route middleware
// performs authentication, tenant resolution, RBAC and DataScope checks before
// handlers run.
type Handler struct {
	service *Service
}

// NewHandler creates the inspection HTTP handler over the service.
func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// RegisterRoutes mounts inspection routes on the CMDB business router group.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.POST("/hosts/:id/inspections", h.Run)
	r.GET("/hosts/:id/inspections/:runId", h.GetRun)
}

func inspectionErrorKey(err error) string {
	key := errorKeyOf(err)
	if key != "" {
		return key
	}
	return "request.failed"
}

func inspectionErrorCode(key string) int {
	switch key {
	case KeyUnsupportedOS, remote.MsgParamInvalid:
		return common.CodeParamInvalid
	case KeyNotFound, "business.cmdb.host.notFound":
		return common.CodeNotFound
	case remote.MsgPermissionDenied:
		return common.CodeForbidden
	default:
		return common.CodeError
	}
}

func failInspection(c *gin.Context, err error) {
	key := inspectionErrorKey(err)
	common.Fail(c, inspectionErrorCode(key), key)
}

func (h *Handler) authorize(c *gin.Context) (remote.HostRequest, context.Context, bool) {
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, "request.failed")
		return remote.HostRequest{}, nil, false
	}
	return remote.AuthorizeHost(c)
}

// Run executes the fixed read-only Linux baseline inspection.
func (h *Handler) Run(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.inspection.run.title", common.BusinessOther)
	scope, reqCtx, ok := h.authorize(c)
	if !ok {
		return
	}
	resp, err := h.service.Run(reqCtx, scope.TenantID, scope.UserID, scope.HostID, common.GetDataScope(c))
	if err != nil {
		failInspection(c, err)
		return
	}
	common.Success(c, resp)
}

// GetRun returns one stored inspection snapshot for the authorized host.
func (h *Handler) GetRun(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.inspection.view.title", common.BusinessOther)
	scope, reqCtx, ok := h.authorize(c)
	if !ok {
		return
	}
	runID, validRun := remote.ParsePositiveID(c.Param("runId"))
	if !validRun {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	resp, err := h.service.GetRun(reqCtx, scope.TenantID, scope.HostID, runID, common.GetDataScope(c))
	if err != nil {
		failInspection(c, err)
		return
	}
	common.Success(c, resp)
}
