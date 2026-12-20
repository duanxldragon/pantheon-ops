package requestlimits

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestRegisterMatchAndValidation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	route := Route{Method: http.MethodPost, Template: "/api/v1/requestlimits-probe/:id/upload"}
	policy := Policy{MaxBodyBytes: 1024, Timeout: 5 * time.Minute}
	if err := Register(route, policy); err != nil {
		t.Fatalf("register: %v", err)
	}
	if err := Register(route, policy); err != nil {
		t.Fatalf("idempotent register: %v", err)
	}
	if err := Register(route, Policy{MaxBodyBytes: 2048, Timeout: 5 * time.Minute}); err == nil {
		t.Fatal("conflicting declaration must fail")
	}

	engine := gin.New()
	engine.GET(route.Template, func(c *gin.Context) {
		if _, ok := Match(c); ok {
			t.Errorf("method mismatch must not match")
		}
		c.Status(http.StatusNoContent)
	})
	engine.POST(route.Template, func(c *gin.Context) {
		got, ok := Match(c)
		if !ok || got != policy {
			t.Errorf("expected policy %+v, got %+v ok=%v", policy, got, ok)
		}
		c.Status(http.StatusNoContent)
	})
	engine.POST("/api/v1/requestlimits-probe/:id/upload/extra", func(c *gin.Context) {
		if _, ok := Match(c); ok {
			t.Errorf("unregistered sibling must not match")
		}
		c.Status(http.StatusNoContent)
	})
	if err := ValidateRoutes(engine.Routes()); err != nil {
		t.Fatalf("validate routes: %v", err)
	}
	for _, req := range []struct {
		method string
		path   string
	}{
		{http.MethodPost, "/api/v1/requestlimits-probe/9/upload"},
		{http.MethodPost, "/api/v1/requestlimits-probe/9/upload/extra"},
		{http.MethodGet, "/api/v1/requestlimits-probe/9/upload"},
	} {
		recorder := httptest.NewRecorder()
		engine.ServeHTTP(recorder, httptest.NewRequest(req.method, req.path, nil))
		if recorder.Code != http.StatusNoContent {
			t.Fatalf("%s %s returned %d", req.method, req.path, recorder.Code)
		}
	}
}

func TestRegisterRejectsAfterSealAndValidateRoutesRejectsMissingRoute(t *testing.T) {
	registry.Lock()
	previousPolicies := registry.policies
	previousSealed := registry.sealed
	registry.policies = make(map[Route]Policy)
	registry.sealed = false
	registry.Unlock()
	t.Cleanup(func() {
		registry.Lock()
		registry.policies = previousPolicies
		registry.sealed = previousSealed
		registry.Unlock()
	})

	route := Route{Method: http.MethodPost, Template: "/api/v1/requestlimits-seal/:id"}
	policy := Policy{MaxBodyBytes: 2048, Timeout: time.Minute}
	if err := Register(route, policy); err != nil {
		t.Fatalf("register before seal: %v", err)
	}
	engine := gin.New()
	if err := ValidateRoutes(engine.Routes()); err == nil {
		t.Fatal("declared route missing from engine must fail validation")
	}
	if err := Seal(); err != nil {
		t.Fatalf("seal: %v", err)
	}
	if err := Register(Route{Method: http.MethodGet, Template: "/api/v1/requestlimits-after-seal"}, Policy{Timeout: time.Second}); err == nil {
		t.Fatal("register after seal must fail")
	}
	if err := Register(route, policy); err == nil {
		t.Fatal("idempotent re-register after seal must fail")
	}
	engine.GET(route.Template, func(c *gin.Context) { c.Status(http.StatusNoContent) })
	if _, ok := Match(&gin.Context{}); ok {
		t.Fatal("empty context must not match a policy")
	}
}

func TestRegisterRejectsInvalidPolicies(t *testing.T) {
	cases := []struct {
		route  Route
		policy Policy
	}{
		{Route{Method: "TRACE", Template: "/api/v1/requestlimits-bad"}, Policy{Timeout: time.Second}},
		{Route{Method: "POST", Template: "api/v1/requestlimits-bad"}, Policy{Timeout: time.Second}},
		{Route{Method: "POST", Template: "/api/v1/requestlimits-bad/*"}, Policy{Timeout: time.Second}},
		{Route{Method: "POST", Template: "/api/v1/requestlimits-bad"}, Policy{}},
		{Route{Method: "POST", Template: "/api/v1/requestlimits-bad"}, Policy{MaxBodyBytes: -1}},
		{Route{Method: "POST", Template: "/api/v1/requestlimits-bad"}, Policy{MaxBodyBytes: MaxBodyBytesLimit + 1}},
		{Route{Method: "POST", Template: "/api/v1/requestlimits-bad"}, Policy{Timeout: MaxTimeoutLimit + time.Second}},
	}
	for _, tc := range cases {
		if err := Register(tc.route, tc.policy); err == nil {
			t.Fatalf("expected invalid policy rejection for %+v %+v", tc.route, tc.policy)
		}
	}
}
