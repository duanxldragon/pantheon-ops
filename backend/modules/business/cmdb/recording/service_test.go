package recording

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/webshell"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"gorm.io/gorm"
)

func setupRecordingTestDB(t *testing.T) (*Service, *gorm.DB) {
	t.Helper()
	t.Setenv("PANTHEON_BUSINESS_SECRET_KEY", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	db := testmysql.Open(t)
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate recording: %v", err)
	}
	return service, db
}

func TestParsePolicyBoundsAndDefaults(t *testing.T) {
	if p := ParsePolicy("", ""); p.Enabled || p.RetentionDays != defaultRetentionDays {
		t.Fatalf("default policy mismatch: %+v", p)
	}
	if p := ParsePolicy("true", "7"); !p.Enabled || p.RetentionDays != 7 {
		t.Fatalf("enabled policy mismatch: %+v", p)
	}
	if p := ParsePolicy("false", "9999"); p.Enabled || p.RetentionDays != defaultRetentionDays {
		t.Fatalf("out-of-range retention must fall back: %+v", p)
	}
	if p := ParsePolicy("1", "0"); !p.Enabled || p.RetentionDays != defaultRetentionDays {
		t.Fatalf("zero retention must fall back: %+v", p)
	}
	if p := ParsePolicy("yes", "365"); !p.Enabled || p.RetentionDays != 365 {
		t.Fatalf("max retention mismatch: %+v", p)
	}
	encoded, err := json.Marshal(Policy{Enabled: true, RetentionDays: 7})
	if err != nil || string(encoded) != `{"enabled":true,"retentionDays":7}` {
		t.Fatalf("policy json contract mismatch: %s %v", encoded, err)
	}
}

func TestRecordingPolicyIsTenantScopedAndBounded(t *testing.T) {
	service, _ := setupRecordingTestDB(t)
	ctx := context.Background()
	if p := service.Policy(ctx, 101); p.Enabled || p.RetentionDays != defaultRetentionDays {
		t.Fatalf("default policy = %+v", p)
	}
	saved, err := service.UpdatePolicy(ctx, 101, Policy{Enabled: true, RetentionDays: 7}, "7")
	if err != nil || !saved.Enabled || saved.RetentionDays != 7 {
		t.Fatalf("save policy: %v %+v", err, saved)
	}
	if got := service.Policy(ctx, 101); !got.Enabled || got.RetentionDays != 7 {
		t.Fatalf("reload policy = %+v", got)
	}
	if got := service.Policy(ctx, 202); got.Enabled || got.RetentionDays != defaultRetentionDays {
		t.Fatalf("tenant isolation broken: %+v", got)
	}
	// Out-of-range retention and update overwrite.
	updated, err := service.UpdatePolicy(ctx, 101, Policy{Enabled: false, RetentionDays: 9999}, "8")
	if err != nil || updated.Enabled || updated.RetentionDays != defaultRetentionDays {
		t.Fatalf("bounded update = %v %+v", err, updated)
	}
}

func assertRecordingRowEncrypted(t *testing.T, db *gorm.DB, sessionID string) Recording {
	t.Helper()
	var row Recording
	if err := db.Where("session_id = ?", sessionID).First(&row).Error; err != nil {
		t.Fatalf("load recording: %v", err)
	}
	if row.ContentCipher == "" || strings.Contains(row.ContentCipher, "README.md") {
		t.Fatalf("recording content must be encrypted at rest: %q", row.ContentCipher)
	}
	if !strings.HasPrefix(row.ContentCipher, "v1:") {
		t.Fatalf("recording cipher must use the v1 envelope: %q", row.ContentCipher)
	}
	if row.Status != StatusCompleted || row.EventCount != 4 || row.Bytes == 0 || row.EndedAt == nil || row.ExpiresAt == nil {
		t.Fatalf("unexpected recording row: %+v", row)
	}
	return row
}

func assertRecordingListAndIsolation(ctx context.Context, t *testing.T, service *Service, row Recording) {
	t.Helper()
	listed, err := service.List(ctx, 101, 5, 10)
	if err != nil || len(listed) != 1 || listed[0].SessionID != "sess-recording-1" {
		t.Fatalf("list recordings: %v %+v", err, listed)
	}
	if listed[0].Status != StatusCompleted || listed[0].EventCount != 4 {
		t.Fatalf("unexpected list metadata: %+v", listed[0])
	}
	if _, err := service.Get(ctx, 202, 5, row.ID); err == nil || err.Error() != keyNotFound {
		t.Fatalf("cross-tenant get error = %v", err)
	}
}

