package bizscope

import "github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"

const (
	bizScopeItemRoutePath        = "/api/v1/business/bizscope/:id"
	bizScopeEnvironmentRoutePath = "/api/v1/business/bizscope/:id/environments/:envId"
)

// registerBizScopePermissionRoutes binds every business-scope route to a
// permission. The route group is fail-closed, so an unbound route would be
// denied to non-admins instead of staying open — this list is part of the
// contract, not documentation. Declaring a key does not assign it to any role.
//
// Host binding is a write on the scope, and the environment child routes carry
// their own permissions, so neither borrows the scope's read permission.
func registerBizScopePermissionRoutes() error {
	reads := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/bizscope/list"},
		{Method: "GET", Path: "/api/v1/business/bizscope/options"},
		{Method: "GET", Path: bizScopeItemRoutePath},
		{Method: "GET", Path: "/api/v1/business/bizscope/:id/hosts"},
	}
	creates := []permissionroutes.Route{
		{Method: "POST", Path: "/api/v1/business/bizscope"},
	}
	updates := []permissionroutes.Route{
		{Method: "PUT", Path: bizScopeItemRoutePath},
		{Method: "GET", Path: "/api/v1/business/bizscope/:id/available-hosts"},
		{Method: "POST", Path: "/api/v1/business/bizscope/:id/hosts/bind"},
		{Method: "DELETE", Path: "/api/v1/business/bizscope/:id/hosts/:hostId"},
	}
	deletes := []permissionroutes.Route{
		{Method: "DELETE", Path: bizScopeItemRoutePath},
	}
	exports := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/bizscope/export"},
	}
	imports := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/bizscope/import-template"},
		{Method: "POST", Path: "/api/v1/business/bizscope/import"},
	}
	envReads := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/bizscope/:id/environments"},
		{Method: "GET", Path: "/api/v1/business/bizscope/:id/environments/options"},
		{Method: "GET", Path: "/api/v1/business/bizscope/:id/environments/selection"},
		{Method: "GET", Path: bizScopeEnvironmentRoutePath},
	}
	envCreates := []permissionroutes.Route{
		{Method: "POST", Path: "/api/v1/business/bizscope/:id/environments"},
	}
	envUpdates := []permissionroutes.Route{
		{Method: "PUT", Path: bizScopeEnvironmentRoutePath},
	}
	envDeletes := []permissionroutes.Route{
		{Method: "DELETE", Path: bizScopeEnvironmentRoutePath},
	}
	return permissionroutes.Register("business:bizscope", []permissionroutes.Binding{
		{Permission: "business:bizscope:list", Routes: reads},
		{Permission: "business:bizscope:view", Routes: reads},
		{Permission: "business:bizscope:create", Routes: creates},
		{Permission: "business:bizscope:update", Routes: updates},
		{Permission: "business:bizscope:delete", Routes: deletes},
		{Permission: "business:bizscope:export", Routes: exports},
		{Permission: "business:bizscope:import", Routes: imports},
		{Permission: "business:bizscope:environment:view", Routes: envReads},
		{Permission: "business:bizscope:environment:create", Routes: envCreates},
		{Permission: "business:bizscope:environment:update", Routes: envUpdates},
		{Permission: "business:bizscope:environment:delete", Routes: envDeletes},
	})
}
