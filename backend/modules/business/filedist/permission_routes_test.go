package filedist

import (
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// TestFileDistPermissionRoutesCoverEveryRoute pins the fail-closed contract:
// every canonical route the handler mounts has a registered permission binding,
// the registry holds nothing extra, and the legacy alias is still mounted.
func TestFileDistPermissionRoutesCoverEveryRoute(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ensureFileDistProviders(t)
	router := gin.New()
	module := &FileDistModule{db: &gorm.DB{}, handler: NewFileDistHandler(nil, nil)}
	module.RegisterRoutes(router.Group("/api/v1"))

	actualCanonical, aliasRoutes := collectMountedFileDistRoutes(router.Routes())
	if aliasRoutes == 0 {
		t.Fatal("legacy /api/v1/filedist alias routes are not mounted")
	}
	if len(actualCanonical) == 0 {
		t.Fatal("no canonical filedist routes were mounted")
	}

	registered := collectRegisteredFileDistRoutes()
	for route := range actualCanonical {
		if _, ok := registered[route]; !ok {
			t.Fatalf("canonical route %s %s has no registered permission binding", route.Method, route.Path)
		}
	}
	for route := range registered {
		if !actualCanonical[route] {
			t.Fatalf("permission binding %s %s has no mounted route", route.Method, route.Path)
		}
	}
}

func collectMountedFileDistRoutes(routes gin.RoutesInfo) (map[permissionroutes.Route]bool, int) {
	actualCanonical := make(map[permissionroutes.Route]bool)
	aliasRoutes := 0
	for _, route := range routes {
		item := permissionroutes.Route{Method: route.Method, Path: route.Path}
		switch {
		case strings.HasPrefix(route.Path, "/api/v1/filedist"):
			aliasRoutes++
		case strings.HasPrefix(route.Path, fileDistAPIPrefix):
			actualCanonical[item] = true
		}
	}
	return actualCanonical, aliasRoutes
}

func collectRegisteredFileDistRoutes() map[permissionroutes.Route]string {
	registered := make(map[permissionroutes.Route]string)
	for key, routes := range permissionroutes.Snapshot() {
		if !strings.HasPrefix(key, "business:filedist:") {
			continue
		}
		for _, route := range routes {
			registered[route] = key
		}
	}
	return registered
}
