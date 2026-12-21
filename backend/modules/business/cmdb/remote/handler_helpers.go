package remote

import (
	"context"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const (
	// MsgParamInvalid is the shared parameter validation error key.
	MsgParamInvalid = "common.param_invalid"
	// MsgPermissionDenied is the shared authorization error key.
	MsgPermissionDenied = "permission.denied"
)

// HostRequest is the validated tenant, actor and host scope for a host-scoped
// CMDB route.
type HostRequest struct {
	TenantID uint64
	UserID   uint64
	HostID   uint64
	Context  context.Context
}

// ParsePositiveID parses a positive uint64 route or query identifier.
func ParsePositiveID(raw string) (uint64, bool) {
	id, err := strconv.ParseUint(strings.TrimSpace(raw), 10, 64)
	if err != nil || id == 0 {
		return 0, false
	}
	return id, true
}

// RequestIdentity reads the authenticated tenant and actor injected by Base
// middleware and derives a tenant-carrying request context.
func RequestIdentity(c *gin.Context) (tenantID, userID uint64, ctx context.Context, ok bool) {
	if c == nil {
		return 0, 0, nil, false
	}
	tenantCtx := tenant.FromGin(c)
	actorID := common.GetUserID(c)
	if tenantCtx == nil || actorID == 0 {
		return 0, 0, nil, false
	}
	return tenantCtx.TenantID, actorID, tenantcontext.With(c.Request.Context(), tenantCtx), true
}

// AuthorizeRequest validates caller identity for a host-independent batch
// route and records tenant/actor attribution for metadata-only Base Audit.
func AuthorizeRequest(c *gin.Context) (HostRequest, bool) {
	tenantID, userID, ctx, validIdentity := RequestIdentity(c)
	if !validIdentity {
		common.Fail(c, common.CodeForbidden, MsgPermissionDenied)
		return HostRequest{}, false
	}
	SetSafeAuditIdentity(c, tenantID, userID)
	return HostRequest{
		TenantID: tenantID,
		UserID:   userID,
		Context:  ctx,
	}, true
}

// AuthorizeHost validates the host route parameter and caller identity, then
// records tenant/actor attribution for metadata-only Base Audit. It writes the
// unified error envelope and returns false when validation fails.
func AuthorizeHost(c *gin.Context) (HostRequest, bool) {
	hostID, validHost := ParsePositiveID(c.Param("id"))
	if !validHost {
		common.Fail(c, common.CodeParamInvalid, MsgParamInvalid)
		return HostRequest{}, false
	}
	tenantID, userID, ctx, validIdentity := RequestIdentity(c)
	if !validIdentity {
		common.Fail(c, common.CodeForbidden, MsgPermissionDenied)
		return HostRequest{}, false
	}
	SetSafeAuditIdentity(c, tenantID, userID)
	return HostRequest{
		TenantID: tenantID,
		UserID:   userID,
		HostID:   hostID,
		Context:  ctx,
	}, true
}

// ErrorKey extracts a stable business, validation or remote error key from an
// error without exposing raw transport or provider details.
func ErrorKey(err error) string {
	if err == nil {
		return ""
	}
	if key := remoteaccess.KeyOf(err); key != "" {
		return key
	}
	message := strings.TrimSpace(common.ErrMessage(err))
	if strings.HasPrefix(message, "business.") || strings.HasPrefix(message, "common.") || strings.HasPrefix(message, "permission.") {
		return message
	}
	return ""
}
