package applications

import (
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Kept in a const block: the base menu-contract gate resolves seed field
// identifiers only from `name = "value"` declarations.
const (
	applicationsModuleKey = "business.applications"
)

// InitApplicationsModule registers the service business module and returns its reader capability.
func InitApplicationsModule(r *gin.RouterGroup, db *gorm.DB, deps Dependencies) Reader {
	if err := registerServicePermissionRoutes(); err != nil {
		panic(err)
	}
	manager := NewManager(db, deps)
	handler := NewHandler(manager)
	contracts.RegisterBackendModules(r, db, contracts.FuncModule{
		ModuleName:    applicationsModuleKey,
		MigrateFunc:   func(_ *gorm.DB) error { return manager.Migrate() },
		BootstrapFunc: func(_ *gorm.DB) error { return manager.Migrate() },
		SeedMenusFunc: seedMenus,
		SeedI18nFunc:  seedI18n,
		Register: func(r *gin.RouterGroup) {
			// Fail-closed group: every route below must have a registered
			// permission route, otherwise a non-admin is denied. The bindings
			// live in permission_routes.go next to the list they extend.
			group, err := contracts.TenantScopedBusinessGroup(r, "/business/service", contracts.BusinessTenantGroupOptions{
				DB: db, RDB: database.RDB, DataScope: true, PlatformScope: true,
			})
			if err != nil {
				panic(err)
			}
			handler.RegisterRoutes(group)
		},
	})
	return manager
}

var _ Reader = (*Manager)(nil)
var _ InstanceCreator = (*Manager)(nil)
