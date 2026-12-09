package k8s

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/casbin/casbin/v2"
	"github.com/casbin/casbin/v2/model"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts/businessauth"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

var k8sProvidersOnce sync.Once

// ensureK8sBusinessProviders supplies the sealed tenant providers and a
// non-dialled Redis client that the fail-closed tenant group requires. Route
// enumeration never issues a request, so the client is never contacted.
func ensureK8sBusinessProviders(t *testing.T) {
	t.Helper()
	k8sProvidersOnce.Do(func() {
		if err := contracts.RegisterBusinessTenantModeReader(k8sTestMode{}); err != nil {
			t.Fatalf("register tenant mode reader: %v", err)
		}
		if err := contracts.RegisterBusinessAuthorizationReader(k8sTestAuthorization{}); err != nil {
			t.Fatalf("register authorization reader: %v", err)
		}
		if err := contracts.SealBusinessTenantProviders(); err != nil {
			t.Fatalf("seal business providers: %v", err)
		}
	})
	if database.RDB == nil {
		database.RDB = redis.NewClient(&redis.Options{Addr: "127.0.0.1:0"})
		t.Cleanup(func() { database.RDB = nil })
	}
}

type k8sTestMode struct{}

func (k8sTestMode) ReadMode(context.Context) (string, error) { return tenant.ModeCompat, nil }

type k8sTestAuthorization struct{}

func (k8sTestAuthorization) RefreshPrincipal(_ context.Context, identity businessauth.Identity) (businessauth.Principal, error) {
	return businessauth.Principal{Identity: identity}, nil
}

func (k8sTestAuthorization) Authorize(context.Context, businessauth.Input) (businessauth.Authorization, error) {
	return businessauth.Authorization{}, nil
}

func collectActualRouterRoutes(t *testing.T) map[permissionroutes.Route]bool {
	t.Helper()
	ensureK8sBusinessProviders(t)
	db := testmysql.Open(t)
	router := gin.New()
	InitK8sModule(router.Group("/api/v1"), db, nil)
	actual := make(map[permissionroutes.Route]bool)
	for _, route := range router.Routes() {
		actual[permissionroutes.Route{Method: route.Method, Path: route.Path}] = true
	}
	return actual
}

func assertK8sBindingMatchesActual(t *testing.T, key string, routes []permissionroutes.Route, actual map[permissionroutes.Route]bool, expectedMethod map[string][]string) {
	t.Helper()
	if !strings.HasPrefix(key, "business:k8s:") {
		return
	}
	action := key[strings.LastIndex(key, ":")+1:]
	allowed, known := expectedMethod[action]
	if !known {
		t.Fatalf("unregistered action suffix for %s", key)
	}
	if len(routes) == 0 {
		t.Fatalf("empty binding for %s", key)
	}
	for _, route := range routes {
		if !actual[route] {
			t.Fatalf("%s binds a route the router does not expose: %+v", key, route)
		}
		if !slices.Contains(allowed, route.Method) {
			t.Fatalf("%s binds %s %s; allowed methods %v", key, route.Method, route.Path, allowed)
		}
	}
}

func TestK8sPermissionRoutesMatchActualActions(t *testing.T) {
	actual := collectActualRouterRoutes(t)
	expectedMethod := map[string][]string{
		"list":      {http.MethodGet},
		"view":      {http.MethodGet, http.MethodPost},
		"logs":      {http.MethodGet},
		"nodes":     {http.MethodGet},
		"create":    {http.MethodPost},
		"sync":      {http.MethodPost},
		"scale":     {http.MethodPost},
		"restart":   {http.MethodPost},
		"rollback":  {http.MethodPost},
		"reconcile": {http.MethodPost},
		"approve":   {http.MethodPost},
		"revoke":    {http.MethodPost},
		"export":    {http.MethodPost},
		"drift":     {http.MethodGet, http.MethodPost},
		"update":    {http.MethodPut, http.MethodPost},
		"delete":    {http.MethodDelete},
	}
	for key, routes := range permissionroutes.Snapshot() {
		assertK8sBindingMatchesActual(t, key, routes, actual, expectedMethod)
	}
}

