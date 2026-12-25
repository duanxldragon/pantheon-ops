package webshell

import (
	"context"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

const (
	msgParamInvalid  = "common.param_invalid"
	msgRequestFailed = "request.failed"
	permissionDeny   = "permission.denied"
)

var wsUpgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	CheckOrigin:     remoteaccess.OriginAllowed,
}

// Handler exposes CMDB WebShell REST session creation and one-time WebSocket
// attach endpoints. Base route middlewares perform authentication, tenant
// resolution, RBAC permission checks and DataScope binding before these run.
type Handler struct {
	service      *Service
	policyForGin func(*gin.Context) RecordingPolicy
}

// NewHandler creates the WebShell HTTP handler over the service.
func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// SetRecordingPolicyResolver installs the per-request recording policy resolver
// (typically the recording package's setting-backed resolver). Passing nil
// disables request-level policy resolution and keeps the service default.
func (h *Handler) SetRecordingPolicyResolver(resolver func(*gin.Context) RecordingPolicy) {
	if h == nil {
		return
	}
	h.policyForGin = resolver
}

// RegisterRoutes mounts WebShell routes on the CMDB business router group.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.POST("/hosts/:id/webshell/sessions", h.CreateSession)
	r.GET("/hosts/:id/webshell/sessions/:sessionId/ws", h.AttachSession)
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

func validSessionID(value string) bool {
	if len(value) < 16 || len(value) > 64 {
		return false
	}
	for i := 0; i < len(value); i++ {
		b := value[i]
		if (b < '0' || b > '9') && (b < 'a' || b > 'f') {
			return false
		}
	}
	return true
}

func webshellErrorKey(err error) string {
	if err == nil {
		return ""
	}
	if key := KeyOf(err); key != "" {
		return key
	}
	return messageKey(err)
}

func webshellErrorCode(key string) int {
	switch key {
	case KeyOriginDenied, KeySessionUsed, KeySessionExpired, KeyTooManySessions,
		remoteaccess.KeyFilePathEscape, remoteaccess.KeyFileSymlinkForbidden,
		remoteaccess.KeyFilePermissionDenied, remoteaccess.KeyFileBusy:
		return common.CodeForbidden
	case KeyProtocolInvalid, remoteaccess.KeyFileInvalidPath:
		return common.CodeParamInvalid
	case KeySessionNotFound, "business.cmdb.host.notFound", remoteaccess.KeyFileNotFound:
		return common.CodeNotFound
	default:
		return common.CodeError
	}
}

func failWebshell(c *gin.Context, err error, fallback string) {
	key := webshellErrorKey(err)
	if key == "" {
		key = fallback
	}
	common.Fail(c, webshellErrorCode(key), key)
}

func (h *Handler) recordingRequestContext(ctx context.Context, c *gin.Context) context.Context {
	if h == nil || h.policyForGin == nil {
		return ctx
	}
	return WithRecordingPolicy(ctx, h.policyForGin(c))
}

// CreateSession creates one pending WebShell session bound to the caller,
// tenant and authorized host. The SSH PTY is opened before returning so
// credential/host-key failures surface synchronously.
func (h *Handler) CreateSession(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.webshell.create.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, msgRequestFailed)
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
	ctx = h.recordingRequestContext(ctx, c)
	resp, err := h.service.CreateSession(ctx, tenantID, userID, hostID, common.GetDataScope(c))
	if err != nil {
		failWebshell(c, err, msgRequestFailed)
		return
	}
	common.Success(c, resp)
}

// AttachSession upgrades a one-time WebSocket handshake for a pending session
// after re-checking authentication/tenant binding, host authorization, Origin
// and session ownership. The handshake response uses the unified error
// envelope before upgrade; after upgrade the bridge uses protocol controls.
func (h *Handler) AttachSession(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.webshell.attach.title", common.BusinessOther)
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, msgRequestFailed)
		return
	}
	hostID, ok := parseID(c.Param("id"))
	if !ok {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	sessionID := strings.TrimSpace(c.Param("sessionId"))
	if !validSessionID(sessionID) {
		common.Fail(c, common.CodeNotFound, KeySessionNotFound)
		return
	}
	tenantID, userID, ctx, ok := requestIdentity(c)
	if !ok {
		common.Fail(c, common.CodeForbidden, permissionDeny)
		return
	}
	remote.SetSafeAuditIdentity(c, tenantID, userID)
	reject := func(key string) {
		h.service.RecordAttachRejected(tenantID, hostID, userID, sessionID, key)
		common.Fail(c, webshellErrorCode(key), key)
	}
	if !remoteaccess.OriginAllowed(c.Request) {
		reject(KeyOriginDenied)
		return
	}
	handle, err := h.service.PrepareAttach(ctx, tenantID, userID, hostID, sessionID, common.GetDataScope(c))
	if err != nil {
		key := webshellErrorKey(err)
		if key == "" {
			key = msgRequestFailed
		}
		reject(key)
		return
	}
	conn, err := wsUpgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		remote.SetSafeAuditOutcome(c, auditpolicy.OutcomeDenied)
		h.service.CancelSession(sessionID, "attach_failed")
		return
	}
	if !h.service.MarkAttached(sessionID) {
		remote.SetSafeAuditOutcome(c, auditpolicy.OutcomeDenied)
		writer := &wsWriter{conn: conn, writeWait: 2 * time.Second}
		_ = writer.writeJSON(serverControl{Type: "error", Code: KeySessionExpired})
		writer.writeClose(websocket.ClosePolicyViolation, KeySessionExpired)
		_ = conn.Close()
		h.service.CancelSession(sessionID, "attach_failed")
		return
	}
	h.bridge(conn, handle, h.service.limits)
	remote.SetSafeAuditOutcome(c, auditpolicy.OutcomeSuccess)
}
