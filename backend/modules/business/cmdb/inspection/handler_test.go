package inspection

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"github.com/gin-gonic/gin"
)

type inspectionEnvelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

type inspectionAuditCapture struct {
	mu    sync.Mutex
	items []auditpolicy.SafeMetadata
}

func (c *inspectionAuditCapture) append(meta auditpolicy.SafeMetadata) {
	c.mu.Lock()
	c.items = append(c.items, meta)
	c.mu.Unlock()
}

func (c *inspectionAuditCapture) last() auditpolicy.SafeMetadata {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.items) == 0 {
		return auditpolicy.SafeMetadata{}
	}
	return c.items[len(c.items)-1]
}

func newInspectionCapturedRouter(t *testing.T, service *Service, capture *inspectionAuditCapture) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	if err := auditpolicy.RegisterMetadataOnly([]auditpolicy.Route{
		{Method: http.MethodPost, Template: "/api/v1/business/cmdb/hosts/:id/inspections"},
		{Method: http.MethodGet, Template: "/api/v1/business/cmdb/hosts/:id/inspections/:runId"},
	}); err != nil {
		t.Fatalf("register metadata-only inspection routes: %v", err)
	}
	engine := gin.New()
	api := engine.Group("/api/v1")
	api.Use(func(c *gin.Context) {
		if raw := c.GetHeader("X-Test-User"); raw != "" {
			if id, err := strconv.ParseUint(raw, 10, 64); err == nil {
				c.Set("userID", id)
			}
		}
		if raw := c.GetHeader("X-Test-Tenant"); raw != "" {
			if id, err := strconv.ParseUint(raw, 10, 64); err == nil {
				tenant.SetGin(c, &tenant.Context{TenantID: id, Mode: tenant.ModeMulti})
			}
		}
		c.Next()
		if capture != nil {
			capture.append(auditpolicy.Metadata(c))
		}
	})
	NewHandler(service).RegisterRoutes(api.Group("/business/cmdb"))
	return engine
}

func doInspectionRequest(t *testing.T, engine *gin.Engine, method, path, userID, tenantID string) (*httptest.ResponseRecorder, inspectionEnvelope) {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader("{}"))
	req.Header.Set("Content-Type", "application/json")
	if userID != "" {
		req.Header.Set("X-Test-User", userID)
	}
	if tenantID != "" {
		req.Header.Set("X-Test-Tenant", tenantID)
	}
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	var env inspectionEnvelope
	_ = json.Unmarshal(rec.Body.Bytes(), &env)
	return rec, env
}

func TestInspectionHandlerFailsClosedAndRecordsMetadata(t *testing.T) {
	db := testmysql.Open(t)
	resolver := &fakeInspectionHostResolver{target: &host.RemoteTarget{
		HostID: 5, TenantID: 3, Hostname: "host-a", Address: "127.0.0.1:22",
		HostKeyFingerprint: "SHA256:trusted", BusinessScopeID: 9, CredentialRefID: 11, OS: "linux",
	}}
	provider := &fakeInspectionProvider{result: remoteaccess.CommandResult{ExitCode: 0, Stdout: sampleInspectionOutput, DurationMs: 9}}
	service := NewService(db, resolver, provider, remoteaccess.DefaultLimits())
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate inspection: %v", err)
	}
	capture := &inspectionAuditCapture{}
	engine := newInspectionCapturedRouter(t, service, capture)

	_, env := doInspectionRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/hosts/5/inspections", "", "3")
	if env.Code != http.StatusForbidden || env.Message != "permission.denied" {
		t.Fatalf("missing identity response = %+v", env)
	}

	_, env = doInspectionRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/hosts/5/inspections", "7", "3")
	if env.Code != http.StatusOK {
		t.Fatalf("run inspection response = %+v", env)
	}
	var run RunResponse
	if err := json.Unmarshal(env.Data, &run); err != nil || run.ID == 0 || run.CheckCount != 5 || run.OverallStatus != CheckStatusPass {
		t.Fatalf("decode inspection run: %v data=%+v", err, run)
	}
	meta := capture.last()
	if meta.TenantID != 3 || meta.ActorID != 7 || meta.Outcome != auditpolicy.OutcomeSuccess {
		t.Fatalf("run audit metadata = %+v", meta)
	}

	_, env = doInspectionRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/hosts/5/inspections/"+strconv.FormatUint(run.ID, 10), "7", "3")
	if env.Code != http.StatusOK {
		t.Fatalf("get inspection response = %+v", env)
	}
	var fetched RunResponse
	if err := json.Unmarshal(env.Data, &fetched); err != nil || fetched.ID != run.ID || len(fetched.Checks) != 5 {
		t.Fatalf("decode fetched inspection: %v data=%+v", err, fetched)
	}
	_, env = doInspectionRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/hosts/5/inspections/abc", "7", "3")
	if env.Code != http.StatusBadRequest {
		t.Fatalf("invalid run id response = %+v", env)
	}
	_, env = doInspectionRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/hosts/5/inspections/999999", "7", "3")
	if env.Code != http.StatusNotFound || env.Message != KeyNotFound {
		t.Fatalf("missing inspection response = %+v", env)
	}

	resolver.target.OS = "windows"
	_, env = doInspectionRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/hosts/5/inspections", "7", "3")
	if env.Code != http.StatusBadRequest || env.Message != KeyUnsupportedOS {
		t.Fatalf("unsupported OS response = %+v", env)
	}
}
