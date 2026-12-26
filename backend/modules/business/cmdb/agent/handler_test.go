package agent

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

type agentEnvelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

type agentAuditCapture struct {
	mu    sync.Mutex
	items []auditpolicy.SafeMetadata
}

func (c *agentAuditCapture) append(meta auditpolicy.SafeMetadata) {
	c.mu.Lock()
	c.items = append(c.items, meta)
	c.mu.Unlock()
}

func (c *agentAuditCapture) last() auditpolicy.SafeMetadata {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.items) == 0 {
		return auditpolicy.SafeMetadata{}
	}
	return c.items[len(c.items)-1]
}

var registerAgentAuditOnce sync.Once
var registerAgentAuditErr error

func ensureAgentAuditRoutes(t *testing.T) {
	t.Helper()
	registerAgentAuditOnce.Do(func() {
		registerAgentAuditErr = auditpolicy.RegisterMetadataOnly([]auditpolicy.Route{
			{Method: http.MethodGet, Template: "/api/v1/business/cmdb/agents"},
			{Method: http.MethodGet, Template: "/api/v1/business/cmdb/agents/:id"},
			{Method: http.MethodPost, Template: "/api/v1/business/cmdb/agents"},
			{Method: http.MethodPut, Template: "/api/v1/business/cmdb/agents/:id"},
			{Method: http.MethodPatch, Template: "/api/v1/business/cmdb/agents/:id/state"},
			{Method: http.MethodPost, Template: "/api/v1/business/cmdb/agents/:id/rotate"},
			{Method: http.MethodDelete, Template: "/api/v1/business/cmdb/agents/:id"},
			{Method: http.MethodPost, Template: "/api/v1/business/cmdb/agent/report"},
		})
	})
	if registerAgentAuditErr != nil {
		t.Fatalf("register metadata-only agent routes: %v", registerAgentAuditErr)
	}
}

func newAgentTestRouterWithChecker(t *testing.T, service *Service, capture *agentAuditCapture, checker PermissionChecker) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	ensureAgentAuditRoutes(t)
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
	handler := NewHandler(service, checker)
	handler.RegisterRoutes(api.Group("/business/cmdb"))
	handler.RegisterReportRoute(api)
	return engine
}

func newAgentTestRouter(t *testing.T, service *Service, capture *agentAuditCapture) *gin.Engine {
	t.Helper()
	return newAgentTestRouterWithChecker(t, service, capture, func(*gin.Context, string) bool { return true })
}

func doAgentRequest(t *testing.T, engine *gin.Engine, method, path, userID, tenantID, body string) (*httptest.ResponseRecorder, agentEnvelope) {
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
	var env agentEnvelope
	_ = json.Unmarshal(rec.Body.Bytes(), &env)
	return rec, env
}

func doAgentReport(t *testing.T, engine *gin.Engine, token, body string) (*httptest.ResponseRecorder, agentEnvelope) {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/business/cmdb/agent/report", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	var env agentEnvelope
	_ = json.Unmarshal(rec.Body.Bytes(), &env)
	return rec, env
}

func newAgentHandlerTestService(t *testing.T) *Service {
	t.Helper()
	db := setupAgentTestDB(t)
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate agent handler service: %v", err)
	}
	return service
}

func newAgentTestRouterWithHosts(t *testing.T) (*agentAuditCapture, *gin.Engine, *host.HostResponse, *host.HostResponse) {
	service := newAgentHandlerTestService(t)
	capture := &agentAuditCapture{}
	engine := newAgentTestRouter(t, service, capture)
	hostOne := createTestHost(t, service.db, 3, "handler-host-one", "10.71.0.11")
	hostTwo := createTestHost(t, service.db, 3, "handler-host-two", "10.71.0.12")
	return capture, engine, hostOne, hostTwo
}

func assertAgentHandlerRejectsInvalidRequests(t *testing.T, engine *gin.Engine) {
	t.Helper()
	// Missing identity is denied before validation or persistence.
	_, env := doAgentRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/agents", "", "3", "")
	if env.Code != http.StatusForbidden || env.Message != msgPermissionDeny {
		t.Fatalf("missing identity response = %+v", env)
	}
	// Malformed JSON is rejected as a parameter error.
	_, env = doAgentRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/agents", "7", "3", `not-json`)
	if env.Code != http.StatusBadRequest {
		t.Fatalf("malformed JSON response = %+v", env)
	}
	// Validation errors use stable keys.
	_, env = doAgentRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/agents", "7", "3", `{"name":" ","hostId":1}`)
	if env.Code != http.StatusBadRequest || env.Message != keyNameRequired {
		t.Fatalf("name required response = %+v", env)
	}
	_, env = doAgentRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/agents", "7", "3", `{"name":"agent-nohost","hostId":0}`)
	if env.Code != http.StatusBadRequest || env.Message != keyHostRequired {
		t.Fatalf("host required response = %+v", env)
	}
}

