package history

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

// Handler exposes the unified host operation history API. Base route
// middleware performs authentication, tenant resolution, RBAC and DataScope
// checks before handlers run.
type Handler struct {
	service *Service
}

// NewHandler creates the history HTTP handler over the service.
func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// RegisterRoutes mounts history routes on the CMDB business router group.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/hosts/:id/operations/history", h.List)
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

func historyErrorKey(err error) string {
	if err == nil {
		return ""
	}
	if key := common.ErrMessage(err); strings.HasPrefix(key, "business.") || strings.HasPrefix(key, "common.") || strings.HasPrefix(key, "permission.") {
		return key
	}
	return "request.failed"
}

// List returns recent unified metadata-only operation history for a host.
func (h *Handler) List(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.history.view.title", common.BusinessOther)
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
	limit := defaultHistoryLimit
	if raw := strings.TrimSpace(c.Query("limit")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > maxHistoryLimit {
			common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
			return
		}
		limit = parsed
	}
	category := strings.TrimSpace(c.Query("category"))
	resp, err := h.service.List(ctx, hostID, category, limit, common.GetDataScope(c))
	if err != nil {
		key := historyErrorKey(err)
		code := common.CodeError
		switch key {
		case KeyInvalidCategory, msgParamInvalid:
			code = common.CodeParamInvalid
		case "business.cmdb.host.notFound":
			code = common.CodeNotFound
		case permissionDeny:
			code = common.CodeForbidden
		}
		common.Fail(c, code, key)
		return
	}
	common.Success(c, resp)
}
