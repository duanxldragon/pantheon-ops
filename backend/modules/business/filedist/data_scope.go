package filedist

import (
	"net/http"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// FileDist restricted-role contract (UX-07):
//   - all / admin: every row in the tenant (previous behaviour)
//   - self: files and tasks owned by the actor
//   - dept: files and tasks whose dept_id matches the actor's department
//
// Storage configuration stays admin/all only because it exposes host paths and
// credentials. Unsupported modes (dept+children, custom, empty) remain denied so
// this narrower contract cannot silently widen.

type fileDistScopeMode int

const (
	fileDistScopeAll fileDistScopeMode = iota
	fileDistScopeSelf
	fileDistScopeDept
)

// resolveFileDistScope validates the IAM-resolved scope. It never reads scope
// hints from the request.
func resolveFileDistScope(scope *common.DataScopeReq) (fileDistScopeMode, bool) {
	if scope == nil {
		return fileDistScopeAll, false
	}
	mode := strings.TrimSpace(scope.Mode)
	if scope.IsAdmin || mode == common.DataScopeModeAll {
		return fileDistScopeAll, true
	}
	switch mode {
	case common.DataScopeModeSelf:
		return fileDistScopeSelf, scope.UserID != 0
	case common.DataScopeModeDept:
		return fileDistScopeDept, scope.DeptID != 0
	default:
		return fileDistScopeAll, false
	}
}

// requireFileDistScope admits all/admin/self/dept and rejects everything else
// before any handler I/O.
func requireFileDistScope(c *gin.Context) {
	if _, ok := resolveFileDistScope(common.GetDataScope(c)); !ok {
		common.FailWithCode(c, http.StatusForbidden, "permission.denied")
		c.Abort()
		return
	}
	c.Next()
}

// fileDistScopeUnrestricted reports whether the caller may use the legacy
// target-blind create path (all/admin only).
func fileDistScopeUnrestricted(scope *common.DataScopeReq) bool {
	mode, ok := resolveFileDistScope(scope)
	return ok && mode == fileDistScopeAll
}

// requireFileDistStorageAccess keeps storage CRUD on the unrestricted contract.
func requireFileDistStorageAccess(c *gin.Context) {
	scope := common.GetDataScope(c)
	mode, ok := resolveFileDistScope(scope)
	if !ok || mode != fileDistScopeAll {
		common.FailWithCode(c, http.StatusForbidden, "permission.denied")
		c.Abort()
		return
	}
	c.Next()
}

// applyFileScope narrows a file-record query to the caller's visible rows.
func applyFileScope(db *gorm.DB, scope *common.DataScopeReq) *gorm.DB {
	mode, ok := resolveFileDistScope(scope)
	if !ok {
		return db.Where("1 = 0")
	}
	switch mode {
	case fileDistScopeSelf:
		return db.Where("owner_id = ?", scope.UserID)
	case fileDistScopeDept:
		return db.Where("dept_id = ?", scope.DeptID)
	default:
		return db
	}
}

// applyTaskScope mirrors applyFileScope for distribution tasks.
func applyTaskScope(db *gorm.DB, scope *common.DataScopeReq) *gorm.DB {
	mode, ok := resolveFileDistScope(scope)
	if !ok {
		return db.Where("1 = 0")
	}
	switch mode {
	case fileDistScopeSelf:
		return db.Where("owner_id = ?", scope.UserID)
	case fileDistScopeDept:
		return db.Where("dept_id = ?", scope.DeptID)
	default:
		return db
	}
}

// scopesOf returns the first optional scope; nil means the trusted system path
// (background execution) with no extra narrowing.
func scopesOf(scopes []*common.DataScopeReq) *common.DataScopeReq {
	if len(scopes) == 0 {
		return nil
	}
	return scopes[0]
}

// scopedQuery applies ownership only for restricted scopes; the system path and
// all/admin see the tenant-wide query unchanged.
func scopedQuery(db *gorm.DB, scope *common.DataScopeReq, apply func(*gorm.DB, *common.DataScopeReq) *gorm.DB) *gorm.DB {
	if scope == nil {
		return db
	}
	return apply(db, scope)
}
