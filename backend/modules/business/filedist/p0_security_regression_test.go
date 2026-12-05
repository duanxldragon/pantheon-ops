package filedist

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"github.com/gin-gonic/gin"
)

// TestDistributionServiceWithTenantContextClonesStorageService verifies that
// request-scoped clones built from a single root DistributionService (as in
// production FileDistHandler) bind storageService to the request tenant so
// tenant B cannot create tasks against tenant A's files.
func TestDistributionServiceWithTenantContextClonesStorageService(t *testing.T) {
	t.Setenv(secrets.BusinessSecretKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&FileStorage{}, &FileRecord{}, &DistributionTask{}, &DistributionTarget{}); err != nil {
		t.Fatal(err)
	}

	rootStorage := NewStorageService(db)
	rootDist := NewDistributionService(db, rootStorage, NewTransferEngine(db, rootStorage, 1))

	stA, err := rootStorage.WithTenantContext(multiTenant(11)).CreateStorage(StorageDTO{Name: "st-a", Type: "local", BasePath: t.TempDir(), IsDefault: true}, "a")
	if err != nil {
		t.Fatalf("create tenant 11 storage: %v", err)
	}
	stB, err := rootStorage.WithTenantContext(multiTenant(22)).CreateStorage(StorageDTO{Name: "st-b", Type: "local", BasePath: t.TempDir(), IsDefault: true}, "b")
	if err != nil {
		t.Fatalf("create tenant 22 storage: %v", err)
	}

	// Updating tenant B's storage to default must not clear tenant A's default flag.
	if err := rootStorage.WithTenantContext(multiTenant(22)).UpdateStorage(stB.ID, StorageDTO{
		Name:      "st-b-updated",
		Type:      "local",
		BasePath:  stB.BasePath,
		MaxSize:   stB.MaxSize,
		IsDefault: true,
	}); err != nil {
		t.Fatalf("update tenant 22 storage: %v", err)
	}
	gotA, err := rootStorage.WithTenantContext(multiTenant(11)).GetStorageByID(stA.ID)
	if err != nil || !gotA.IsDefault {
		t.Fatalf("tenant 11 storage lost is_default after tenant 22 update: %+v err=%v", gotA, err)
	}

	fileA, err := rootStorage.WithTenantContext(multiTenant(11)).UploadFile(stA.ID, "secret.txt", strings.NewReader("tenant-a-data"), 13, "alice")
	if err != nil {
		t.Fatalf("upload tenant 11 file: %v", err)
	}

	scheduled := time.Now().Add(time.Hour)
	_, err = rootDist.WithTenantContext(multiTenant(22)).CreateTask(DistributionTaskDTO{
		Name:        "cross-tenant-attempt",
		FileID:      fileA.ID,
		ScheduledAt: &scheduled,
		Targets:     []TargetConfig{{Host: "127.0.0.1", TargetPath: "/tmp/secret.txt", Username: "u", HostFingerprint: "SHA256:fixture"}},
	}, "bob")
	if err == nil {
		t.Fatal("tenant 22 created a distribution task referencing tenant 11 file through shared root storageService")
	}

	// Concurrent WithTenantContext cloning and Stop must be race-free.
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(id uint64) {
			defer wg.Done()
			_ = rootDist.WithTenantContext(multiTenant(id + 1))
		}(uint64(i))
	}
	rootDist.Stop()
	wg.Wait()
}

