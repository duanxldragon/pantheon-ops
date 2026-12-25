package history

import (
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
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

func historyErrorKey(err error) string {
	if key := remote.ErrorKey(err); key != "" {
		return key
	}
	if err != nil {
		return "request.failed"
	}
	return ""
}

// List returns recent unified metadata-only operation history for a host.
func (h *Handler) List(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.history.view.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, "request.failed")
		return
	}
	scope, reqCtx, ok := remote.AuthorizeHost(c)
	if !ok {
		return
	}
	limit := defaultHistoryLimit
	if raw := strings.TrimSpace(c.Query("limit")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > maxHistoryLimit {
			common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
			return
		}
		limit = parsed
	}
	category := strings.TrimSpace(c.Query("category"))
	resp, err := h.service.List(reqCtx, scope.HostID, category, limit, common.GetDataScope(c))
	if err != nil {
		key := historyErrorKey(err)
		code := common.CodeError
		switch key {
		case KeyInvalidCategory, remote.MsgParamInvalid:
			code = common.CodeParamInvalid
		case "business.cmdb.host.notFound":
			code = common.CodeNotFound
		case remote.MsgPermissionDenied:
			code = common.CodeForbidden
		}
		common.Fail(c, code, key)
		return
	}
	common.Success(c, resp)
}
