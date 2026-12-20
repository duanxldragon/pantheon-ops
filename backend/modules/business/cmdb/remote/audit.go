package remote

import (
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"

	"github.com/gin-gonic/gin"
)

// SetSafeAuditIdentity records tenant/actor attribution for metadata-only Base
// Audit routes. Routes that are not registered metadata-only ignore the call.
func SetSafeAuditIdentity(c *gin.Context, tenantID, actorID uint64) {
	if c == nil {
		return
	}
	auditpolicy.SetMetadata(c, auditpolicy.SafeMetadata{
		TenantID: tenantID,
		ActorID:  actorID,
	})
}

// SetSafeAuditOutcome records the typed outcome for streaming/WebSocket
// handlers that do not use the common.Success/Fail helpers on their success
// path.
func SetSafeAuditOutcome(c *gin.Context, outcome auditpolicy.Outcome) {
	if c == nil {
		return
	}
	auditpolicy.SetOutcome(c, outcome)
}
