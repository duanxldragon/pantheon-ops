package batch

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

type batchEnvelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

type batchAuditCapture struct {
	mu    sync.Mutex
	items []auditpolicy.SafeMetadata
}

func (c *batchAuditCapture) append(meta auditpolicy.SafeMetadata) {
	c.mu.Lock()
	c.items = append(c.items, meta)
	c.mu.Unlock()
}

func (c *batchAuditCapture) last() auditpolicy.SafeMetadata {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.items) == 0 {
		return auditpolicy.SafeMetadata{}
	}
	return c.items[len(c.items)-1]
}

var (
	registerBatchAuditOnce sync.Once
	registerBatchAuditErr  error
)

func ensureBatchAuditRoutes(t *testing.T) {
	t.Helper()
	registerBatchAuditOnce.Do(func() {
		registerBatchAuditErr = auditpolicy.RegisterMetadataOnly([]auditpolicy.Route{
			{Method: http.MethodPost, Template: "/api/v1/business/cmdb/hosts/batch/commands"},
			{Method: http.MethodPost, Template: "/api/v1/business/cmdb/hosts/batch/inspections"},
		})
	})
	if registerBatchAuditErr != nil {
		t.Fatalf("register metadata-only batch routes: %v", registerBatchAuditErr)
	}
}

func newBatchTestRouter(t *testing.T, service *Service, capture *batchAuditCapture) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	ensureBatchAuditRoutes(t)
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

func doBatchRequest(t *testing.T, engine *gin.Engine, path, userID, tenantID, body string) (*httptest.ResponseRecorder, batchEnvelope) {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if userID != "" {
		req.Header.Set("X-Test-User", userID)
	}
	if tenantID != "" {
		req.Header.Set("X-Test-Tenant", tenantID)
	}
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	var env batchEnvelope
	_ = json.Unmarshal(rec.Body.Bytes(), &env)
	return rec, env
}

func TestBatchHandlerIdentityAndValidationErrors(t *testing.T) {
	engine := newBatchTestRouter(t, NewService(&fakeCommandExecutor{}, &fakeInspectionExecutor{}), nil)

	cases := []struct {
		name     string
		userID   string
		tenantID string
		body     string
		wantCode int
		wantMsg  string
	}{
		{name: "missing identity", userID: "", tenantID: "3", body: `{"hostIds":[1,2],"command":"id"}`, wantCode: http.StatusForbidden, wantMsg: "permission.denied"},
		{name: "malformed json", userID: "7", tenantID: "3", body: `not-json`, wantCode: http.StatusBadRequest, wantMsg: "common.param_invalid"},
		{name: "empty hosts", userID: "7", tenantID: "3", body: `{"hostIds":[],"command":"id"}`, wantCode: http.StatusBadRequest, wantMsg: KeyHostsRequired},
	}
	for _, tc := range cases {
		rec, env := doBatchRequest(t, engine, "/api/v1/business/cmdb/hosts/batch/commands", tc.userID, tc.tenantID, tc.body)
		if rec.Code != http.StatusOK || env.Code != tc.wantCode || env.Message != tc.wantMsg {
			t.Fatalf("%s response: status=%d env=%+v", tc.name, rec.Code, env)
		}
	}
}

func TestBatchHandlerAuthorizedResponsesAndAuditAttribution(t *testing.T) {
	commandExecutor := &fakeCommandExecutor{}
	commandExecutor.run = func(_ context.Context, call fakeCommandCall) (*command.ExecuteResponse, error) {
		return &command.ExecuteResponse{
			ID: call.hostID, HostID: call.hostID, Result: remoteaccess.ResultSuccess,
			Stdout: "ok", OutputBytes: 2, DurationMs: 5,
		}, nil
	}
	capture := &batchAuditCapture{}
	engine := newBatchTestRouter(t, NewService(commandExecutor, &fakeInspectionExecutor{}), capture)

	rec, env := doBatchRequest(t, engine, "/api/v1/business/cmdb/hosts/batch/commands", "7", "3", `{"hostIds":[1,2],"command":"id","timeoutSeconds":45}`)
	if rec.Code != http.StatusOK || env.Code != http.StatusOK {
		t.Fatalf("authorized batch command response: status=%d env=%+v", rec.Code, env)
	}
	var commandResp CommandResponse
	if err := json.Unmarshal(env.Data, &commandResp); err != nil {
		t.Fatalf("decode batch command response: %v", err)
	}
	if commandResp.Requested != 2 || commandResp.Succeeded != 2 || len(commandResp.Results) != 2 || commandResp.Results[0].Stdout != "ok" {
		t.Fatalf("unexpected batch command response: %+v", commandResp)
	}
	if meta := capture.last(); meta.TenantID != 3 || meta.ActorID != 7 {
		t.Fatalf("missing metadata-only audit identity: %+v", meta)
	}

	rec, env = doBatchRequest(t, engine, "/api/v1/business/cmdb/hosts/batch/inspections", "7", "3", `{"hostIds":[2,1]}`)
	if rec.Code != http.StatusOK || env.Code != http.StatusOK {
		t.Fatalf("authorized batch inspection response: status=%d env=%+v", rec.Code, env)
	}
	var inspectionResp InspectionResponse
	if err := json.Unmarshal(env.Data, &inspectionResp); err != nil {
		t.Fatalf("decode batch inspection response: %v", err)
	}
	if inspectionResp.Requested != 2 || inspectionResp.Succeeded != 2 || inspectionResp.Results[0].HostID != 2 || inspectionResp.Results[1].HostID != 1 {
		t.Fatalf("unexpected batch inspection response: %+v", inspectionResp)
	}
	if meta := capture.last(); meta.TenantID != 3 || meta.ActorID != 7 {
		t.Fatalf("missing inspection audit identity: %+v", meta)
	}
}

func TestBatchHandlerInputErrorsAndInspectionValidation(t *testing.T) {
	service := NewService(&fakeCommandExecutor{}, &fakeInspectionExecutor{})
	engine := newBatchTestRouter(t, service, nil)

	rec, env := doBatchRequest(t, engine, "/api/v1/business/cmdb/hosts/batch/commands", "7", "3",
		`{"hostIds":[`+strings.Repeat("1,", MaxHosts)+`1],"command":"id"}`)
	if rec.Code != http.StatusOK || env.Code != http.StatusBadRequest || env.Message != KeyTooManyHosts {
		t.Fatalf("too many hosts response: status=%d env=%+v", rec.Code, env)
	}

	rec, env = doBatchRequest(t, engine, "/api/v1/business/cmdb/hosts/batch/commands", "7", "3", `{"hostIds":[1],"command":"   "}`)
	if rec.Code != http.StatusOK || env.Code != http.StatusBadRequest || env.Message != remoteaccess.KeyCommandRequired {
		t.Fatalf("empty command response: status=%d env=%+v", rec.Code, env)
	}

	rec, env = doBatchRequest(t, engine, "/api/v1/business/cmdb/hosts/batch/inspections", "7", "3", `{"hostIds":[1,1]}`)
	if rec.Code != http.StatusOK || env.Code != http.StatusBadRequest || env.Message != KeyInvalidHost {
		t.Fatalf("duplicate inspection hosts response: status=%d env=%+v", rec.Code, env)
	}

	rec, env = doBatchRequest(t, engine, "/api/v1/business/cmdb/hosts/batch/inspections", "7", "3", `not-json`)
	if rec.Code != http.StatusOK || env.Code != http.StatusBadRequest || env.Message != "common.param_invalid" {
		t.Fatalf("malformed inspection JSON response: status=%d env=%+v", rec.Code, env)
	}
}