func createAgentThroughHandler(t *testing.T, engine *gin.Engine, capture *agentAuditCapture, hostOne *host.HostResponse) Response {
	t.Helper()
	createBody := `{"name":"handler-agent","hostId":` + strconv.FormatUint(hostOne.ID, 10) + `}`
	_, env := doAgentRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/agents", "7", "3", createBody)
	if env.Code != http.StatusOK {
		t.Fatalf("create agent response = %+v", env)
	}
	var created Response
	if err := json.Unmarshal(env.Data, &created); err != nil || created.ID == 0 || !strings.HasPrefix(created.Token, agentTokenPrefix) {
		t.Fatalf("decode created agent: %v %+v", err, created)
	}
	if meta := capture.last(); meta.TenantID != 3 || meta.ActorID != 7 || meta.Outcome != auditpolicy.OutcomeSuccess {
		t.Fatalf("create audit metadata = %+v", meta)
	}
	return created
}

func assertAgentHandlerReadUpdate(t *testing.T, engine *gin.Engine, idPath string, hostTwo *host.HostResponse) {
	t.Helper()
	_, env := doAgentRequest(t, engine, http.MethodGet, idPath, "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("get agent response = %+v", env)
	}
	var detail Response
	_ = json.Unmarshal(env.Data, &detail)
	if detail.Token != "" {
		t.Fatalf("detail must not echo token")
	}
	_, env = doAgentRequest(t, engine, http.MethodGet, idPath, "7", "9", "")
	if env.Code != http.StatusNotFound || env.Message != keyNotFound {
		t.Fatalf("cross-tenant get response = %+v", env)
	}
	// Update without rotating token.
	updateBody := `{"name":"handler-agent-2","hostId":` + strconv.FormatUint(hostTwo.ID, 10) + `}`
	_, env = doAgentRequest(t, engine, http.MethodPut, idPath, "7", "3", updateBody)
	if env.Code != http.StatusOK {
		t.Fatalf("update agent response = %+v", env)
	}
	var updated Response
	_ = json.Unmarshal(env.Data, &updated)
	if updated.Name != "handler-agent-2" || updated.Token != "" {
		t.Fatalf("unexpected updated agent = %+v", updated)
	}
}

func assertAgentHandlerStateAndRotate(t *testing.T, engine *gin.Engine, idPath string, created Response) {
	t.Helper()
	// State toggle and invalid state.
	_, env := doAgentRequest(t, engine, http.MethodPatch, idPath+"/state", "7", "3", `{"status":"paused"}`)
	if env.Code != http.StatusBadRequest || env.Message != keyStatusInvalid {
		t.Fatalf("invalid state response = %+v", env)
	}
	_, env = doAgentRequest(t, engine, http.MethodPatch, idPath+"/state", "7", "3", `{"status":"disabled"}`)
	if env.Code != http.StatusOK {
		t.Fatalf("disable agent response = %+v", env)
	}
	// Rotate returns one-time token.
	_, env = doAgentRequest(t, engine, http.MethodPost, idPath+"/rotate", "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("rotate agent response = %+v", env)
	}
	var rotated Response
	_ = json.Unmarshal(env.Data, &rotated)
	if rotated.Token == "" || rotated.Token == created.Token {
		t.Fatalf("unexpected rotate response = %+v", rotated)
	}
	// Invalid id parameter.
	_, env = doAgentRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/agents/abc", "7", "3", "")
	if env.Code != http.StatusBadRequest {
		t.Fatalf("invalid agent id response = %+v", env)
	}
}

func assertAgentHandlerDelete(t *testing.T, engine *gin.Engine, idPath string) {
	t.Helper()
	// Delete.
	_, env := doAgentRequest(t, engine, http.MethodDelete, idPath, "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("delete agent response = %+v", env)
	}
	_, env = doAgentRequest(t, engine, http.MethodGet, idPath, "7", "3", "")
	if env.Code != http.StatusNotFound || env.Message != keyNotFound {
		t.Fatalf("deleted agent response = %+v", env)
	}
}

func TestAgentHandlerAuthValidationCRUDAndAudit(t *testing.T) {
	capture, engine, hostOne, hostTwo := newAgentTestRouterWithHosts(t)
	assertAgentHandlerRejectsInvalidRequests(t, engine)
	created := createAgentThroughHandler(t, engine, capture, hostOne)
	idPath := "/api/v1/business/cmdb/agents/" + strconv.FormatUint(created.ID, 10)
	assertAgentHandlerReadUpdate(t, engine, idPath, hostTwo)
	assertAgentHandlerStateAndRotate(t, engine, idPath, created)
	assertAgentHandlerDelete(t, engine, idPath)
}

