package cmdb

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/internal/middleware"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/agent"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/batch"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/filemanager"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/history"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/recording"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/schedule"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/script"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/webshell"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
	"gorm.io/gorm"

	"github.com/gin-gonic/gin"
)

var (
	registerRemoteAuditOnce sync.Once
	registerRemoteAuditErr  error
)

func ensureRemoteAuditRoutes(t *testing.T) {
	t.Helper()
	registerRemoteAuditOnce.Do(func() {
		registerRemoteAuditErr = RegisterRemoteAuditRoutes()
	})
	if registerRemoteAuditErr != nil {
		t.Fatalf("register remote audit routes: %v", registerRemoteAuditErr)
	}
}

type readCountingBody struct {
	reader io.Reader
	reads  int
}

func (b *readCountingBody) Read(p []byte) (int, error) {
	b.reads++
	return b.reader.Read(p)
}

func (b *readCountingBody) Close() error { return nil }

func TestRemoteAuditRoutesAreMetadataOnly(t *testing.T) {
	gin.SetMode(gin.TestMode)
	routeEngine := gin.New()
	group := routeEngine.Group("/api/v1/business/cmdb")
	webshell.NewHandler(nil).RegisterRoutes(group)
	filemanager.NewHandler(nil).RegisterRoutes(group)
	command.NewHandler(nil).RegisterRoutes(group)
	inspection.NewHandler(nil).RegisterRoutes(group)
	history.NewHandler(nil).RegisterRoutes(group)
	batch.NewHandler(nil).RegisterRoutes(group)
	script.NewHandler(nil).RegisterRoutes(group)
	schedule.NewHandler(nil).RegisterRoutes(group)
	agent.NewHandler(nil).RegisterRoutes(group)
	agent.NewHandler(nil).RegisterReportRoute(routeEngine.Group("/api/v1"))
	recording.NewHandler(nil).RegisterRoutes(group)

	ensureRemoteAuditRoutes(t)
	if err := auditpolicy.ValidateRoutes(routeEngine.Routes()); err != nil {
		t.Fatalf("remote audit declarations must match real routes: %v", err)
	}

	db := testmysql.Open(t)
	if err := db.AutoMigrate(&middleware.SystemLogOper{}); err != nil {
		t.Fatalf("migrate operation log: %v", err)
	}
	const sentinel = "raw-file-content-sentinel-must-not-reach-audit"
	engine := gin.New()
	engine.Use(middleware.RequestContextMiddleware(), middleware.OperationLogMiddleware(db))
	engine.POST("/api/v1/business/cmdb/hosts/:id/files/upload", func(c *gin.Context) {
		common.Success(c, gin.H{"size": 39})
	})

	body := &readCountingBody{reader: strings.NewReader(`{"fileContent":"` + sentinel + `"}`)}
	req := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/business/cmdb/hosts/42/files/upload?path=%2Fdemo.json&overwrite=false",
		body,
	)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Request-ID", "remote-upload-audit-test")
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, req)
	if recorder.Code != http.StatusOK {
		t.Fatalf("unexpected response status: %d", recorder.Code)
	}
	if body.reads != 0 {
		t.Fatalf("legacy audit middleware read raw upload body %d time(s)", body.reads)
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	middleware.ShutdownOperationLog(shutdownCtx)
	cancel()

	// Metadata-protected requests always get a fresh server correlation ID.
	requestID := recorder.Header().Get(common.HeaderRequestID)
	if requestID == "" {
		t.Fatal("response missing server request id")
	}
	var row middleware.SystemLogOper
	deadline := time.Now().Add(2 * time.Second)
	for {
		err := db.Where("request_id = ?", requestID).Order("id desc").First(&row).Error
		if err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("metadata audit row not written: %v", err)
		}
		time.Sleep(20 * time.Millisecond)
	}
	serialized := strings.Join([]string{
		row.Title, row.OperURL, row.OperParam, row.JsonResult, row.ErrorMsg, row.OperName, row.RequestID,
	}, "|")
	if strings.Contains(serialized, sentinel) {
		t.Fatal("uploaded file content leaked into Base Audit operation log")
	}
	if row.OperURL != "/api/v1/business/cmdb/hosts/:id/files/upload" {
		t.Fatalf("unexpected audit route template: %q", row.OperURL)
	}
	if row.Status != common.OperationStatusSuccess {
		t.Fatalf("expected success metadata audit, got status %d", row.Status)
	}
	if !strings.Contains(row.OperParam, `"outcome":1`) {
		t.Fatalf("expected metadata-only audit payload, got %q", row.OperParam)
	}
}

