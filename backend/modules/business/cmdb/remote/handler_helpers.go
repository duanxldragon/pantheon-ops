package remote

import (
	"context"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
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
// CMDB route. The request-scoped context is returned separately so the caller
// can pass it as a parameter instead of storing it in the struct.
type HostRequest struct {
	TenantID uint64
	UserID   uint64
	HostID   uint64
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
func AuthorizeRequest(c *gin.Context) (HostRequest, context.Context, bool) {
	tenantID, userID, ctx, validIdentity := RequestIdentity(c)
	if !validIdentity {
		common.Fail(c, common.CodeForbidden, MsgPermissionDenied)
		return HostRequest{}, nil, false
	}
	SetSafeAuditIdentity(c, tenantID, userID)
	return HostRequest{
		TenantID: tenantID,
		UserID:   userID,
	}, ctx, true
}

// AuthorizeHost validates the host route parameter and caller identity, then
// records tenant/actor attribution for metadata-only Base Audit. It writes the
// unified error envelope and returns false when validation fails.
func AuthorizeHost(c *gin.Context) (HostRequest, context.Context, bool) {
	hostID, validHost := ParsePositiveID(c.Param("id"))
	if !validHost {
		common.Fail(c, common.CodeParamInvalid, MsgParamInvalid)
		return HostRequest{}, nil, false
	}
	tenantID, userID, ctx, validIdentity := RequestIdentity(c)
	if !validIdentity {
		common.Fail(c, common.CodeForbidden, MsgPermissionDenied)
		return HostRequest{}, nil, false
	}
	SetSafeAuditIdentity(c, tenantID, userID)
	return HostRequest{
		TenantID: tenantID,
		UserID:   userID,
		HostID:   hostID,
	}, ctx, true
}

// AllowsPermission reports whether the current request's authenticated role
// set holds any Casbin API policy generated for the given business permission
// key. It is used by business handlers that must enforce an additional
// least-privilege permission beyond the route-level binding.
func AllowsPermission(c *gin.Context, permissionKey string) bool {
	if c == nil || database.Enforcer == nil {
		return false
	}
	routes := permissionroutes.Lookup(permissionKey)
	if len(routes) == 0 {
		return false
	}
	roleKeys := common.GetRoleKeys(c)
	if len(roleKeys) == 0 {
		roleKeys = []string{"guest"}
	}
	tenantCtx := tenant.FromGin(c)
	for _, roleKey := range roleKeys {
		for _, subject := range tenant.CasbinDomainPolicySubjects(roleKey, tenantCtx) {
			for _, route := range routes {
				allowed, err := database.Enforcer.Enforce(subject, route.Path, route.Method)
				if err == nil && allowed {
					return true
				}
			}
		}
	}
	return false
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
