package extensions

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/maintenance"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestExtensionsTenantIsolatedCRUD(t *testing.T) {
	db := testmysql.Open(t)
	svc := NewService(db)
	if err := svc.Migrate(); err != nil {
		t.Fatalf("migrate extensions: %v", err)
	}

	t1 := svc.WithTenantContext(&tenant.Context{Mode: tenant.ModeMulti, TenantID: 101})
	t2 := svc.WithTenantContext(&tenant.Context{Mode: tenant.ModeMulti, TenantID: 202})

	// Notifications: broadcast + read + tenant isolation.
	n1, err := t1.CreateNotification(1, &CreateNotificationReq{
		Title:   "Maintenance Window",
		Content: "Scheduled tonight",
	})
	if err != nil {
		t.Fatalf("create notification: %v", err)
	}
	items1, unread1, err := t1.ListNotifications(7, false, 10)
	if err != nil || len(items1) != 1 || unread1 != 1 {
		t.Fatalf("expected 1 unread notification in tenant 1, got len=%d unread=%d err=%v", len(items1), unread1, err)
	}
	items2, unread2, err := t2.ListNotifications(7, false, 10)
	if err != nil || len(items2) != 0 || unread2 != 0 {
		t.Fatalf("expected tenant 2 isolation, got len=%d unread=%d err=%v", len(items2), unread2, err)
	}
	if err := t1.MarkNotificationRead(7, n1.ID); err != nil {
		t.Fatalf("mark notification read: %v", err)
	}
	_, unreadAfter, err := t1.ListNotifications(7, true, 10)
	if err != nil || unreadAfter != 0 {
		t.Fatalf("expected 0 unread after mark read, got %d err=%v", unreadAfter, err)
	}

	// File asset registry.
	asset, err := t1.RegisterFileAsset(7, &RegisterFileAssetReq{
		FileName:      "release.tar.gz",
		ObjectKey:     "t101/release.tar.gz",
		StorageDriver: "local",
		SizeBytes:     4096,
	})
	if err != nil {
		t.Fatalf("register file asset: %v", err)
	}
	files, total, totalBytes, err := t1.ListFileAssets("release", 1, 10)
	if err != nil || len(files) != 1 || total != 1 || totalBytes != 4096 {
		t.Fatalf("unexpected file list: len=%d total=%d bytes=%d err=%v", len(files), total, totalBytes, err)
	}
	if err := t2.DeleteFileAsset(asset.ID); err == nil {
		t.Fatal("expected cross-tenant file asset delete to fail")
	}
	if err := t1.DeleteFileAsset(asset.ID); err != nil {
		t.Fatalf("delete file asset: %v", err)
	}

	// API Keys: create, validate, revoke.
	keyResp, err := t1.CreateAPIKey(7, &CreateAPIKeyReq{
		Name:          "ci-runner",
		Scopes:        "read,deploy",
		ExpiresInDays: 7,
	})
	if err != nil {
		t.Fatalf("create api key: %v", err)
	}
	if !strings.HasPrefix(keyResp.Plaintext, "pk_") {
		t.Fatalf("expected pk_ prefix, got %q", keyResp.Plaintext)
	}
	validated, err := t1.ValidateAPIKey(keyResp.Plaintext)
	if err != nil || validated.ID != keyResp.Key.ID || validated.TenantID != 101 {
		t.Fatalf("validate api key failed: row=%+v err=%v", validated, err)
	}
	if err := t1.RevokeAPIKey(7, keyResp.Key.ID); err != nil {
		t.Fatalf("revoke api key: %v", err)
	}
	if _, err := t1.ValidateAPIKey(keyResp.Plaintext); err == nil {
		t.Fatal("expected revoked api key validation to fail")
	}

	// Scheduled jobs + manual trigger via maintenance registry.
	ran := false
	const handlerKey = "test.extensions.job"
	maintenance.Default().Register(maintenance.Task{
		Name:     handlerKey,
		Interval: time.Hour,
		Run: func(_ context.Context) error {
			ran = true
			return nil
		},
	})
	job, err := t1.CreateScheduledJob(&UpsertScheduledJobReq{
		Name:       "Test Sync",
		CronExpr:   "0 * * * *",
		HandlerKey: handlerKey,
	})
	if err != nil {
		t.Fatalf("create scheduled job: %v", err)
	}
	logRow, err := t1.TriggerScheduledJob(context.Background(), job.ID)
	if err != nil {
		t.Fatalf("trigger scheduled job: %v", err)
	}
	if !ran || logRow.JobID != job.ID || logRow.Status == "" {
		t.Fatalf("unexpected trigger result: ran=%v log=%+v", ran, logRow)
	}
	logs, err := t1.ListScheduledJobLogs(job.ID, 10)
	if err != nil || len(logs) != 1 {
		t.Fatalf("expected 1 job log, got len=%d err=%v", len(logs), err)
	}
}
