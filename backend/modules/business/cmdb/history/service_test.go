package history

import (
	"context"
	"errors"
	"testing"
	"time"

	commandmodel "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	inspectionmodel "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	remotemodel "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"gorm.io/datatypes"
)

type fakeHistoryHostResolver struct {
	target *host.RemoteTarget
	err    error
	calls  int
}

func (f *fakeHistoryHostResolver) ResolveRemoteTarget(_ context.Context, id uint64, _ *common.DataScopeReq) (*host.RemoteTarget, error) {
	f.calls++
	if f.err != nil {
		return nil, f.err
	}
	if f.target == nil || f.target.HostID != id {
		return nil, errors.New("business.cmdb.host.notFound")
	}
	return f.target, nil
}

func TestHistoryListAggregatesMetadataAndStaysHostTenantScoped(t *testing.T) {
	db := testmysql.Open(t)
	for _, model := range []interface{}{&commandmodel.Execution{}, &inspectionmodel.Run{}, &host.CollectionRun{}, &remotemodel.Event{}} {
		if err := db.AutoMigrate(model); err != nil {
			t.Fatalf("migrate %T: %v", model, err)
		}
	}
	base := time.Date(2026, 12, 20, 10, 0, 0, 0, time.UTC)
	mustCreate := func(value interface{}) {
		t.Helper()
		if err := db.Create(value).Error; err != nil {
			t.Fatalf("seed history row: %v", err)
		}
	}
	mustCreate(&commandmodel.Execution{TenantID: 33, HostID: 5, Actor: "7", Result: "success", ExitCode: 0, OutputBytes: 12, DurationMs: 5, OccurredAt: base.Add(3 * time.Minute)})
	mustCreate(&inspectionmodel.Run{TenantID: 33, HostID: 5, Actor: "7", Profile: "linux-baseline-v1", Result: "success", OverallStatus: "warn", CheckCount: 5, PassCount: 4, WarnCount: 1, DurationMs: 20, Checks: datatypes.JSON("[]"), OccurredAt: base.Add(2 * time.Minute)})
	mustCreate(&host.CollectionRun{TenantID: 33, HostID: 5, Actor: "7", Status: "success", DurationMs: 30, CollectedAt: base.Add(1 * time.Minute)})
	mustCreate(&remotemodel.Event{TenantID: 33, HostID: 5, Actor: "7", Kind: "webshell.session_created", Operation: "webshell.create", Result: "success", Bytes: 0, DurationMs: 3, OccurredAt: base.Add(4 * time.Minute)})
	mustCreate(&remotemodel.Event{TenantID: 33, HostID: 5, Actor: "7", Kind: "files.list", Operation: "files.list", Path: "/etc", Result: "success", Bytes: 5, DurationMs: 2, OccurredAt: base.Add(30 * time.Second)})
	mustCreate(&remotemodel.Event{TenantID: 33, HostID: 5, Actor: "7", Kind: "security.host_key", Operation: "command.execute", Result: "rejected", ErrorKey: "business.cmdb.remote.hostKeyMismatch", OccurredAt: base.Add(5 * time.Minute)})
	// Dedicated command/inspection tables cover these kinds; raw provider events
	// and private other-tenant events must not duplicate or leak into history.
	mustCreate(&remotemodel.Event{TenantID: 33, HostID: 5, Actor: "7", Kind: "command.execute", Operation: "command.execute", Result: "failed", OccurredAt: base.Add(6 * time.Minute)})
	mustCreate(&remotemodel.Event{TenantID: 44, HostID: 5, Actor: "8", Kind: "files.upload", Operation: "files.upload", Path: "/secret", Result: "success", OccurredAt: base.Add(7 * time.Minute)})
	mustCreate(&commandmodel.Execution{TenantID: 44, HostID: 5, Actor: "8", Result: "success", OccurredAt: base.Add(8 * time.Minute)})

	resolver := &fakeHistoryHostResolver{target: &host.RemoteTarget{HostID: 5, TenantID: 33}}
	service := NewService(db, resolver)
	resp, err := service.List(context.Background(), 5, "", 20, nil)
	if err != nil {
		t.Fatalf("list history: %v", err)
	}
	assertHistoryAggregates(t, resp)
	assertHistoryFiltersAndScoping(t, service, resolver)
}

func assertHistoryAggregates(t *testing.T, resp *ListResponse) {
	t.Helper()
	if len(resp.Items) != 6 {
		t.Fatalf("history item count = %d, want 6: %+v", len(resp.Items), resp.Items)
	}
	wantOrder := []string{"security.host_key", "webshell.session_created", "command.execute", "inspection.run", "host.collect", "files.list"}
	for i, want := range wantOrder {
		if resp.Items[i].Kind != want {
			t.Fatalf("item[%d].Kind = %q, want %q (items=%+v)", i, resp.Items[i].Kind, want, resp.Items)
		}
	}
	if resp.Items[2].Category != CategoryCommand || resp.Items[2].ExitCode == nil || *resp.Items[2].ExitCode != 0 || resp.Items[2].OutputBytes != 12 {
		t.Fatalf("unexpected command history item: %+v", resp.Items[2])
	}
	if resp.Items[3].Category != CategoryInspection || resp.Items[3].InspectionRunID == 0 || resp.Items[3].OverallStatus != "warn" || resp.Items[3].WarnCount != 1 {
		t.Fatalf("unexpected inspection history item: %+v", resp.Items[3])
	}
	if resp.Items[1].Category != CategoryRemote || resp.Items[1].DurationMs != 3 {
		t.Fatalf("unexpected remote history item: %+v", resp.Items[1])
	}
}

func assertHistoryFiltersAndScoping(t *testing.T, service *Service, resolver *fakeHistoryHostResolver) {
	t.Helper()
	commandOnly, err := service.List(context.Background(), 5, CategoryCommand, 2, nil)
	if err != nil || len(commandOnly.Items) != 1 || commandOnly.Items[0].Category != CategoryCommand {
		t.Fatalf("command filter = %+v err=%v", commandOnly, err)
	}
	limited, err := service.List(context.Background(), 5, "", 2, nil)
	if err != nil || len(limited.Items) != 2 {
		t.Fatalf("limit result = %+v err=%v", limited, err)
	}
	if _, err := service.List(context.Background(), 5, "unknown", 10, nil); !errors.Is(err, ErrInvalidCategory) {
		t.Fatalf("invalid category = %v, want invalid category", err)
	}
	if _, err := service.List(context.Background(), 6, "", 10, nil); err == nil || err.Error() != "business.cmdb.host.notFound" {
		t.Fatalf("unknown host history = %v", err)
	}
	if resolver.calls == 0 {
		t.Fatal("history must resolve host authorization")
	}
}
