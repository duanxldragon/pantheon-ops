package observability

import (
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
	"github.com/gin-gonic/gin"
)

// TestObservabilityPermissionRoutesCoverAlertNotificationAndTargets pins the
// fail-closed contract for the group-7 routes: every mounted alert, notification
// and target route has a registered permission binding, and the registry holds
// nothing extra.
func TestObservabilityPermissionRoutesCoverAlertNotificationAndTargets(t *testing.T) {
	gin.SetMode(gin.TestMode)
	if err := RegisterQueryPolicies(); err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	group := router.Group(observabilityAPIPrefix)
	NewObservabilityHandler(nil, nil, nil, nil).RegisterLegacyRoutes(group)
	(&ObservabilityModule{}).registerTargetRoutes(group)

	mounted := make(map[permissionroutes.Route]bool)
	for _, route := range router.Routes() {
		mounted[permissionroutes.Route{Method: route.Method, Path: route.Path}] = true
	}
	registered := make(map[permissionroutes.Route]string)
	for key, routes := range permissionroutes.Snapshot() {
		if !strings.HasPrefix(key, "business:observability:") {
			continue
		}
		for _, route := range routes {
			if alertNotificationOrTarget(route.Path) {
				registered[route] = key
			}
		}
	}
	for route := range mounted {
		if _, ok := registered[route]; !ok {
			t.Fatalf("mounted route %s %s has no registered permission binding", route.Method, route.Path)
		}
	}
	for route := range registered {
		if !mounted[route] {
			t.Fatalf("permission binding %s %s has no mounted route", route.Method, route.Path)
		}
	}
}

func alertNotificationOrTarget(path string) bool {
	for _, segment := range []string{"/alert-rules", "/alert-events", "/notification-channels", "/targets", "/monitoring-targets"} {
		if strings.Contains(path, segment) {
			return true
		}
	}
	return false
}
