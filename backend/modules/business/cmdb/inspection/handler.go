package inspection

import (
	"context"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const (
	msgParamInvalid = "common.param_invalid"
	permissionDeny  = "permission.denied"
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

func inspectionErrorKey(err error) string {
	key := errorKeyOf(err)
	if key != "" {
		return key
	}
	return "request.failed"
}

func inspectionErrorCode(key string) int {
	switch key {
	case KeyUnsupportedOS, msgParamInvalid:
		return common.CodeParamInvalid
	case KeyNotFound, "business.cmdb.host.notFound":
		return common.CodeNotFound
	case permissionDeny:
		return common.CodeForbidden
	default:
		return common.CodeError
	}
}

func failInspection(c *gin.Context, err error) {
	key := inspectionErrorKey(err)
	common.Fail(c, inspectionErrorCode(key), key)
}

func (h *Handler) identity(c *gin.Context) (tenantID, userID, hostID uint64, ctx context.Context, ok bool) {
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, "request.failed")
		return 0, 0, 0, nil, false
	}
	hostID, hostOK := parseID(c.Param("id"))
	if !hostOK {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return 0, 0, 0, nil, false
	}
	tenantID, userID, ctx, ok = requestIdentity(c)
	if !ok {
		common.Fail(c, common.CodeForbidden, permissionDeny)
		return 0, 0, 0, nil, false
	}
	return tenantID, userID, hostID, ctx, true
}

// Run executes the fixed read-only Linux baseline inspection.
func (h *Handler) Run(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.inspection.run.title", common.BusinessOther)
	tenantID, userID, hostID, ctx, ok := h.identity(c)
	if !ok {
		return
	}
	remote.SetSafeAuditIdentity(c, tenantID, userID)
	resp, err := h.service.Run(ctx, tenantID, userID, hostID, common.GetDataScope(c))
	if err != nil {
		failInspection(c, err)
		return
	}
	common.Success(c, resp)
}

// GetRun returns one stored inspection snapshot for the authorized host.
func (h *Handler) GetRun(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.inspection.view.title", common.BusinessOther)
	tenantID, userID, hostID, ctx, ok := h.identity(c)
	if !ok {
		return
	}
	remote.SetSafeAuditIdentity(c, tenantID, userID)
	runID, validRun := parseID(c.Param("runId"))
	if !validRun {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service.GetRun(ctx, tenantID, hostID, runID, common.GetDataScope(c))
	if err != nil {
		failInspection(c, err)
		return
	}
	common.Success(c, resp)
}
