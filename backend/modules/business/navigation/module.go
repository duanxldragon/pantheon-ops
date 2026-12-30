package navigation

import (
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Init wires the navigation directory seed through the business-overlay
// backendModules hook after business modules (opsinit) have seeded their menus.
func Init(_ *gin.RouterGroup, db *gorm.DB) {
	if err := Seed(db); err != nil {
		panic(err)
	}
}
