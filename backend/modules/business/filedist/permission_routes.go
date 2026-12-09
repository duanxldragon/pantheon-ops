package filedist

import "github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"

const (
	fileDistAPIPrefix          = "/api/v1/business/filedist"
	fileDistStorageByIDSubpath = "/storages/:id"
)

// registerFileDistPermissionRoutes binds every canonical route to the four keys
// the page already declares. The tenant route group is fail-closed, so an
// unregistered route would be denied to non-admins; reads (including file
// download) need list, while creation, mutation and deletion carry their own
// keys. The legacy /api/v1/filedist alias is not registered here and therefore
// stays admin-only, matching the observability alias.
func registerFileDistPermissionRoutes() error {
	return permissionroutes.Register("business:filedist", []permissionroutes.Binding{
		{Permission: "business:filedist:list", Routes: []permissionroutes.Route{
			{Method: "GET", Path: fileDistAPIPrefix + "/storages"},
			{Method: "GET", Path: fileDistAPIPrefix + fileDistStorageByIDSubpath},
			{Method: "GET", Path: fileDistAPIPrefix + "/files"},
			{Method: "GET", Path: fileDistAPIPrefix + "/files/:id"},
			{Method: "GET", Path: fileDistAPIPrefix + "/files/:id/download"},
			{Method: "GET", Path: fileDistAPIPrefix + "/tasks"},
			{Method: "GET", Path: fileDistAPIPrefix + "/tasks/:id"},
			{Method: "GET", Path: fileDistAPIPrefix + "/tasks/:id/targets"},
			{Method: "GET", Path: fileDistAPIPrefix + "/tasks/:id/hosts"},
			{Method: "GET", Path: fileDistAPIPrefix + "/tasks/:id/events"},
			{Method: "GET", Path: fileDistAPIPrefix + "/tasks/:id/progress"},
		}},
		{Permission: "business:filedist:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: fileDistAPIPrefix + "/storages"},
			{Method: "POST", Path: fileDistAPIPrefix + "/files/upload"},
			{Method: "POST", Path: fileDistAPIPrefix + "/files/upload/init"},
			{Method: "POST", Path: fileDistAPIPrefix + "/files/upload/chunk"},
			{Method: "POST", Path: fileDistAPIPrefix + "/files/upload/complete"},
			{Method: "POST", Path: fileDistAPIPrefix + "/tasks"},
		}},
		{Permission: "business:filedist:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: fileDistAPIPrefix + fileDistStorageByIDSubpath},
			{Method: "POST", Path: fileDistAPIPrefix + "/tasks/:id/start"},
			{Method: "POST", Path: fileDistAPIPrefix + "/tasks/:id/cancel"},
			{Method: "POST", Path: fileDistAPIPrefix + "/tasks/:id/retry"},
		}},
		{Permission: "business:filedist:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: fileDistAPIPrefix + fileDistStorageByIDSubpath},
			{Method: "DELETE", Path: fileDistAPIPrefix + "/files/:id"},
			{Method: "DELETE", Path: fileDistAPIPrefix + "/tasks/:id"},
		}},
	})
}
