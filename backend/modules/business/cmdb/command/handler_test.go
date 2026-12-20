package command

import (
	"encoding/json"
	"errors"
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

type commandEnvelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

type commandAuditCapture struct {
	mu    sync.Mutex
	items []auditpolicy.SafeMetadata
}

func (c *commandAuditCapture) append(meta auditpolicy.SafeMetadata) {
	c.mu.Lock()
	c.items = append(c.items, meta)
	c.mu.Unlock()
}

func (c *commandAuditCapture) last() auditpolicy.SafeMetadata {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.items) == 0 {
		return auditpolicy.SafeMetadata{}
	}
	return c.items[len(c.items)-1]
}

func newCommandTestRouter(t *testing.T, service *Service, capture *commandAuditCapture) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	if err := auditpolicy.RegisterMetadataOnly([]auditpolicy.Route{{Method: http.MethodPost, Template: "/api/v1/business/cmdb/hosts/:id/commands"}}); err != nil {
		t.Fatalf("register metadata-only route: %v", err)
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

func doCommandRequest(t *testing.T, engine *gin.Engine, method, path, userID, tenantID, body string) (*httptest.ResponseRecorder, commandEnvelope) {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if userID != "" {
		req.Header.Set("X-Test-User", userID)
	}
	if tenantID != "" {
		req.Header.Set("X-Test-Tenant", tenantID)
	}
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	var env commandEnvelope
	_ = json.Unmarshal(rec.Body.Bytes(), &env)
	return rec, env
}

func TestCommandHandlerIdentityValidationAndAudit(t *testing.T) {
	db := testmysql.Open(t)
	resolver := &fakeCommandHostResolver{target: &host.RemoteTarget{
		HostID: 5, TenantID: 3, Hostname: "host-a", Address: "127.0.0.1:22",
		HostKeyFingerprint: "SHA256:trusted", BusinessScopeID: 9, CredentialRefID: 11, OS: "linux",
	}}
	provider := &fakeCommandProvider{result: remoteaccess.CommandResult{Stdout: "ok", OutputBytes: 2}}
	service := NewService(db, resolver, provider, remoteaccess.DefaultLimits())
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	capture := &commandAuditCapture{}
	engine := newCommandTestRouter(t, service, capture)

	rec, env := doCommandRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/hosts/5/commands", "", "3", `{"command":"id"}`)
	if rec.Code != http.StatusOK || env.Code != http.StatusForbidden || env.Message != "permission.denied" {
		t.Fatalf("missing identity response: status=%d env=%+v", rec.Code, env)
	}

	rec, env = doCommandRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/hosts/abc/commands", "7", "3", `{"command":"id"}`)
	if rec.Code != http.StatusOK || env.Code != http.StatusBadRequest {
		t.Fatalf("invalid host id response: status=%d env=%+v", rec.Code, env)
	}

	rec, env = doCommandRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/hosts/5/commands", "7", "3", `{"command":"id","timeoutSeconds":12}`)
	if rec.Code != http.StatusOK || env.Code != http.StatusOK {
		t.Fatalf("authorized command response: status=%d env=%+v", rec.Code, env)
	}
	var data ExecuteResponse
	if err := json.Unmarshal(env.Data, &data); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if data.Stdout != "ok" || data.ID == 0 || data.Result != remoteaccess.ResultSuccess {
		t.Fatalf("unexpected execute data: %+v", data)
	}
	meta := capture.last()
	if meta.TenantID != 3 || meta.ActorID != 7 {
		t.Fatalf("audit metadata attribution = %+v", meta)
	}

	resolver.err = errors.New("business.cmdb.host.notFound")
	rec, env = doCommandRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/hosts/99/commands", "7", "3", `{"command":"id"}`)
	if rec.Code != http.StatusOK || env.Code != http.StatusNotFound || env.Message != "business.cmdb.host.notFound" {
		t.Fatalf("unauthorized host response: status=%d env=%+v", rec.Code, env)
	}
	if meta = capture.last(); meta.TenantID != 3 || meta.ActorID != 7 || meta.Outcome == auditpolicy.OutcomeSuccess {
		t.Fatalf("denied audit metadata = %+v", meta)
	}
}
