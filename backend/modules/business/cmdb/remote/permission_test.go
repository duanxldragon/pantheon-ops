package remote

import (
	"net/http/httptest"
	"testing"

	"github.com/casbin/casbin/v2"
	"github.com/casbin/casbin/v2/model"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const remotePermissionModel = `[request_definition]
r = sub, obj, act
[policy_definition]
p = sub, obj, act
[policy_effect]
e = some(where (p.eft == allow))
[matchers]
m = r.sub == p.sub && keyMatch2(r.obj, p.obj) && r.act == p.act`

func TestAllowsPermissionUsesRegisteredPermissionRoutePolicies(t *testing.T) {
	if err := permissionroutes.Register("business:cmdb", []permissionroutes.Binding{
		{
			Permission: "business:cmdb:script:view",
			Routes:     []permissionroutes.Route{{Method: "GET", Path: "/api/v1/business/cmdb/scripts"}},
		},
		{
			Permission: "business:cmdb:host:command-exec",
			Routes: []permissionroutes.Route{
				{Method: "POST", Path: "/api/v1/business/cmdb/hosts/:id/scripts/commands/:scriptId"},
			},
		},
	}); err != nil {
		t.Fatalf("register permission routes: %v", err)
	}
	m, err := model.NewModelFromString(remotePermissionModel)
	if err != nil {
		t.Fatalf("build casbin model: %v", err)
	}
	enforcer, err := casbin.NewSyncedEnforcer(m)
	if err != nil {
		t.Fatalf("new synced enforcer: %v", err)
	}
	if _, err := enforcer.AddPolicy("viewer", "/api/v1/business/cmdb/scripts", "GET"); err != nil {
		t.Fatalf("add viewer policy: %v", err)
	}
	previous := database.Enforcer
	database.Enforcer = enforcer
	t.Cleanup(func() { database.Enforcer = previous })

	gin.SetMode(gin.TestMode)
	newRequest := func(roles ...string) *gin.Context {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Set("roleKeys", roles)
		tenant.SetGin(c, &tenant.Context{TenantID: 0, Mode: tenant.ModeCompat})
		return c
	}

	if !AllowsPermission(newRequest("viewer"), "business:cmdb:script:view") {
		t.Fatal("viewer should hold registered script view policy")
	}
	if AllowsPermission(newRequest("viewer"), "business:cmdb:host:command-exec") {
		t.Fatal("viewer must not hold command exec policy")
	}
	if AllowsPermission(newRequest(), "business:cmdb:script:view") {
		t.Fatal("guest without policy must be denied")
	}
	if AllowsPermission(newRequest("viewer"), "business:cmdb:unknown") {
		t.Fatal("unregistered permission must be denied")
	}
}
