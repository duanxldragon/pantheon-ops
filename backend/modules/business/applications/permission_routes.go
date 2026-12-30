package applications

import "github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"

const (
	serviceItemRoutePath  = "/api/v1/business/service/services/:id"
	instanceItemRoutePath = "/api/v1/business/service/instances/:id"
)

// registerServicePermissionRoutes binds every service-module route to a
// permission. The route group is fail-closed, so an unbound route is denied to
// non-admins rather than left open — this list is part of the contract, not
// documentation. Declaring a key does not assign it to any role.
func registerServicePermissionRoutes() error {
	reads := []permissionroutes.Route{
		{Method: "GET", Path: "/api/v1/business/service/applications"},
		{Method: "GET", Path: "/api/v1/business/service/applications/options"},
		{Method: "GET", Path: "/api/v1/business/service/services"},
		{Method: "GET", Path: "/api/v1/business/service/services/options"},
		{Method: "GET", Path: serviceItemRoutePath},
		{Method: "GET", Path: "/api/v1/business/service/summary"},
		{Method: "GET", Path: "/api/v1/business/service/instances"},
		{Method: "GET", Path: instanceItemRoutePath},
	}
	creates := []permissionroutes.Route{
		{Method: "POST", Path: "/api/v1/business/service/applications"},
		{Method: "POST", Path: "/api/v1/business/service/services"},
		{Method: "POST", Path: "/api/v1/business/service/instances"},
	}
	updates := []permissionroutes.Route{
		{Method: "PUT", Path: "/api/v1/business/service/applications/:id"},
		{Method: "PUT", Path: serviceItemRoutePath},
		{Method: "PUT", Path: instanceItemRoutePath},
		{Method: "PATCH", Path: "/api/v1/business/service/instances/:id/state"},
		// Reconcile writes the observed state of an instance, so it needs update
		// rather than the read permission its shape suggests.
		{Method: "POST", Path: "/api/v1/business/service/instances/:id/reconcile"},
	}
	deletes := []permissionroutes.Route{
		{Method: "DELETE", Path: "/api/v1/business/service/applications/:id"},
		{Method: "DELETE", Path: serviceItemRoutePath},
		{Method: "DELETE", Path: instanceItemRoutePath},
	}
	return permissionroutes.Register("business:service", []permissionroutes.Binding{
		{Permission: "business:service:list", Routes: reads},
		{Permission: "business:service:view", Routes: reads},
		{Permission: "business:service:create", Routes: creates},
		{Permission: "business:service:update", Routes: updates},
		{Permission: "business:service:delete", Routes: deletes},
	})
}
