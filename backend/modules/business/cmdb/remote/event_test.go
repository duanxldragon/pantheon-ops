package remote

import (
	"context"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestRecorderPersistsEventAfterRequestContextCancellation(t *testing.T) {
	db := testmysql.Open(t)
	recorder := NewRecorder(db)
	if err := recorder.Migrate(); err != nil {
		t.Fatalf("migrate remote events: %v", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	recorder.Record(ctx, remoteaccess.Event{
		TenantID:  7,
		HostID:    42,
		Actor:     "9",
		SessionID: "canceled-request-event",
		Kind:      "files.upload",
		Operation: "files.upload",
		Path:      "/demo.bin",
		Result:    remoteaccess.ResultCancelled,
		ErrorKey:  remoteaccess.KeyCancelled,
		Bytes:     128,
	})
	var count int64
	if err := db.Model(&Event{}).
		Where("tenant_id = ? AND session_id = ? AND result = ?", 7, "canceled-request-event", remoteaccess.ResultCancelled).
		Count(&count).Error; err != nil {
		t.Fatalf("query remote event: %v", err)
	}
	if count != 1 {
		t.Fatalf("canceled request dropped remote event: count=%d", count)
	}
}
