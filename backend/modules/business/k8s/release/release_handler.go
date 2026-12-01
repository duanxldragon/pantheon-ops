package release

import (
	"errors"
	"io"
	"strconv"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const msgParamInvalid = "common.param_invalid"

// codeConflict is the business code for a stale-resource-version retry. The
// shared envelope defines no conflict constant, so the release handler maps
// common.ErrConflict to HTTP-style 409 locally.
const codeConflict = 409

// ReleaseHandler exposes Kubernetes release HTTP endpoints.
//
//nolint:revive // retained as the public handler name for this package.
type ReleaseHandler struct {
	svc *ReleaseService
}

// NewReleaseHandler creates the Kubernetes release HTTP handler.
func NewReleaseHandler(svc *ReleaseService) *ReleaseHandler {
	return &ReleaseHandler{svc: svc}
}

// serviceFor binds the request tenant to the release service.
func (h *ReleaseHandler) serviceFor(c *gin.Context) *ReleaseService {
	return h.svc.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes registers release endpoints.
func (h *ReleaseHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/releases", h.List)
	r.POST("/releases/preview", h.Preview)
	r.POST("/releases", h.Create)
	r.POST("/releases/:id/rollback", h.Rollback)
	r.POST("/releases/:id/reconcile", h.Reconcile)
}

// List handles release listing.
func (h *ReleaseHandler) List(c *gin.Context) {
	var query ReleaseListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.serviceFor(c).List(query, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.release.list_failed")
		return
	}
	common.Success(c, resp)
}

// Preview observes the live workload and returns the intent evidence without
// applying anything.
func (h *ReleaseHandler) Preview(c *gin.Context) {
	var req CreateReleaseRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	preview, err := h.serviceFor(c).PreviewRelease(c.Request.Context(), req, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, releaseErrorCode(err), err, "k8s.release.preview_failed")
		return
	}
	common.Success(c, preview)
}

// Create handles release creation.
func (h *ReleaseHandler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.release.audit.create", common.BusinessUpdate)

	var req CreateReleaseRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	resp, err := h.serviceFor(c).Create(req, createdBy, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, releaseErrorCode(err), err, "k8s.release.create_failed")
		return
	}
	common.Success(c, resp)
}

// Rollback handles release rollback.
func (h *ReleaseHandler) Rollback(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.release.audit.rollback", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req RollbackReleaseRequest
	if err := c.ShouldBindJSON(&req); err != nil && !errors.Is(err, io.EOF) {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	resp, err := h.serviceFor(c).Rollback(id, req, createdBy, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, releaseErrorCode(err), err, "k8s.release.rollback_failed")
		return
	}
	common.Success(c, resp)
}

// Reconcile handles release observation reconciliation.
func (h *ReleaseHandler) Reconcile(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.release.audit.reconcile", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.serviceFor(c).Reconcile(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, releaseErrorCode(err), err, "k8s.release.reconcile_failed")
		return
	}
	common.Success(c, resp)
}

// releaseErrorCode maps a stale-resource-version conflict (common.ErrConflict)
// to code 409 so callers retry with a fresh resourceVersion; every other
// provider failure stays generic code 500 under the same message key.
func releaseErrorCode(err error) int {
	if errors.Is(err, common.ErrConflict) || errors.Is(err, errReleasePreviewStale) {
		return codeConflict
	}
	return common.CodeError
}
