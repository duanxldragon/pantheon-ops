package backup

import (
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"gorm.io/gorm"
)

func backupMultiTenant(id uint64) *tenant.Context {
	return &tenant.Context{TenantID: id, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject}
}

// TestStorageLocationTenantIsolation covers the DB-only half of the Velero
// module: locations are tenant-owned, the same name can exist once per tenant,
// and guessed-id read/update/delete are refused without a side effect.
func TestStorageLocationTenantIsolation(t *testing.T) {
	t.Setenv("PANTHEON_BUSINESS_SECRET_KEY", strings.Repeat("a1", 32))
	db := testmysql.Open(t)
	if db == nil {
		return
	}
	if err := db.AutoMigrate(&VeleroStorageLocation{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	base := NewBackupService(db, nil, nil)
	tenantOne := base.WithTenantContext(backupMultiTenant(11))
	tenantTwo := base.WithTenantContext(backupMultiTenant(22))

	locA, err := tenantOne.CreateStorageLocation(CreateStorageLocationRequest{
		Name: "shared-location", Provider: ProviderMinio, Bucket: "one", Endpoint: "http://minio-one",
		AccessKeyID: "key-one", SecretAccessKey: "secret-one", IsDefault: true,
	}, "1")
	if err != nil {
		t.Fatalf("tenant one location: %v", err)
	}
	locB, err := tenantTwo.CreateStorageLocation(CreateStorageLocationRequest{
		Name: "shared-location", Provider: ProviderMinio, Bucket: "two", Endpoint: "http://minio-two",
		AccessKeyID: "key-two", SecretAccessKey: "secret-two", IsDefault: true,
	}, "2")
	if err != nil {
		t.Fatalf("tenant two reuse of the same location name: %v", err)
	}
	if got := backupRowTenantID(t, db, &VeleroStorageLocation{}, locA.ID); got != 11 {
		t.Fatalf("tenant one location ownership = %d", got)
	}
	if got := backupRowTenantID(t, db, &VeleroStorageLocation{}, locB.ID); got != 22 {
		t.Fatalf("tenant two location ownership = %d", got)
	}

	itemsA, err := tenantOne.ListStorageLocations()
	if err != nil {
		t.Fatalf("tenant one location list: %v", err)
	}
	if len(itemsA) != 1 || itemsA[0].ID != locA.ID || !itemsA[0].IsDefault {
		t.Fatalf("tenant one location list = %+v", itemsA)
	}
	if _, err := tenantTwo.GetStorageLocation(locA.ID); err == nil {
		t.Fatal("cross-tenant location read was allowed")
	}
	if err := tenantTwo.UpdateStorageLocation(locA.ID, CreateStorageLocationRequest{Name: "hijacked", Provider: ProviderAWS, Bucket: "stolen"}); err == nil {
		t.Fatal("cross-tenant location update was allowed")
	}
	if err := tenantTwo.DeleteStorageLocation(locA.ID); err == nil {
		t.Fatal("cross-tenant location delete was allowed")
	}

	var reloaded VeleroStorageLocation
	if err := db.First(&reloaded, locA.ID).Error; err != nil {
		t.Fatalf("reload tenant one location: %v", err)
	}
	if reloaded.Name != "shared-location" || reloaded.Bucket != "one" || reloaded.DeletedAt.Valid {
		t.Fatalf("tenant one location changed after foreign writes: %+v", reloaded)
	}
}

func backupRowTenantID(t *testing.T, db *gorm.DB, model any, id uint64) uint64 {
	t.Helper()
	var tenantID uint64
	if err := db.Model(model).Where("id = ?", id).Pluck("tenant_id", &tenantID).Error; err != nil {
		t.Fatalf("load tenant_id for %T %d: %v", model, id, err)
	}
	return tenantID
}
