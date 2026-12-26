package recording

import (
	"context"
	"errors"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// HostResolver authorizes a host inside the caller's tenant and DataScope.
type HostResolver interface {
	ResolveRemoteTarget(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*host.RemoteTarget, error)
}

// Handler exposes metadata-only recording history, authorized replay and the
// CMDB-owned recording policy routes on the authenticated CMDB group.
type Handler struct {
	service *Service
	hosts   HostResolver
}

// NewHandler creates the recording HTTP handler over the recording service.
func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// SetHostResolver installs the host visibility gate used by host-scoped
// recording list/detail/replay routes. Without it those routes fail closed.
func (h *Handler) SetHostResolver(resolver HostResolver) {
	if h == nil {
		return
	}
	h.hosts = resolver
}

// RegisterRoutes mounts recording list/detail/replay and policy routes on the
// CMDB group.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/hosts/:id/recordings", h.List)
	r.GET("/hosts/:id/recordings/:recordingId", h.Get)
	r.GET("/hosts/:id/recordings/:recordingId/replay", h.Replay)
	r.GET("/recording/policy", h.GetPolicy)
	r.PUT("/recording/policy", h.UpdatePolicy)
}

func recordingErrorCode(key string) int {
	switch key {
	case keyNotFound, "business.cmdb.host.notFound":
		return common.CodeNotFound
	case keyRecordingOff:
		return common.CodeForbidden
	default:
		return common.CodeError
	}
}

func failRecording(c *gin.Context, err error) {
	key := keyRequestFailed
	if err != nil {
		if mapped := remote.ErrorKey(err); mapped != "" {
			key = mapped
		}
	}
	common.Fail(c, recordingErrorCode(key), key)
}

func recordingIDs(c *gin.Context, needRecordingID bool) (uint64, uint64, bool) {
	hostID, ok := remote.ParsePositiveID(c.Param("id"))
	if !ok {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return 0, 0, false
	}
	if !needRecordingID {
		return hostID, 0, true
	}
	recordingID, ok := remote.ParsePositiveID(c.Param("recordingId"))
	if !ok {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return 0, 0, false
	}
	return hostID, recordingID, true
}

// GetPolicy returns the current tenant's recording policy.
func (h *Handler) GetPolicy(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.recording.policy.view.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	common.Success(c, h.service.Policy(reqCtx, scope.TenantID))
}

// UpdatePolicy persists the current tenant's recording switch and retention.
func (h *Handler) UpdatePolicy(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.recording.policy.update.title", common.BusinessUpdate)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, reqCtx, ok := remote.AuthorizeRequest(c)
	if !ok {
		return
	}
	var req Policy
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
		return
	}
	policy, err := h.service.UpdatePolicy(reqCtx, scope.TenantID, Policy{
		Enabled:       req.Enabled,
		RetentionDays: req.RetentionDays,
	}, strconv.FormatUint(scope.UserID, 10))
	if err != nil {
		failRecording(c, err)
		return
	}
	common.Success(c, policy)
}

// authorizeHost validates the host route parameter, caller identity and the
// host's visibility inside the caller's tenant/DataScope. It fails closed when
// no resolver is installed and returns the resolved owner tenant of the host.
func (h *Handler) authorizeHost(c *gin.Context) (remote.HostRequest, context.Context, uint64, bool) {
	scope, reqCtx, ok := remote.AuthorizeHost(c)
	if !ok {
		return scope, nil, 0, false
	}
	if h.hosts == nil {
		common.Fail(c, common.CodeForbidden, remote.MsgPermissionDenied)
		return scope, nil, 0, false
	}
	target, err := h.hosts.ResolveRemoteTarget(reqCtx, scope.HostID, common.GetDataScope(c))
	if err != nil {
		failRecording(c, err)
		return scope, nil, 0, false
	}
	if target == nil || target.HostID == 0 {
		common.Fail(c, common.CodeNotFound, keyNotFound)
		return scope, nil, 0, false
	}
	tenantID := target.TenantID
	if tenantID == 0 {
		tenantID = scope.TenantID
	}
	return scope, reqCtx, tenantID, true
}

// List returns metadata-only recordings for one authorized host.
func (h *Handler) List(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.recording.list.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	scope, reqCtx, tenantID, ok := h.authorizeHost(c)
	if !ok {
		return
	}
	limit := 50
	if raw := strings.TrimSpace(c.Query("limit")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed <= 0 {
			common.Fail(c, common.CodeParamInvalid, remote.MsgParamInvalid)
			return
		}
		limit = parsed
	}
	resp, err := h.service.List(reqCtx, tenantID, scope.HostID, limit)
	if err != nil {
		failRecording(c, err)
		return
	}
	common.Success(c, resp)
}

// Get returns metadata for one recording.
func (h *Handler) Get(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.recording.view.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	_, reqCtx, tenantID, ok := h.authorizeHost(c)
	if !ok {
		return
	}
	hostID, recordingID, ok := recordingIDs(c, true)
	if !ok {
		return
	}
	resp, err := h.service.Get(reqCtx, tenantID, hostID, recordingID)
	if err != nil {
		failRecording(c, err)
		return
	}
	common.Success(c, resp)
}

// Replay returns decrypted recording content for one authorized host.
func (h *Handler) Replay(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.recording.replay.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, keyRequestFailed)
		return
	}
	_, reqCtx, tenantID, ok := h.authorizeHost(c)
	if !ok {
		return
	}
	hostID, recordingID, ok := recordingIDs(c, true)
	if !ok {
		return
	}
	resp, err := h.service.Replay(reqCtx, tenantID, hostID, recordingID)
	if err != nil {
		failRecording(c, err)
		return
	}
	common.Success(c, resp)
}

// ErrorKey is exposed for tests to assert stable error keys.
func ErrorKey(err error) string {
	if err == nil {
		return ""
	}
	if mapped := remote.ErrorKey(err); mapped != "" {
		return mapped
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return keyNotFound
	}
	return keyRequestFailed
}
