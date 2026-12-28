package observability

import (
	"github.com/duanxldragon/pantheon-base/backend/modules/business/bizscope"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb"
	"gorm.io/gorm"
)

func newObservabilityTestModule(db *gorm.DB) *ObservabilityModule {
	module := &ObservabilityModule{db: db}
	module.SetHostReader(cmdb.NewDeployCMDBCapability(db))
	module.SetBizScopeReader(bizscope.NewService(db))
	return module
}
