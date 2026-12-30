package business

import (
	"github.com/duanxldragon/pantheon-base/backend/modules/business/navigation"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func InitBusinessModules(r *gin.RouterGroup, db *gorm.DB) {
	initializeBusinessLifecycle(db)
	initOverlayBusinessModules(r, db)
	InitGeneratedBusinessModules(r, db)
	if err := navigation.Seed(db); err != nil {
		panic(err)
	}
}

func initializeBusinessLifecycle(db *gorm.DB) {
	if err := businessInitializationPreflight.run(db); err != nil {
		panic(err)
	}
	if err := cleanupRetiredBusinessModules(db); err != nil {
		panic(err)
	}
}