// TestRestrictedRoleCanDownloadOwnFileAndSafeDisposition verifies that a
// self/dept-scoped user can download their own uploaded file (without GORM
// leaking owner_id/dept_id onto biz_filedist_storage) and that Content-Disposition
// is safely quoted.
func TestRestrictedRoleCanDownloadOwnFileAndSafeDisposition(t *testing.T) {
	gin.SetMode(gin.TestMode)
	t.Setenv(secrets.BusinessSecretKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&FileStorage{}, &FileRecord{}, &DistributionTask{}, &DistributionTarget{}); err != nil {
		t.Fatal(err)
	}

	rootStorage := NewStorageService(db)
	rootDist := NewDistributionService(db, rootStorage, NewTransferEngine(db, rootStorage, 1))
	st, err := rootStorage.CreateStorage(StorageDTO{Name: "local", Type: "local", BasePath: t.TempDir(), IsDefault: true}, "admin")
	if err != nil {
		t.Fatal(err)
	}

	selfScope := &common.DataScopeReq{UserID: 42, DeptID: 9, Mode: common.DataScopeModeSelf}
	uploaded, err := rootStorage.UploadFile(st.ID, `report "q1";test.txt`, strings.NewReader("payload-bytes"), 13, "u42", selfScope)
	if err != nil {
		t.Fatalf("upload own file: %v", err)
	}

	// Verify restricted role resolves path cleanly through StorageService.GetFilePath.
	resolvedPath, err := rootStorage.GetFilePath(uploaded.ID, selfScope)
	if err != nil {
		t.Fatalf("restricted role GetFilePath failed: %v", err)
	}
	if _, err := os.Stat(resolvedPath); err != nil {
		t.Fatalf("resolved file missing on disk: %v", err)
	}

	// Verify via HTTP handler DownloadFile.
	handler := NewFileDistHandler(rootStorage, rootDist)
	router := gin.New()
	router.Use(func(c *gin.Context) {
		c.Set(common.DataScopeContextKey, selfScope)
		c.Set("username", "u42")
		c.Next()
	})
	handler.RegisterRoutes(router.Group("/business/filedist"))

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/business/filedist/files/"+strconv.FormatUint(uploaded.ID, 10)+"/download", nil)
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 downloading own file, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec.Body.String() != "payload-bytes" {
		t.Fatalf("unexpected downloaded body: %q", rec.Body.String())
	}
	disp := rec.Header().Get("Content-Disposition")
	if !strings.HasPrefix(disp, "attachment;") || strings.ContainsAny(disp, "\r\n") {
		t.Fatalf("unsafe Content-Disposition header: %q", disp)
	}

	// Invalid ID parameter must return HTTP 400 rather than querying ID 0.
	badRec := httptest.NewRecorder()
	router.ServeHTTP(badRec, httptest.NewRequest(http.MethodGet, "/business/filedist/files/not-a-number", nil))
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid file id, got %d: %s", badRec.Code, badRec.Body.String())
	}
	badTaskRec := httptest.NewRecorder()
	router.ServeHTTP(badTaskRec, httptest.NewRequest(http.MethodGet, "/business/filedist/tasks/0/events", nil))
	if badTaskRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for zero task id, got %d: %s", badTaskRec.Code, badTaskRec.Body.String())
	}
}