func TestAgentHandlerPermissionsRequireHostViewOnCreateAndUpdate(t *testing.T) {
	service := newAgentHandlerTestService(t)
	hostOne := createTestHost(t, service.db, 3, "perm-host-one", "10.71.1.11")
	hostTwo := createTestHost(t, service.db, 3, "perm-host-two", "10.71.1.12")
	engine := newAgentTestRouterWithChecker(t, service, nil, func(_ *gin.Context, permission string) bool {
		return permission != permissionHostView
	})
	_, env := doAgentRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/agents", "7", "3",
		`{"name":"perm-agent","hostId":`+strconv.FormatUint(hostOne.ID, 10)+`}`)
	if env.Code != http.StatusForbidden || env.Message != msgPermissionDeny {
		t.Fatalf("create without host:view response = %+v", env)
	}
	created, err := service.Create(context.Background(), 3, 7, Request{Name: "perm-agent", HostID: hostOne.ID}, nil)
	if err != nil {
		t.Fatalf("seed agent: %v", err)
	}
	_, env = doAgentRequest(t, engine, http.MethodPut, "/api/v1/business/cmdb/agents/"+strconv.FormatUint(created.ID, 10), "7", "3",
		`{"name":"perm-agent-2","hostId":`+strconv.FormatUint(hostTwo.ID, 10)+`}`)
	if env.Code != http.StatusForbidden || env.Message != msgPermissionDeny {
		t.Fatalf("update without host:view response = %+v", env)
	}
}

func assertAgentReportAuthRejects(t *testing.T, engine *gin.Engine, token, body string) {
	t.Helper()
	_, env := doAgentReport(t, engine, "", body)
	if env.Code != http.StatusUnauthorized || env.Message != keyUnauthorized {
		t.Fatalf("missing bearer response = %+v", env)
	}
	_, env = doAgentReport(t, engine, "pantheon_ca_wrong", body)
	if env.Code != http.StatusUnauthorized || env.Message != keyUnauthorized {
		t.Fatalf("wrong bearer response = %+v", env)
	}
	_, env = doAgentReport(t, engine, token, `not-json`)
	if env.Code != http.StatusBadRequest || env.Message != msgParamInvalid {
		t.Fatalf("malformed report body response = %+v", env)
	}
}

func reportAgentAndVerifyAck(t *testing.T, engine *gin.Engine, capture *agentAuditCapture, created *Response, body string) {
	t.Helper()
	_, env := doAgentReport(t, engine, created.Token, body)
	if env.Code != http.StatusOK {
		t.Fatalf("valid report response = %+v", env)
	}
	if meta := capture.last(); meta.TenantID != 3 || meta.ActorID != 0 || meta.Outcome != auditpolicy.OutcomeSuccess {
		t.Fatalf("report audit metadata = %+v", meta)
	}
	var ack ReportResponse
	_ = json.Unmarshal(env.Data, &ack)
	if ack.AgentID != created.ID || ack.ReportCount != 1 || ack.HostStatus != "pending" {
		t.Fatalf("unexpected report ack = %+v", ack)
	}
}

func assertAgentReportDisabledRejected(t *testing.T, service *Service, engine *gin.Engine, created *Response, body string) {
	t.Helper()
	if _, err := service.SetState(context.Background(), 3, 7, created.ID, StatusDisabled); err != nil {
		t.Fatalf("disable: %v", err)
	}
	_, env := doAgentReport(t, engine, created.Token, body)
	if env.Code != http.StatusForbidden || env.Message != keyDisabled {
		t.Fatalf("disabled report response = %+v", env)
	}
}

func assertAgentReportRetiredRejected(t *testing.T, service *Service, engine *gin.Engine, created *Response, hostRow *host.HostResponse, body string) {
	t.Helper()
	if _, err := service.SetState(context.Background(), 3, 7, created.ID, StatusActive); err != nil {
		t.Fatalf("enable: %v", err)
	}
	hostService := host.NewHostService(service.db).WithTenantContext(testTenantContext(3))
	resp, err := hostService.GetByID(hostRow.ID, nil)
	if err != nil {
		t.Fatalf("get host: %v", err)
	}
	if _, err := hostService.TransitionState(hostRow.ID, host.HostStateTransitionRequest{
		Action: host.HostTransitionRetire, ExpectedStateVersion: resp.StateVersion,
	}, "7", nil); err != nil {
		t.Fatalf("retire host: %v", err)
	}
	_, env := doAgentReport(t, engine, created.Token, body)
	if env.Code != http.StatusBadRequest || env.Message != keyHostRetired {
		t.Fatalf("retired host report response = %+v", env)
	}
}

func TestAgentReportHandlerBearerAuthAndAuditTenant(t *testing.T) {
	service := newAgentHandlerTestService(t)
	capture := &agentAuditCapture{}
	engine := newAgentTestRouter(t, service, capture)
	hostRow := createTestHost(t, service.db, 3, "report-handler-host", "10.71.2.11")
	created, err := service.Create(context.Background(), 3, 7, Request{Name: "report-handler-agent", HostID: hostRow.ID}, nil)
	if err != nil {
		t.Fatalf("seed agent: %v", err)
	}
	body := `{"agentVersion":"handler-1.0","os":"linux","osVersion":"Ubuntu 24.04","cpuCores":4,"memoryGb":8,"diskGb":100,"installedComponents":[{"name":"nginx","version":"1.25.3"}]}`
	assertAgentReportAuthRejects(t, engine, created.Token, body)
	reportAgentAndVerifyAck(t, engine, capture, created, body)
	assertAgentReportDisabledRejected(t, service, engine, created, body)
	assertAgentReportRetiredRejected(t, service, engine, created, hostRow, body)
}
