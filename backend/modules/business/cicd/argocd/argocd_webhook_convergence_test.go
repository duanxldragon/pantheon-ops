package argocd

import (
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func openConvergenceDB(t *testing.T) (*WebhookHandler, ArgoCDApplication) {
	t.Helper()
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&ArgoCDApplication{}, &WebhookEvent{}); err != nil {
		t.Fatal(err)
	}
	app := ArgoCDApplication{
		Name: "demo", ServerID: 1, Status: AppStatusUnknown,
		SyncStatus: AppStatusUnknown, HealthStatus: HealthUnknown,
	}
	if err := db.Create(&app).Error; err != nil {
		t.Fatal(err)
	}
	return &WebhookHandler{db: db}, app
}

func eventWithPayload(payload string) WebhookEvent {
	return WebhookEvent{Source: sourceArgoCD, EventType: "app-sync", Repository: "demo", Payload: payload}
}

func storedApp(t *testing.T, handler *WebhookHandler, id uint64) ArgoCDApplication {
	t.Helper()
	var app ArgoCDApplication
	if err := handler.db.First(&app, id).Error; err != nil {
		t.Fatal(err)
	}
	return app
}

// TestProcessArgoCDEventRejectsOlderGeneration pins the ordering rule: once a
// row carries a newer upstream generation, a delayed event from an older one is
// ignored instead of rolling the status back.
func TestProcessArgoCDEventRejectsOlderGeneration(t *testing.T) {
	handler, app := openConvergenceDB(t)

	newer := eventWithPayload(`{"application":{"metadata":{"uid":"uid-1","generation":7}},"status":{"sync":{"status":"Synced"},"health":{"status":"Healthy"}}}`)
	handler.processArgoCDEvent(&newer)
	if got := storedApp(t, handler, app.ID); got.SyncStatus != "Synced" || got.HealthStatus != HealthHealthy || got.RemoteGeneration != 7 {
		t.Fatalf("newer event not applied: %+v", got)
	}

	older := eventWithPayload(`{"application":{"metadata":{"uid":"uid-1","generation":3}},"status":{"sync":{"status":"OutOfSync"},"health":{"status":"Degraded"}}}`)
	handler.processArgoCDEvent(&older)
	got := storedApp(t, handler, app.ID)
	if got.SyncStatus != "Synced" || got.HealthStatus != HealthHealthy {
		t.Fatalf("stale generation overwrote a newer observation: %+v", got)
	}
	if got.RemoteGeneration != 7 {
		t.Fatalf("generation moved backwards to %d", got.RemoteGeneration)
	}
}

// TestProcessArgoCDEventAcceptsSameGenerationOutOfOrderStatus pins that equal
// generations are still applied: only strictly older observations are stale.
func TestProcessArgoCDEventAcceptsSameGenerationOutOfOrderStatus(t *testing.T) {
	handler, app := openConvergenceDB(t)

	first := eventWithPayload(`{"application":{"metadata":{"uid":"uid-1","generation":2}},"status":{"sync":{"status":"OutOfSync"}}}`)
	handler.processArgoCDEvent(&first)
	second := eventWithPayload(`{"application":{"metadata":{"uid":"uid-1","generation":2}},"status":{"sync":{"status":"Synced"}}}`)
	handler.processArgoCDEvent(&second)

	if got := storedApp(t, handler, app.ID); got.SyncStatus != "Synced" {
		t.Fatalf("same-generation status not applied: %+v", got)
	}
}

// TestProcessArgoCDEventRefusesForeignUpstreamIdentity pins that a notification
// for a replaced upstream object does not overwrite the row that still tracks
// the old identity: repairing identity is the reconciler's job.
func TestProcessArgoCDEventRefusesForeignUpstreamIdentity(t *testing.T) {
	handler, app := openConvergenceDB(t)

	original := eventWithPayload(`{"application":{"metadata":{"uid":"uid-1","generation":4}},"status":{"sync":{"status":"Synced"}}}`)
	handler.processArgoCDEvent(&original)

	replaced := eventWithPayload(`{"application":{"metadata":{"uid":"uid-2","generation":9}},"status":{"sync":{"status":"Unknown"},"health":{"status":"Missing"}}}`)
	handler.processArgoCDEvent(&replaced)

	got := storedApp(t, handler, app.ID)
	if got.SyncStatus != "Synced" || got.RemoteUID != "uid-1" {
		t.Fatalf("foreign identity overwrote the row: %+v", got)
	}
}

// TestProcessArgoCDEventWithoutGenerationKeepsUnguardedWrite pins the fallback:
// a payload that carries no generation behaves exactly as before, so providers
// that omit it are not silently frozen.
func TestProcessArgoCDEventWithoutGenerationKeepsUnguardedWrite(t *testing.T) {
	handler, app := openConvergenceDB(t)

	first := eventWithPayload(`{"status":{"sync":{"status":"OutOfSync"}}}`)
	handler.processArgoCDEvent(&first)
	second := eventWithPayload(`{"status":{"sync":{"status":"Synced"}}}`)
	handler.processArgoCDEvent(&second)

	got := storedApp(t, handler, app.ID)
	if got.SyncStatus != "Synced" {
		t.Fatalf("payload without generation did not apply: %+v", got)
	}
	if got.RemoteGeneration != 0 {
		t.Fatalf("row recorded a generation from an absent field: %d", got.RemoteGeneration)
	}
}