func TestK8sSeedAndPermissionRoutesParity(t *testing.T) {
	if err := registerK8sPermissionRoutes(); err != nil {
		t.Fatalf("registerK8sPermissionRoutes: %v", err)
	}
	seededPerms := make(map[string]bool)
	for _, s := range seeds {
		if s.Perms != "" {
			seededPerms[s.Perms] = true
		}
		if s.PagePerm != "" {
			seededPerms[s.PagePerm] = true
		}
	}
	for key := range permissionroutes.Snapshot() {
		if !strings.HasPrefix(key, "business:k8s:") {
			continue
		}
		if !seededPerms[key] {
			t.Errorf("permission_routes key %q is not seeded in k8s_seed.go", key)
		}
	}
}

const casbinKeyMatch2Definition = `[request_definition]
r = sub, obj, act
[policy_definition]
p = sub, obj, act
[policy_effect]
e = some(where (p.eft == allow))
[matchers]
m = r.sub == p.sub && keyMatch2(r.obj, p.obj) && r.act == p.act`

func buildServiceActionEnforcer(t *testing.T, suffix, method string, actual map[permissionroutes.Route]bool) *casbin.Enforcer {
	t.Helper()
	policies := permissionroutes.Lookup("business:k8s:service:" + suffix)
	if len(policies) == 0 {
		t.Fatal("missing provider-owned Service action binding")
	}
	definition, err := model.NewModelFromString(casbinKeyMatch2Definition)
	if err != nil {
		t.Fatal(err)
	}
	enforcer, err := casbin.NewEnforcer(definition)
	if err != nil {
		t.Fatal(err)
	}
	for _, policy := range policies {
		if !actual[policy] || policy.Method != method || !strings.Contains(policy.Path, "/services") {
			t.Fatalf("invalid action route: %+v", policy)
		}
		if _, err := enforcer.AddPolicy("service-actor", policy.Path, policy.Method); err != nil {
			t.Fatal(err)
		}
	}
	return enforcer
}

func verifyServiceActionCase(t *testing.T, suffix, method string, actual map[permissionroutes.Route]bool) {
	t.Helper()
	enforcer := buildServiceActionEnforcer(t, suffix, method, actual)
	for _, route := range []permissionroutes.Route{
		{Method: http.MethodGet, Path: "/api/v1/business/k8s/clusters/:id/services"},
		{Method: http.MethodGet, Path: routeClusterServiceByName},
		{Method: http.MethodPost, Path: "/api/v1/business/k8s/clusters/:id/services"},
		{Method: http.MethodPut, Path: routeClusterServiceByName},
		{Method: http.MethodDelete, Path: routeClusterServiceByName},
	} {
		path := strings.ReplaceAll(strings.ReplaceAll(route.Path, ":id", "7"), ":name", "catalog-api")
		allowed, err := enforcer.Enforce("service-actor", path, route.Method)
		if err != nil || allowed != (route.Method == method) {
			t.Fatalf("action policy mismatch: %+v allowed=%v error=%v", route, allowed, err)
		}
	}
	if allowed, err := enforcer.Enforce("service-actor", "/api/v1/business/k8s/clusters/7/nodes", http.MethodGet); err != nil || allowed {
		t.Fatalf("Service permission widened to cluster nodes: %v %v", allowed, err)
	}
}

func TestK8sServicePermissionRoutesMatchActualActions(t *testing.T) {
	actual := collectActualRouterRoutes(t)
	for _, tc := range []struct{ suffix, method string }{
		{"list", http.MethodGet}, {"view", http.MethodGet}, {"create", http.MethodPost}, {"update", http.MethodPut}, {"delete", http.MethodDelete},
	} {
		t.Run(tc.suffix, func(t *testing.T) {
			verifyServiceActionCase(t, tc.suffix, tc.method, actual)
		})
	}
}