type auditDownloadHostResolver struct{}

func (auditDownloadHostResolver) ResolveRemoteTarget(_ context.Context, id uint64, _ *common.DataScopeReq) (*host.RemoteTarget, error) {
	return &host.RemoteTarget{
		HostID:             id,
		TenantID:           3,
		Hostname:           "host-a",
		Address:            "127.0.0.1:22",
		HostKeyFingerprint: "SHA256:trusted",
		BusinessScopeID:    9,
		CredentialRefID:    11,
	}, nil
}

type auditDownloadProvider struct {
	body []byte
}

func (p auditDownloadProvider) List(context.Context, remoteaccess.Target, string, string) (remoteaccess.FileList, error) {
	return remoteaccess.FileList{}, nil
}

func (p auditDownloadProvider) Download(context.Context, remoteaccess.Target, string, string) (*remoteaccess.FileDownload, error) {
	body := append([]byte(nil), p.body...)
	return &remoteaccess.FileDownload{
		Info: remoteaccess.FileInfo{
			Path: "/demo.txt",
			Name: "demo.txt",
			Type: "file",
			Size: int64(len(body)),
		},
		Reader: bytes.NewReader(body),
		Close:  func() error { return nil },
	}, nil
}

func (p auditDownloadProvider) Upload(context.Context, remoteaccess.Target, string, string, io.Reader, int64, bool) (remoteaccess.FileInfo, error) {
	return remoteaccess.FileInfo{}, nil
}

func (p auditDownloadProvider) Mkdir(context.Context, remoteaccess.Target, string, string) error {
	return nil
}

func (p auditDownloadProvider) Rename(context.Context, remoteaccess.Target, string, string, string) error {
	return nil
}

func (p auditDownloadProvider) Delete(context.Context, remoteaccess.Target, string, string) error {
	return nil
}

func TestDownloadHandlerPersistsMetadataAttributionAndSuccessOutcome(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ensureRemoteAuditRoutes(t)
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&middleware.SystemLogOper{}); err != nil {
		t.Fatalf("migrate operation log: %v", err)
	}
	const sentinel = "remote-download-file-content-sentinel"
	service := filemanager.NewService(
		auditDownloadHostResolver{},
		auditDownloadProvider{body: []byte(sentinel)},
		remoteaccess.NoopEventSink{},
		remoteaccess.DefaultLimits(),
	)
	engine := gin.New()
	engine.Use(middleware.RequestContextMiddleware(), middleware.OperationLogMiddleware(db))
	engine.Use(func(c *gin.Context) {
		c.Set("userID", uint64(7))
		tenant.SetGin(c, &tenant.Context{TenantID: 3, Mode: tenant.ModeMulti})
		c.Next()
	})
	filemanager.NewHandler(service).RegisterRoutes(engine.Group("/api/v1/business/cmdb"))

	req := httptest.NewRequest(
		http.MethodGet,
		"/api/v1/business/cmdb/hosts/5/files/download?path=%2Fdemo.txt",
		nil,
	)
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, req)
	if recorder.Code != http.StatusOK || recorder.Body.String() != sentinel {
		t.Fatalf("download response status=%d body=%q", recorder.Code, recorder.Body.String())
	}
	requestID := recorder.Header().Get(common.HeaderRequestID)
	if requestID == "" {
		t.Fatal("response missing server request id")
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	middleware.ShutdownOperationLog(shutdownCtx)
	cancel()

	var row middleware.SystemLogOper
	deadline := time.Now().Add(2 * time.Second)
	for {
		err := db.Where("request_id = ?", requestID).Order("id desc").First(&row).Error
		if err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("download metadata audit row not written: %v", err)
		}
		time.Sleep(20 * time.Millisecond)
	}
	serialized := strings.Join([]string{
		row.Title, row.OperURL, row.OperParam, row.JsonResult, row.ErrorMsg, row.OperName, row.RequestID,
	}, "|")
	if strings.Contains(serialized, sentinel) {
		t.Fatal("downloaded file content leaked into Base Audit operation log")
	}
	if row.OperURL != "/api/v1/business/cmdb/hosts/:id/files/download" {
		t.Fatalf("unexpected audit route template: %q", row.OperURL)
	}
	if row.Status != common.OperationStatusSuccess {
		t.Fatalf("expected success metadata audit, got status %d", row.Status)
	}
	var meta struct {
		ActorID  uint64 `json:"actorId"`
		TenantID uint64 `json:"tenantId"`
		Outcome  int    `json:"outcome"`
	}
	if err := json.Unmarshal([]byte(row.OperParam), &meta); err != nil {
		t.Fatalf("decode metadata audit payload %q: %v", row.OperParam, err)
	}
	if meta.ActorID != 7 || meta.TenantID != 3 || meta.Outcome != int(auditpolicy.OutcomeSuccess) {
		t.Fatalf("unexpected audit attribution/outcome: %+v", meta)
	}
}