func assertRecordingReplayCast(ctx context.Context, t *testing.T, service *Service, row Recording) {
	t.Helper()
	replay, err := service.Replay(ctx, 101, 5, row.ID)
	if err != nil {
		t.Fatalf("replay: %v", err)
	}
	lines := strings.Split(strings.TrimSuffix(replay.Content, "\n"), "\n")
	if len(lines) != 5 {
		t.Fatalf("expected header + 4 events, got %d lines: %q", len(lines), replay.Content)
	}
	var header map[string]interface{}
	if err := json.Unmarshal([]byte(lines[0]), &header); err != nil {
		t.Fatalf("decode header: %v", err)
	}
	if header["version"] != float64(2) || header["host"] != "web-01" {
		t.Fatalf("unexpected header: %+v", header)
	}
	if lines[1] != `[0.1,"i","ls\n"]` {
		t.Fatalf("unexpected input event line: %q", lines[1])
	}
	if lines[3] != `[0.3,"r","100x30"]` {
		t.Fatalf("unexpected resize event line: %q", lines[3])
	}
}

func TestRecordingEncryptsContentAndReplayReturnsCast(t *testing.T) {
	service, db := setupRecordingTestDB(t)
	ctx := context.Background()
	handle, err := service.Start(webshell.RecordingMeta{
		TenantID:      101,
		HostID:        5,
		HostName:      "web-01",
		SessionID:     "sess-recording-1",
		Actor:         "7",
		Cols:          120,
		Rows:          36,
		RetentionDays: 30,
	})
	if err != nil {
		t.Fatalf("start recording: %v", err)
	}
	handle.OnInput(100*time.Millisecond, "ls\n")
	handle.OnOutput(200*time.Millisecond, "README.md\n")
	handle.OnResize(300*time.Millisecond, 100, 30)
	handle.OnOutput(400*time.Millisecond, "done\n")
	handle.Close("client_closed")

	row := assertRecordingRowEncrypted(t, db, "sess-recording-1")
	assertRecordingListAndIsolation(ctx, t, service, row)
	assertRecordingReplayCast(ctx, t, service, row)
}

func TestRecordingRetentionAndPurge(t *testing.T) {
	service, db := setupRecordingTestDB(t)
	ctx := context.Background()
	handle, err := service.Start(webshell.RecordingMeta{
		TenantID: 101, HostID: 5, HostName: "web-01", SessionID: "sess-retention-1", Actor: "7",
		Cols: 80, Rows: 24, RetentionDays: 1,
	})
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	handle.Close("done")
	var row Recording
	if err := db.Where("session_id = ?", "sess-retention-1").First(&row).Error; err != nil {
		t.Fatalf("load: %v", err)
	}
	if row.ExpiresAt == nil {
		t.Fatal("retention expiry not set")
	}
	removed, err := service.PurgeExpired(ctx, time.Now().UTC())
	if err != nil || removed != 0 {
		t.Fatalf("purge before expiry: removed=%d err=%v", removed, err)
	}
	removed, err = service.PurgeExpired(ctx, time.Now().UTC().Add(48*time.Hour))
	if err != nil || removed != 1 {
		t.Fatalf("purge after expiry: removed=%d err=%v", removed, err)
	}
	if err := db.Where("id = ?", row.ID).First(&row).Error; err == nil {
		t.Fatal("expired recording was not deleted")
	}
}

func TestRecordingClampsBoundsAndTruncatesOversize(t *testing.T) {
	service, db := setupRecordingTestDB(t)
	handle, err := service.Start(webshell.RecordingMeta{
		TenantID: 101, HostID: 5, HostName: "web-01", SessionID: "sess-truncate-1", Actor: "7",
		Cols: 9999, Rows: 1, RetentionDays: -5,
	})
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	recording := handle.(*sessionRecording)
	if recording.cols != 80 || recording.rows != 24 {
		t.Fatalf("invalid cols/rows must fall back to defaults, got %dx%d", recording.cols, recording.rows)
	}
	payload := strings.Repeat("a", 1024)
	for i := 0; i < 5000 && !recording.truncated; i++ {
		handle.OnOutput(time.Second, payload)
	}
	if !recording.truncated {
		t.Fatal("oversize recording was not truncated")
	}
	handle.Close("done")
	var row Recording
	if err := db.Where("session_id = ?", "sess-truncate-1").First(&row).Error; err != nil {
		t.Fatalf("load: %v", err)
	}
	if row.Status != StatusTruncated || row.Bytes > maxSessionRecordingBytes {
		t.Fatalf("unexpected truncated row: status=%s bytes=%d", row.Status, row.Bytes)
	}
}
