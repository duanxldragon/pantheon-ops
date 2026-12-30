package navigation

import (
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

type navigationTestMenu struct {
	ID        uint64 `gorm:"primaryKey;autoIncrement:false"`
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
	IsVisible int
	IsCache   int
	CreatedAt time.Time
	UpdatedAt time.Time
}

func (navigationTestMenu) TableName() string { return "system_menu" }

type navigationTestRole struct {
	ID       uint64 `gorm:"primaryKey;autoIncrement:false"`
	TenantID uint64
	RoleKey  string
}

func (navigationTestRole) TableName() string { return "system_role" }

type navigationTestRoleMenu struct {
	TenantID uint64
	RoleID   uint64
	MenuID   uint64
}

func (navigationTestRoleMenu) TableName() string { return "system_role_menu" }

type navigationTestI18n struct {
	ID              uint64 `gorm:"primaryKey;autoIncrement"`
	Module          string
	Locale          string
	GroupName       string
	Key             string
	Value           string
	LifecycleStatus string
	CreatedAt       time.Time
	UpdatedAt       time.Time
}

func (navigationTestI18n) TableName() string { return "system_i18n" }

func TestSeedIsIdempotentAndPreservesChildIdentity(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&navigationTestMenu{}, &navigationTestRole{}, &navigationTestRoleMenu{}, &navigationTestI18n{}); err != nil {
		t.Fatalf("migrate fixtures: %v", err)
	}
	children := []navigationTestMenu{
		{ID: 101, Path: "/business/cmdb", Type: "M", Module: "business.cmdb", IsVisible: 1},
		{ID: 102, Path: "/business/k8s", Type: "M", Module: "business.k8s", IsVisible: 1},
		{ID: 103, Path: "/business/service-catalog", Type: "C", Module: "business.applications", IsVisible: 1},
		{ID: 104, Path: "/business/deploy", Type: "M", Module: "business.deploy", IsVisible: 1},
		{ID: 105, Path: "/business/cicd/argocd", Type: "C", Module: "business.cicd", IsVisible: 1},
	}
	if err := db.Create(&children).Error; err != nil {
		t.Fatalf("create children: %v", err)
	}
	if err := db.Create(&navigationTestRole{ID: 7, RoleKey: "admin", TenantID: 0}).Error; err != nil {
		t.Fatalf("create admin: %v", err)
	}
	if err := db.Create(&navigationTestRoleMenu{TenantID: 0, RoleID: 7, MenuID: 103}).Error; err != nil {
		t.Fatalf("create child binding: %v", err)
	}

	if err := Seed(db); err != nil {
		t.Fatalf("first seed: %v", err)
	}
	var first navigationTestMenu
	if err := db.Where("path = ?", "/business/service-catalog").First(&first).Error; err != nil {
		t.Fatalf("read child: %v", err)
	}
	var parent navigationTestMenu
	if err := db.Where("path = ?", applicationPath).First(&parent).Error; err != nil {
		t.Fatalf("read directory: %v", err)
	}
	if first.ID != 103 || first.ParentID != parent.ID {
		t.Fatalf("expected existing application row 103 under delivery %d, got id=%d parent=%d", parent.ID, first.ID, first.ParentID)
	}

	if err := Seed(db); err != nil {
		t.Fatalf("second seed: %v", err)
	}
	var second navigationTestMenu
	if err := db.Where("path = ?", "/business/service-catalog").First(&second).Error; err != nil {
		t.Fatalf("read child after replay: %v", err)
	}
	if second.ID != first.ID || second.ParentID != parent.ID {
		t.Fatalf("replay changed child identity: first=%+v second=%+v", first, second)
	}
	var bindingCount int64
	if err := db.Table("system_role_menu").Where("tenant_id = ? AND role_id = ? AND menu_id = ?", 0, 7, 103).Count(&bindingCount).Error; err != nil {
		t.Fatalf("count child binding: %v", err)
	}
	if bindingCount != 1 {
		t.Fatalf("expected original child binding to survive, got %d", bindingCount)
	}
	var i18nCount int64
	if err := db.Table("system_i18n").Where("module = ?", navigationOwner).Count(&i18nCount).Error; err != nil {
		t.Fatalf("count navigation i18n: %v", err)
	}
	if i18nCount != 10 {
		t.Fatalf("expected ten navigation translations, got %d", i18nCount)
	}
}

func TestSeedHidesDirectoryWithoutVisibleChildren(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&navigationTestMenu{}, &navigationTestI18n{}); err != nil {
		t.Fatalf("migrate fixtures: %v", err)
	}
	if err := db.Create(&navigationTestMenu{ID: 201, Path: "/business/cmdb", Type: "M", Module: "business.cmdb", IsVisible: 1}).Error; err != nil {
		t.Fatalf("create child: %v", err)
	}
	if err := Seed(db); err != nil {
		t.Fatalf("seed with visible child: %v", err)
	}
	var parent navigationTestMenu
	if err := db.Where("path = ?", resourcesPath).First(&parent).Error; err != nil {
		t.Fatalf("read parent: %v", err)
	}
	if parent.IsVisible != 1 {
		t.Fatalf("expected visible directory with visible child, got %d", parent.IsVisible)
	}
	if err := db.Table("system_menu").Where("path = ?", "/business/cmdb").Update("is_visible", 0).Error; err != nil {
		t.Fatalf("hide child: %v", err)
	}
	if err := Seed(db); err != nil {
		t.Fatalf("reseed hidden child: %v", err)
	}
	if err := db.Where("path = ?", resourcesPath).First(&parent).Error; err != nil {
		t.Fatalf("read hidden parent: %v", err)
	}
	if parent.IsVisible != 0 {
		t.Fatalf("expected empty directory hidden, got %d", parent.IsVisible)
	}
}