func TestScriptRoutesAuditDoesNotReadOrPersistParameterBodies(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ensureRemoteAuditRoutes(t)
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&middleware.SystemLogOper{}); err != nil {
		t.Fatalf("migrate operation log: %v", err)
	}
	const sentinel = "script-param-secret-sentinel-must-not-enter-audit"
	for _, tc := range []struct {
		name        string
		routePath   string
		requestPath string
		body        string
		title       string
	}{
		{
			name: "run script", routePath: "/api/v1/business/cmdb/hosts/:id/scripts/commands/:scriptId",
			requestPath: "/api/v1/business/cmdb/hosts/42/scripts/commands/9",
			body:        `{"params":{"value":"` + sentinel + `"}}`, title: "cmdb.script.run.command.title",
		},
		{
			name: "create script", routePath: "/api/v1/business/cmdb/scripts",
			requestPath: "/api/v1/business/cmdb/scripts",
			body:        `{"key":"audit-demo","name":"Audit","kind":"command","body":"echo ` + sentinel + `"}`,
			title:       "cmdb.script.create.title",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			runScriptAuditCase(t, db, tc.name, tc.routePath, tc.requestPath, tc.body, tc.title)
		})
	}
}

func runScriptAuditCase(t *testing.T, db *gorm.DB, name, routePath, requestPath, requestBody, title string) {
	t.Helper()
	const sentinel = "script-param-secret-sentinel-must-not-enter-audit"
	engine := gin.New()
	engine.Use(middleware.RequestContextMiddleware(), middleware.OperationLogMiddleware(db))
	engine.Use(func(c *gin.Context) {
		c.Set("userID", uint64(7))
		tenant.SetGin(c, &tenant.Context{TenantID: 3, Mode: tenant.ModeMulti})
		c.Next()
	})
	engine.POST(routePath, func(c *gin.Context) {
		common.SetAuditMetadata(c, title, common.BusinessOther)
		common.Success(c, gin.H{"ok": true})
	})
	body := &readCountingBody{reader: strings.NewReader(requestBody)}
	req := httptest.NewRequest(http.MethodPost, requestPath, body)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Request-ID", "script-audit-"+strings.ReplaceAll(name, " ", "-"))
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, req)
	if recorder.Code != http.StatusOK || body.reads != 0 {
		t.Fatalf("status=%d reads=%d", recorder.Code, body.reads)
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	middleware.ShutdownOperationLog(shutdownCtx)
	cancel()
	requestID := recorder.Header().Get(common.HeaderRequestID)
	var row middleware.SystemLogOper
	deadline := time.Now().Add(2 * time.Second)
	for {
		err := db.Where("request_id = ?", requestID).Order("id desc").First(&row).Error
		if err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("script audit row not written: %v", err)
		}
		time.Sleep(20 * time.Millisecond)
	}
	serialized := strings.Join([]string{row.Title, row.OperURL, row.OperParam, row.JsonResult, row.ErrorMsg}, "|")
	if strings.Contains(serialized, sentinel) {
		t.Fatal("script parameter body leaked into Base Audit operation log")
	}
	if row.OperURL != routePath {
		t.Fatalf("unexpected audit route template: %q", row.OperURL)
	}
}