// TestUploadFileStreamLimitUniquePathAndListBounds covers io.LimitReader quota
// enforcement, random filename suffix preventing same-second overwrites,
// PageSize cap, and JSON-safe tag filtering.
func TestUploadFileStreamLimitUniquePathAndListBounds(t *testing.T) {
	t.Setenv(secrets.BusinessSecretKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&FileStorage{}, &FileRecord{}); err != nil {
		t.Fatal(err)
	}

	svc := NewStorageService(db)
	st, err := svc.CreateStorage(StorageDTO{Name: "small", Type: "local", BasePath: t.TempDir(), MaxSize: 16}, "admin")
	if err != nil {
		t.Fatal(err)
	}

	// Spoof declared size=1 while streaming 32 bytes; io.LimitReader must reject it.
	if _, err := svc.UploadFile(st.ID, "boom.bin", bytes.NewReader(bytes.Repeat([]byte("a"), 32)), 1, "admin"); err == nil {
		t.Fatal("expected storage_full when stream exceeds remaining quota")
	}

	// Two same-second uploads with the same filename must get distinct disk paths.
	f1, err := svc.UploadFile(st.ID, "dup.txt", strings.NewReader("1234"), 4, "admin")
	if err != nil {
		t.Fatalf("first upload failed: %v", err)
	}
	f2, err := svc.UploadFile(st.ID, "dup.txt", strings.NewReader("5678"), 4, "admin")
	if err != nil {
		t.Fatalf("second upload failed: %v", err)
	}
	if f1.Path == f2.Path {
		t.Fatalf("same-second uploads collided on path %q", f1.Path)
	}
	b1, err := os.ReadFile(filepath.Join(st.BasePath, f1.Path))
	if err != nil || string(b1) != "1234" {
		t.Fatalf("first file content corrupted: %q err=%v", string(b1), err)
	}

	// PageSize must be capped at 200 and special-character Tag must not break SQL/JSON.
	resp, err := svc.ListFiles(FileRecordListQuery{Page: 1, PageSize: 99999, Tag: `prod"quote`})
	if err != nil {
		t.Fatalf("ListFiles failed: %v", err)
	}
	if resp.PageSize != maxFileDistPageSize {
		t.Fatalf("expected PageSize capped to %d, got %d", maxFileDistPageSize, resp.PageSize)
	}
}

// TestGetTaskEventsReturnsRealTimeline verifies that GET /tasks/:id/events
// returns chronological task and target events instead of a hardcoded empty array.
func TestGetTaskEventsReturnsRealTimeline(t *testing.T) {
	gin.SetMode(gin.TestMode)
	t.Setenv(secrets.BusinessSecretKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&FileStorage{}, &FileRecord{}, &DistributionTask{}, &DistributionTarget{}); err != nil {
		t.Fatal(err)
	}

	storageSvc := NewStorageService(db)
	distSvc := NewDistributionService(db, storageSvc, NewTransferEngine(db, storageSvc, 1))
	t0 := time.Now().Add(-5 * time.Minute).Truncate(time.Second)
	t1 := t0.Add(time.Minute)
	t2 := t0.Add(2 * time.Minute)
	t3 := t0.Add(3 * time.Minute)
	task := DistributionTask{
		Name:         "release-bundle",
		FileID:       1,
		Status:       statusCompleted,
		TotalTargets: 1,
		SuccessCount: 1,
		CreatedAt:    t0,
		StartedAt:    &t1,
		FinishedAt:   &t3,
	}
	if err := db.Create(&task).Error; err != nil {
		t.Fatal(err)
	}
	target := DistributionTarget{
		TaskID:     task.ID,
		Host:       "10.0.0.8",
		Port:       22,
		TargetPath: "/opt/app.tar.gz",
		Username:   "ops",
		Status:     statusCompleted,
		StartedAt:  &t1,
		FinishedAt: &t2,
		CreatedAt:  t0,
	}
	if err := db.Create(&target).Error; err != nil {
		t.Fatal(err)
	}

	handler := NewFileDistHandler(storageSvc, distSvc)
	router := gin.New()
	router.Use(func(c *gin.Context) {
		c.Set(common.DataScopeContextKey, &common.DataScopeReq{UserID: 1, IsAdmin: true, Mode: common.DataScopeModeAll})
		c.Set(tenant.ContextKey, &tenant.Context{TenantID: 0, Mode: tenant.ModeCompat})
		c.Next()
	})
	handler.RegisterRoutes(router.Group("/business/filedist"))

	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/business/filedist/tasks/"+strconv.FormatUint(task.ID, 10)+"/events", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var env struct {
		Code int                         `json:"code"`
		Data []DistributionEventResponse `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode events response: %v", err)
	}
	if len(env.Data) < 5 {
		t.Fatalf("expected >= 5 task/target timeline events, got %d: %+v", len(env.Data), env.Data)
	}
	if env.Data[0].Type != "task_created" || env.Data[len(env.Data)-1].Type != "task_completed" {
		t.Fatalf("unexpected timeline endpoints: %+v", env.Data)
	}
}
