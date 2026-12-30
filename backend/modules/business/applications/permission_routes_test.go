package applications

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"

	"github.com/gin-gonic/gin"
)

// TestServiceEveryRouteHasAPermission is the fail-closed gate for the module.
// The tenant group denies an unbound route to non-admins, so a new handler that
// forgets its binding would silently disappear for every non-admin role. This
// test fails instead.
func TestServiceEveryRouteHasAPermission(t *testing.T) {
	manager := setupServiceTestDB(t)
	startup := gin.New()
	ensureBusinessProviders(t)
	ensureBusinessRDB(t)
	InitApplicationsModule(startup.Group("/api/v1"), manager.db, Dependencies{
		BizScopeReader: manager.bizScope, CMDBReader: manager.cmdbReader, K8sReader: manager.k8sReader,
	})

	bound := map[permissionroutes.Route]string{}
	for _, permission := range []string{
		"business:service:list",
		"business:service:view",
		"business:service:create",
		"business:service:update",
		"business:service:delete",
	} {
		routes := permissionroutes.Lookup(permission)
		if len(routes) == 0 {
			t.Fatalf("permission %s has no route binding", permission)
		}
		for _, route := range routes {
			bound[route] = permission
		}
	}

	for _, route := range startup.Routes() {
		key := permissionroutes.Route{Method: route.Method, Path: route.Path}
		if _, ok := bound[key]; !ok {
			t.Errorf("route %s %s has no permission binding; the fail-closed group would deny it", route.Method, route.Path)
		}
	}
}