func TestCommandRequestAuditDoesNotReadOrPersistCommandBody(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ensureRemoteAuditRoutes(t)
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&middleware.SystemLogOper{}); err != nil {
		t.Fatalf("migrate operation log: %v", err)
	}
	const sentinel = "command-secret-sentinel-must-not-enter-audit"
	engine := gin.New()
	engine.Use(middleware.RequestContextMiddleware(), middleware.OperationLogMiddleware(db))
	engine.Use(func(c *gin.Context) {
		c.Set("userID", uint64(7))
		tenant.SetGin(c, &tenant.Context{TenantID: 3, Mode: tenant.ModeMulti})
		c.Next()
	})
	engine.POST("/api/v1/business/cmdb/hosts/:id/commands", func(c *gin.Context) {
		common.SetAuditMetadata(c, "cmdb.host.command.execute.title", common.BusinessOther)
		common.Success(c, gin.H{"result": "success"})
	})

	body := &readCountingBody{reader: strings.NewReader(`{"command":"` + sentinel + `"}`)}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/business/cmdb/hosts/42/commands", body)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Request-ID", "command-audit-body-test")
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, req)
	if recorder.Code != http.StatusOK {
		t.Fatalf("unexpected command audit response status: %d", recorder.Code)
	}
	if body.reads != 0 {
		t.Fatalf("legacy audit middleware read command body %d time(s)", body.reads)
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	middleware.ShutdownOperationLog(shutdownCtx)
	cancel()
	requestID := recorder.Header().Get(common.HeaderRequestID)
	if requestID == "" {
		t.Fatal("response missing server request id")
	}
	var row middleware.SystemLogOper
	deadline := time.Now().Add(2 * time.Second)
	for {
		err := db.Where("request_id = ?", requestID).Order("id desc").First(&row).Error
		if err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("command metadata audit row not written: %v", err)
		}
		time.Sleep(20 * time.Millisecond)
	}
	serialized := strings.Join([]string{
		row.Title, row.OperURL, row.OperParam, row.JsonResult, row.ErrorMsg, row.OperName, row.RequestID,
	}, "|")
	if strings.Contains(serialized, sentinel) {
		t.Fatal("command text leaked into Base Audit operation log")
	}
	if row.OperURL != "/api/v1/business/cmdb/hosts/:id/commands" {
		t.Fatalf("unexpected command audit route template: %q", row.OperURL)
	}
}

