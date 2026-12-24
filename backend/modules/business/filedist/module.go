package filedist

import (
	"context"
	"errors"
	"fmt"
	"strings"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// FileDistModule wires the storage and file distribution services into the
// business router. The module owns the transfer workers used by distribution
// tasks and keeps the public registration surface small for the overlay.
//
//nolint:revive // the exported module name keeps the file-distribution domain prefix for API clarity.
type FileDistModule struct {
	db                  *gorm.DB
	storageService      *StorageService
	distributionService *DistributionService
	transferEngine      *TransferEngine
	handler             *FileDistHandler
}

// InitFileDistModule creates the file distribution module rooted at uploadDir.
// The current storage service persists files under the configured local path;
// uploadDir is retained as the default base path for the first local storage.
func InitFileDistModule(r *gin.RouterGroup, db *gorm.DB, uploadDir string) *FileDistModule {
	_ = r
	if strings.TrimSpace(uploadDir) == "" {
		uploadDir = "./uploads"
	}

	storageService := NewStorageServiceWithBasePath(db, uploadDir)
	transferEngine := NewTransferEngine(db, storageService, 5)
	distributionService := NewDistributionService(db, storageService, transferEngine)

	module := &FileDistModule{
		db:                  db,
		storageService:      storageService,
		distributionService: distributionService,
		transferEngine:      transferEngine,
	}
	module.handler = NewFileDistHandler(storageService, distributionService)

	return module
}

// Migrate creates the storage, uploaded-file, and distribution-task tables.
func (m *FileDistModule) Migrate(_ *gorm.DB) error {
	if m.db == nil {
		return errors.New("database.not_initialized")
	}
	for _, table := range []string{"filedist_storage", "filedist_file", "filedist_task", "filedist_target"} {
		if m.db.Migrator().HasTable(table) {
			return fmt.Errorf("file distribution legacy table %s requires migration 000045 before startup", table)
		}
	}
	if err := m.storageService.Migrate(); err != nil {
		return err
	}
	if err := m.distributionService.Migrate(); err != nil {
		return err
	}
	if err := m.storageService.EnsureDefaultStorage("system"); err != nil {
		return err
	}
	return seedFileDistMenusAndI18n(m.db)
}

// RegisterRoutes registers all file distribution endpoints on fail-closed
// tenant-scoped groups so the request tenant reaches the services in multi mode.
func (m *FileDistModule) RegisterRoutes(r *gin.RouterGroup) {
	if err := registerFileDistPermissionRoutes(); err != nil {
		panic(err)
	}
	for _, path := range []string{"/filedist", "/business/filedist"} {
		group, err := contracts.TenantScopedBusinessGroup(r, path, contracts.BusinessTenantGroupOptions{
			DB: m.db, RDB: database.RDB, DataScope: true, PlatformScope: true,
		})
		if err != nil {
			panic(err)
		}
		m.handler.RegisterRoutes(group)
	}
}

// Stop terminates transfer workers. It is safe to call more than once.
func (m *FileDistModule) Stop() {
	if m != nil && m.distributionService != nil {
		m.distributionService.Stop()
	}
}

// Start enables exclusive recovery/scheduling after migration and policy wiring.
func (m *FileDistModule) Start(ctx context.Context) error {
	if m == nil || m.distributionService == nil {
		return errors.New("database.not_initialized")
	}
	return m.distributionService.Start(ctx)
}

// SetTargetSelectionCapability wires the provider-owned stable-ID resolver.
func (m *FileDistModule) SetTargetSelectionCapability(provider bizcap.TargetSelectionCapability) {
	m.distributionService.SetTargetSelectionCapability(provider)
}

// SetFileDistributionAuthorizer wires current job/source authority at startup.
func (m *FileDistModule) SetFileDistributionAuthorizer(authorizer FileDistributionAuthorizer) {
	m.distributionService.SetFileDistributionAuthorizer(authorizer)
}
