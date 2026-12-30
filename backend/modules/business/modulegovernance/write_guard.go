package modulegovernance

import (
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/gin-gonic/gin"
)

// ErrKeyModuleDisabled is returned when a write request targets a route prefix
// belonging to a module disabled in the current process startup plan.
const ErrKeyModuleDisabled = "business.module_governance.module_disabled"

// DisabledModuleWriteGuard rejects state-changing HTTP methods (POST/PUT/PATCH/
// DELETE and others) under the disabled modules' API route prefixes. Safe
// read methods (GET/HEAD/OPTIONS) pass through. Module governance management
// routes are always excluded so administrators can always re-enable a module.
//
// Prefixes are an immutable startup snapshot, so the guard performs zero
// per-request database queries.
func DisabledModuleWriteGuard(prefixes []string) gin.HandlerFunc {
	normalized := make([]string, 0, len(prefixes))
	seen := map[string]struct{}{}
	const governancePrefix = "/api/v1/business/module-governance"
	for _, raw := range prefixes {
		p := strings.TrimSpace(raw)
		if p == "" {
			continue
		}
		if !strings.HasPrefix(p, "/") {
			p = "/" + p
		}
		p = strings.TrimRight(p, "/")
		if p == "" || p == governancePrefix || strings.HasPrefix(p, governancePrefix+"/") {
			continue
		}
		if _, dup := seen[p]; dup {
			continue
		}
		seen[p] = struct{}{}
		normalized = append(normalized, p)
	}

	return func(c *gin.Context) {
		switch strings.ToUpper(c.Request.Method) {
		case "GET", "HEAD", "OPTIONS":
			c.Next()
			return
		}
		path := c.Request.URL.Path
		for _, prefix := range normalized {
			if path == prefix || strings.HasPrefix(path, prefix+"/") {
				common.SetAuditMetadata(c, "module_governance.module_disabled_write_denied", common.BusinessOther)
				common.Fail(c, common.CodeForbidden, ErrKeyModuleDisabled)
				c.Abort()
				return
			}
		}
		c.Next()
	}
}
