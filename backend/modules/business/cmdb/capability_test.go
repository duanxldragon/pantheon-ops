package cmdb

import (
	"context"
	"sync"
	"testing"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	cmdbhost "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"gorm.io/gorm"
)

const ownershipConflictError = "business.cmdb.host.ownershipConflict"

type activeBizScopeReader struct{}

func (activeBizScopeReader) GetActive(_ context.Context, id uint64, _ *common.DataScopeReq) (bizcap.BizScopeRef, error) {
	return bizcap.BizScopeRef{ID: id, Code: "scope", Name: "Scope", Status: "active"}, nil
}

func (activeBizScopeReader) ResolveActiveByCodes(context.Context, []string, *common.DataScopeReq) (map[string]bizcap.BizScopeRef, error) {
	return map[string]bizcap.BizScopeRef{}, nil
}

func (activeBizScopeReader) VisibleIDs(context.Context, *common.DataScopeReq) ([]uint64, error) {
	return nil, nil
}

func setupCapabilityTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&cmdbhost.Host{}); err != nil {
		t.Fatalf("migrate hosts: %v", err)
	}
	return db
}

func TestOwnershipBindRejectsAlreadyOwnedHost(t *testing.T) {
	db := setupCapabilityTestDB(t)
	host := cmdbhost.Host{Hostname: "owned", IP: "10.2.0.1", OS: "linux", BusinessScopeID: 11}
	if err := db.Create(&host).Error; err != nil {
		t.Fatalf("seed host: %v", err)
	}
	command := NewDeployCMDBCapability(db, activeBizScopeReader{})
	err := command.Bind(context.Background(), bizcap.BindOwnershipRequest{BusinessScopeID: 12, HostIDs: []uint64{host.ID}})
	if err == nil || err.Error() != ownershipConflictError {
		t.Fatalf("expected ownership conflict, got %v", err)
	}
}

func TestOwnershipBindIsSingleWinner(t *testing.T) {
	db := setupCapabilityTestDB(t)
	host := cmdbhost.Host{Hostname: "race", IP: "10.2.0.2", OS: "linux"}
	if err := db.Create(&host).Error; err != nil {
		t.Fatalf("seed host: %v", err)
	}
	command := NewDeployCMDBCapability(db, activeBizScopeReader{})
	requests := []bizcap.BindOwnershipRequest{
		{BusinessScopeID: 21, HostIDs: []uint64{host.ID}},
		{BusinessScopeID: 22, HostIDs: []uint64{host.ID}},
	}
	start := make(chan struct{})
	errs := make(chan error, len(requests))
	var group sync.WaitGroup
	for _, request := range requests {
		group.Add(1)
		go func(request bizcap.BindOwnershipRequest) {
			defer group.Done()
			<-start
			errs <- command.Bind(context.Background(), request)
		}(request)
	}
	close(start)
	group.Wait()
	close(errs)

	successes := 0
	for err := range errs {
		if err == nil {
			successes++
			continue
		}
		if err.Error() != "business.cmdb.host.ownershipConflict" {
			t.Fatalf("expected ownership conflict, got %v", err)
		}
	}
	if successes != 1 {
		t.Fatalf("expected exactly one bind winner, got %d", successes)
	}
}

func TestOwnershipUnbindRejectsWrongOwner(t *testing.T) {
	db := setupCapabilityTestDB(t)
	host := cmdbhost.Host{Hostname: "wrong-owner", IP: "10.2.0.3", OS: "linux", BusinessScopeID: 31}
	if err := db.Create(&host).Error; err != nil {
		t.Fatalf("seed host: %v", err)
	}
	command := NewDeployCMDBCapability(db)
	err := command.Unbind(context.Background(), bizcap.UnbindOwnershipRequest{BusinessScopeID: 32, HostID: host.ID})
	if err == nil || err.Error() != "business.cmdb.host.ownershipConflict" {
		t.Fatalf("expected ownership conflict, got %v", err)
	}
}

func TestOwnershipCommandsReturnIntegrationDisabled(t *testing.T) {
	const disabledKey = "business.module_governance.integration_disabled"
	db := setupCapabilityTestDB(t)
	host := cmdbhost.Host{Hostname: "gated", IP: "10.2.0.4", OS: "linux"}
	if err := db.Create(&host).Error; err != nil {
		t.Fatalf("seed host: %v", err)
	}
	bindReq := bizcap.BindOwnershipRequest{BusinessScopeID: 41, HostIDs: []uint64{host.ID}}

	noReader := NewDeployCMDBCapability(db)
	if err := noReader.Bind(context.Background(), bindReq); err == nil || err.Error() != disabledKey {
		t.Fatalf("bind without reader must return integration_disabled, got %v", err)
	}

	gated := NewDeployCMDBCapability(db, activeBizScopeReader{})
	gated.SetIntegrationEnabledChecker(func(string) bool { return false })
	if err := gated.Bind(context.Background(), bindReq); err == nil || err.Error() != disabledKey {
		t.Fatalf("gated bind must return integration_disabled, got %v", err)
	}
	if err := gated.Unbind(context.Background(), bizcap.UnbindOwnershipRequest{BusinessScopeID: 41, HostID: host.ID}); err == nil || err.Error() != disabledKey {
		t.Fatalf("gated unbind must return integration_disabled, got %v", err)
	}
	if _, err := gated.ResolveTargetSelection(context.Background(), TargetSelection{BusinessScopeID: 41}, nil, false); err == nil || err.Error() != disabledKey {
		t.Fatalf("gated target selection must return integration_disabled, got %v", err)
	}
}
