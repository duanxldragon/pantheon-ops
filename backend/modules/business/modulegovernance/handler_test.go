package modulegovernance

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
	"github.com/duanxldragon/pantheon-base/backend/pkg/requestlimits"
	"github.com/gin-gonic/gin"
)

func TestGovernanceRoutesBindPermissionsAuditAndLimits(t *testing.T) {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	group := engine.Group("/api/v1/business/module-governance")
	NewHandler(nil).RegisterRoutes(group)

	if err := RegisterPermissionRoutes(); err != nil {
		t.Fatalf("register permission routes: %v", err)
	}
	if err := RegisterAuditRoutes(); err != nil {
		t.Fatalf("register audit routes: %v", err)
	}
	if err := RegisterRequestLimits(); err != nil {
		t.Fatalf("register request limits: %v", err)
	}
	routes := engine.Routes()
	if err := auditpolicy.ValidateRoutes(routes); err != nil {
		t.Fatalf("audit validate routes: %v", err)
	}
	if err := requestlimits.ValidateRoutes(routes); err != nil {
		t.Fatalf("request limits validate routes: %v", err)
	}

	actual := map[permissionroutes.Route]bool{}
	for _, route := range routes {
		actual[permissionroutes.Route{Method: route.Method, Path: route.Path}] = true
	}
	expected := map[string][]permissionroutes.Route{
		permView:      {{Method: "GET", Path: modulesRoutePath}, {Method: "GET", Path: integrationsRoutePath}},
		permModuleUpd: {{Method: "PUT", Path: moduleStateRoutePath}},
		permIntegUpd:  {{Method: "PUT", Path: integrationRoutePath}},
		permDiagnose:  {{Method: "GET", Path: diagnosticsRoutePath}},
	}
	for key, want := range expected {
		got := permissionroutes.Lookup(key)
		if len(got) != len(want) {
			t.Fatalf("%s policies = %+v, want %+v", key, got, want)
		}
		for _, route := range got {
			if !actual[route] {
				t.Fatalf("%s binds a route not registered: %+v", key, route)
			}
		}
	}
	// No route is left unbound.
	bound := map[permissionroutes.Route]bool{}
	for _, routes := range expected {
		for _, r := range routes {
			bound[r] = true
		}
	}
	for route := range actual {
		if !bound[route] {
			t.Fatalf("route %+v has no permission binding", route)
		}
	}
}

func TestGovernanceHandlerPermissionDenied(t *testing.T) {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.GET("/modules", func(c *gin.Context) {
		NewHandler(nil, func(*gin.Context, string) bool { return false }).ListModules(c)
	})
	req := httptest.NewRequest(http.MethodGet, "/modules", nil)
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	if !strings.Contains(rec.Body.String(), `"code":403`) || !strings.Contains(rec.Body.String(), "permission.denied") {
		t.Fatalf("expected 403 permission.denied envelope, got %d body=%s", rec.Code, rec.Body.String())
	}
}

func TestGovernanceHandlerRejectsInvalidState(t *testing.T) {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.PUT("/modules/:id/state", func(c *gin.Context) {
		NewHandler(nil, func(*gin.Context, string) bool { return true }).SetModuleState(c)
	})
	req := httptest.NewRequest(http.MethodPut, "/modules/business.cmdb/state", strings.NewReader(`{"desiredState":"bogus"}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	if !strings.Contains(rec.Body.String(), `"code":403`) && !strings.Contains(rec.Body.String(), `"code":400`) {
		t.Fatalf("unexpected envelope: status=%d body=%s", rec.Code, rec.Body.String())
	}
}
