package filedist

import (
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
	"gorm.io/gorm"
)

type fileDistSeedTestMenu struct {
	ID        uint64 `gorm:"primaryKey;autoIncrement"`
	ParentID  uint64
	TitleKey  string
	Path      string
	Component string
	PagePerm  string
	Perms     string
	Type      string
	Icon      string
	RouteName string
	Module    string
	Sort      int
	IsVisible bool
	IsCache   bool
	CreatedAt time.Time
	UpdatedAt time.Time
	DeletedAt gorm.DeletedAt
}

func (fileDistSeedTestMenu) TableName() string { return "system_menu" }

type fileDistSeedTestRole struct {
	ID      uint64 `gorm:"primaryKey;autoIncrement"`
	RoleKey string
}

func (fileDistSeedTestRole) TableName() string { return "system_role" }

type fileDistSeedTestRoleMenu struct {
	RoleID uint64
	MenuID uint64
}

func (fileDistSeedTestRoleMenu) TableName() string { return "system_role_menu" }

type fileDistSeedTestRolePermission struct {
	RoleID        uint64
	PermissionKey string
}

func (fileDistSeedTestRolePermission) TableName() string { return "system_role_permission" }

// TestSeedFileDistPermissionMenus pins that the four action keys the page
// declares are seeded under the page menu and granted to the global admin.
func TestSeedFileDistPermissionMenus(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(
		&fileDistSeedTestMenu{},
		&fileDistSeedTestRole{},
		&fileDistSeedTestRoleMenu{},
		&fileDistSeedTestRolePermission{},
	); err != nil {
		t.Fatalf("migrate seed fixtures: %v", err)
	}
	if err := db.Create(&fileDistSeedTestRole{ID: 1, RoleKey: "admin"}).Error; err != nil {
		t.Fatalf("create admin role: %v", err)
	}
	if err := seedFileDistMenusAndI18n(db); err != nil {
		t.Fatalf("first seed: %v", err)
	}
	if err := seedFileDistMenusAndI18n(db); err != nil {
		t.Fatalf("second seed: %v", err)
	}

	var dir, filesPage, tasksPage fileDistSeedTestMenu
	if err := db.Where("path = ?", fileDistDirPath).First(&dir).Error; err != nil {
		t.Fatalf("dir menu: %v", err)
	}
	if err := db.Where("path = ?", fileDistMenuPath).First(&filesPage).Error; err != nil {
		t.Fatalf("files page menu: %v", err)
	}
	if err := db.Where("path = ?", fileDistTasksMenuPath).First(&tasksPage).Error; err != nil {
		t.Fatalf("tasks page menu: %v", err)
	}
	if filesPage.ParentID != dir.ID || tasksPage.ParentID != dir.ID {
		t.Fatalf("expected files (%d) and tasks (%d) under dir %d", filesPage.ParentID, tasksPage.ParentID, dir.ID)
	}
	var actionMenus []fileDistSeedTestMenu
	if err := db.Where("type = ? AND module = ?", "F", fileDistModuleKey).Order("sort").Find(&actionMenus).Error; err != nil {
		t.Fatalf("action menus: %v", err)
	}
	wantPerms := []string{fileDistPagePermission, fileDistPermCreate, fileDistPermUpdate, fileDistPermDelete}
	wantParents := []uint64{filesPage.ID, filesPage.ID, tasksPage.ID, filesPage.ID}
	if len(actionMenus) != len(wantPerms) {
		t.Fatalf("expected %d action menus, got %d", len(wantPerms), len(actionMenus))
	}
	for i, menu := range actionMenus {
		if menu.ParentID != wantParents[i] || menu.Perms != wantPerms[i] {
			t.Fatalf("action menu %d = parent %d perms %q, want parent %d perms %q", i, menu.ParentID, menu.Perms, wantParents[i], wantPerms[i])
		}
	}

	var granted int64
	if err := db.Table("system_role_permission").Where("role_id = ?", 1).Count(&granted).Error; err != nil {
		t.Fatal(err)
	}
	if granted != int64(len(wantPerms)) {
		t.Fatalf("expected admin to hold %d filedist permissions, got %d", len(wantPerms), granted)
	}
	var bound int64
	if err := db.Table("system_role_menu").Where("role_id = ?", 1).Count(&bound).Error; err != nil {
		t.Fatal(err)
	}
	if bound != 3 {
		t.Fatalf("expected admin menu bindings = 1 dir + 2 pages (no F rows), got %d", bound)
	}
}
