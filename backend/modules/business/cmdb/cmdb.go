package cmdb

import (
	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/group"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/label"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	cmdbRoutePath = "/business/cmdb"
	idWhereClause = "id = ?"
	idAscOrder    = "id ASC"
)

// InitCmdbModule registers CMDB owner-module routes and capabilities.
func InitCmdbModule(r *gin.RouterGroup, db *gorm.DB, readers ...bizcap.BizScopeReader) *host.HostService {
	if err := registerHostPermissionRoutes(); err != nil {
		panic(err)
	}
	var bizScopeReader bizcap.BizScopeReader
	if len(readers) > 0 {
		bizScopeReader = readers[0]
	}
	hostSvc := host.NewHostService(db, bizScopeReader)
	hostHandler := host.NewHostHandler(hostSvc)

	groupSvc := group.NewGroupService(db)
	groupHandler := group.NewGroupHandler(groupSvc)

	labelSvc := label.NewLabelService(db)
	labelHandler := label.NewLabelHandler(labelSvc)

	modules := []contracts.BackendModule{
		contracts.FuncModule{
			ModuleName:    "business.cmdb.host",
			MigrateFunc:   func(db *gorm.DB) error { return hostSvc.Migrate() },
			BootstrapFunc: func(db *gorm.DB) error { return hostSvc.Migrate() },
			SeedMenusFunc: seedHostMenus,
			SeedI18nFunc:  seedHostI18n,
			Register: func(r *gin.RouterGroup) {
				cmdb, err := contracts.TenantScopedBusinessGroup(r, cmdbRoutePath, contracts.BusinessTenantGroupOptions{
					DB: db, RDB: database.RDB, DataScope: true, PlatformScope: true,
				})
				if err != nil {
					panic(err)
				}
				hostHandler.RegisterRoutes(cmdb)
			},
		},
		contracts.FuncModule{
			ModuleName:    "business.cmdb.group",
			MigrateFunc:   func(db *gorm.DB) error { return groupSvc.Migrate() },
			BootstrapFunc: func(db *gorm.DB) error { return groupSvc.Migrate() },
			SeedMenusFunc: seedGroupMenus,
			SeedI18nFunc:  seedGroupI18n,
			Register: func(r *gin.RouterGroup) {
				cmdb, err := contracts.TenantScopedBusinessGroup(r, cmdbRoutePath, contracts.BusinessTenantGroupOptions{
					DB: db, RDB: database.RDB, DataScope: true, PlatformScope: true,
				})
				if err != nil {
					panic(err)
				}
				groupHandler.RegisterRoutes(cmdb)
			},
		},
		contracts.FuncModule{
			ModuleName:    "business.cmdb.label",
			MigrateFunc:   func(db *gorm.DB) error { return labelSvc.Migrate() },
			BootstrapFunc: func(db *gorm.DB) error { return labelSvc.Migrate() },
			SeedMenusFunc: seedLabelMenus,
			SeedI18nFunc:  seedLabelI18n,
			Register: func(r *gin.RouterGroup) {
				cmdb, err := contracts.TenantScopedBusinessGroup(r, cmdbRoutePath, contracts.BusinessTenantGroupOptions{
					DB: db, RDB: database.RDB, DataScope: true, PlatformScope: true,
				})
				if err != nil {
					panic(err)
				}
				labelHandler.RegisterRoutes(cmdb)
			},
		},
	}

	contracts.RegisterBackendModules(r, db, modules...)
	return hostSvc
}