func TestBatchCommandRequestAuditDoesNotReadOrPersistCommandBody(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ensureRemoteAuditRoutes(t)
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&middleware.SystemLogOper{}); err != nil {
		t.Fatalf("migrate operation log: %v", err)
	}
	const sentinel = "batch-command-secret-sentinel-must-not-enter-audit"
	engine := gin.New()
	engine.Use(middleware.RequestContextMiddleware(), middleware.OperationLogMiddleware(db))
	engine.Use(func(c *gin.Context) {
		c.Set("userID", uint64(7))
		tenant.SetGin(c, &tenant.Context{TenantID: 3, Mode: tenant.ModeMulti})
		c.Next()
	})
	engine.POST("/api/v1/business/cmdb/hosts/batch/commands", func(c *gin.Context) {
		common.SetAuditMetadata(c, "cmdb.host.batch.command.title", common.BusinessOther)
		common.Success(c, gin.H{"requested": 1})
	})

	body := &readCountingBody{reader: strings.NewReader(`{"hostIds":[5],"command":"` + sentinel + `"}`)}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/business/cmdb/hosts/batch/commands", body)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Request-ID", "batch-command-audit-body-test")
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, req)
	if recorder.Code != http.StatusOK {
		t.Fatalf("unexpected batch command audit response status: %d", recorder.Code)
	}
	if body.reads != 0 {
		t.Fatalf("legacy audit middleware read batch command body %d time(s)", body.reads)
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	middleware.ShutdownOperationLog(shutdownCtx)
	cancel()
	requestID := recorder.Header().Get(common.HeaderRequestID)
	if requestID == "" {
		t.Fatal("response missing server request id")
	}
	var row middleware.SystemLogOper
	deadline := time.Now().Add(2 * time.Second)
	for {
		err := db.Where("request_id = ?", requestID).Order("id desc").First(&row).Error
		if err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("batch command metadata audit row not written: %v", err)
		}
		time.Sleep(20 * time.Millisecond)
	}
	serialized := strings.Join([]string{
		row.Title, row.OperURL, row.OperParam, row.JsonResult, row.ErrorMsg, row.OperName, row.RequestID,
	}, "|")
	if strings.Contains(serialized, sentinel) {
		t.Fatal("batch command text leaked into Base Audit operation log")
	}
	if row.OperURL != "/api/v1/business/cmdb/hosts/batch/commands" {
		t.Fatalf("unexpected batch command audit route template: %q", row.OperURL)
	}
}

func TestAgentReportAuditDoesNotReadOrPersistTokenOrBody(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ensureRemoteAuditRoutes(t)
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&middleware.SystemLogOper{}); err != nil {
		t.Fatalf("migrate operation log: %v", err)
	}
	const tokenSentinel = "agent-bearer-token-sentinel-must-not-enter-audit"
	const bodySentinel = "agent-report-body-sentinel-must-not-enter-audit"
	engine := gin.New()
	engine.Use(middleware.RequestContextMiddleware(), middleware.OperationLogMiddleware(db))
	engine.POST("/api/v1/business/cmdb/agent/report", func(c *gin.Context) {
		auditpolicy.SetMetadata(c, auditpolicy.SafeMetadata{TenantID: 101, ActorID: 0})
		common.Success(c, gin.H{"reported": true})
	})
	body := &readCountingBody{reader: strings.NewReader(`{"agentVersion":"` + bodySentinel + `","os":"linux"}`)}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/business/cmdb/agent/report", body)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+tokenSentinel)
	req.Header.Set("X-Request-ID", "agent-report-audit-test")
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, req)
	if recorder.Code != http.StatusOK {
		t.Fatalf("unexpected agent report audit response status: %d", recorder.Code)
	}
	if body.reads != 0 {
		t.Fatalf("legacy audit middleware read agent report body %d time(s)", body.reads)
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	middleware.ShutdownOperationLog(shutdownCtx)
	cancel()
	requestID := recorder.Header().Get(common.HeaderRequestID)
	if requestID == "" {
		t.Fatal("response missing server request id")
	}
	var row middleware.SystemLogOper
	deadline := time.Now().Add(2 * time.Second)
	for {
		err := db.Where("request_id = ?", requestID).Order("id desc").First(&row).Error
		if err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("agent report metadata audit row not written: %v", err)
		}
		time.Sleep(20 * time.Millisecond)
	}
	serialized := strings.Join([]string{
		row.Title, row.OperURL, row.OperParam, row.JsonResult, row.ErrorMsg, row.OperName, row.RequestID,
	}, "|")
	if strings.Contains(serialized, tokenSentinel) || strings.Contains(serialized, bodySentinel) {
		t.Fatal("agent token or report body leaked into Base Audit operation log")
	}
	if row.OperURL != "/api/v1/business/cmdb/agent/report" {
		t.Fatalf("unexpected agent report audit route template: %q", row.OperURL)
	}
	if row.TenantID != 101 || !strings.Contains(row.OperParam, `"tenantId":101`) {
		t.Fatalf("agent report audit tenant attribution mismatch: tenant=%d param=%s", row.TenantID, row.OperParam)
	}
}
