package cmdb

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/internal/middleware"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/filemanager"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/webshell"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"github.com/gin-gonic/gin"
)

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

	if err := RegisterRemoteAuditRoutes(); err != nil {
		t.Fatalf("register remote audit routes: %v", err)
	}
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
