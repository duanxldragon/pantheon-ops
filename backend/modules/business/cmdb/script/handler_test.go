package script

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"github.com/gin-gonic/gin"
)

type scriptEnvelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

type scriptAuditCapture struct {
	mu    sync.Mutex
	items []auditpolicy.SafeMetadata
}

func (c *scriptAuditCapture) append(meta auditpolicy.SafeMetadata) {
	c.mu.Lock()
	c.items = append(c.items, meta)
	c.mu.Unlock()
}

func (c *scriptAuditCapture) last() auditpolicy.SafeMetadata {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.items) == 0 {
		return auditpolicy.SafeMetadata{}
	}
	return c.items[len(c.items)-1]
}

var registerScriptAuditOnce sync.Once
var registerScriptAuditErr error

func ensureScriptAuditRoutes(t *testing.T) {
	t.Helper()
	registerScriptAuditOnce.Do(func() {
		registerScriptAuditErr = auditpolicy.RegisterMetadataOnly([]auditpolicy.Route{
			{Method: http.MethodGet, Template: "/api/v1/business/cmdb/scripts"},
			{Method: http.MethodGet, Template: "/api/v1/business/cmdb/scripts/:id"},
			{Method: http.MethodPost, Template: "/api/v1/business/cmdb/scripts"},
			{Method: http.MethodPut, Template: "/api/v1/business/cmdb/scripts/:id"},
			{Method: http.MethodDelete, Template: "/api/v1/business/cmdb/scripts/:id"},
			{Method: http.MethodPost, Template: "/api/v1/business/cmdb/hosts/:id/scripts/commands/:scriptId"},
			{Method: http.MethodPost, Template: "/api/v1/business/cmdb/hosts/:id/scripts/inspections/:scriptId"},
		})
	})
	if registerScriptAuditErr != nil {
		t.Fatalf("register metadata-only script routes: %v", registerScriptAuditErr)
	}
}

func newScriptTestRouterWithChecker(t *testing.T, service *Service, capture *scriptAuditCapture, checker PermissionChecker) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	ensureScriptAuditRoutes(t)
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
	NewHandler(service, checker).RegisterRoutes(api.Group("/business/cmdb"))
	return engine
}

func newScriptTestRouter(t *testing.T, service *Service, capture *scriptAuditCapture) *gin.Engine {
	t.Helper()
	return newScriptTestRouterWithChecker(t, service, capture, func(*gin.Context, string) bool { return true })
}

func doScriptRequest(t *testing.T, engine *gin.Engine, method, path, userID, tenantID, body string) (*httptest.ResponseRecorder, scriptEnvelope) {
	t.Helper()
	var reader *strings.Reader
	if body == "" {
		reader = strings.NewReader("")
	} else {
		reader = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, path, reader)
	req.Header.Set("Content-Type", "application/json")
	if userID != "" {
		req.Header.Set("X-Test-User", userID)
	}
	if tenantID != "" {
		req.Header.Set("X-Test-Tenant", tenantID)
	}
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	var env scriptEnvelope
	_ = json.Unmarshal(rec.Body.Bytes(), &env)
	return rec, env
}

func newHandlerTestService(t *testing.T) (*Service, *fakeCommandExecutor, *fakeInspectionExecutor) {
	t.Helper()
	db := testmysql.Open(t)
	commands := &fakeCommandExecutor{}
	inspections := &fakeInspectionExecutor{}
	service := NewService(db, commands, inspections)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate script handler service: %v", err)
	}
	if err := SeedBuiltins(db); err != nil {
		t.Fatalf("seed builtins: %v", err)
	}
	return service, commands, inspections
}

func assertScriptHandlerRejectsAndBuiltins(t *testing.T, engine *gin.Engine) {
	t.Helper()
	// Missing identity is denied before validation or persistence.
	_, env := doScriptRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/scripts", "", "3", "")
	if env.Code != http.StatusForbidden || env.Message != "permission.denied" {
		t.Fatalf("missing identity response = %+v", env)
	}
	// Malformed JSON is rejected as a request-level parameter error.
	_, env = doScriptRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/scripts", "7", "3", `not-json`)
	if env.Code != http.StatusBadRequest || env.Message != "common.param_invalid" {
		t.Fatalf("malformed JSON response = %+v", env)
	}
	// Builtin scripts are visible but immutable.
	listPath := "/api/v1/business/cmdb/scripts?keyword=uptime"
	_, env = doScriptRequest(t, engine, http.MethodGet, listPath, "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("list scripts response = %+v", env)
	}
	var listed []Response
	if err := json.Unmarshal(env.Data, &listed); err != nil || len(listed) == 0 || !listed[0].Builtin {
		t.Fatalf("decode listed scripts: %v %+v", err, listed)
	}
	builtinID := strconv.FormatUint(listed[0].ID, 10)
	_, env = doScriptRequest(t, engine, http.MethodPut, "/api/v1/business/cmdb/scripts/"+builtinID, "7", "3",
		`{"key":"uptime","name":"Hijack","kind":"command","body":"id"}`)
	if env.Code != http.StatusBadRequest || env.Message != KeyBuiltinReadonly {
		t.Fatalf("builtin update response = %+v", env)
	}
}

func createScriptThroughHandler(t *testing.T, engine *gin.Engine, capture *scriptAuditCapture) Response {
	t.Helper()
	createBody := `{"key":"echo-demo","name":"Echo Demo","description":"echo parameter","kind":"command","body":"echo {{text}}","parameters":[{"key":"text","type":"string","required":true,"maxLength":80}],"timeoutSeconds":12,"status":"active"}`
	_, env := doScriptRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/scripts", "7", "3", createBody)
	if env.Code != http.StatusOK {
		t.Fatalf("create script response = %+v", env)
	}
	var created Response
	if err := json.Unmarshal(env.Data, &created); err != nil || created.ID == 0 || created.Key != "echo-demo" || created.Version != 1 {
		t.Fatalf("decode created script: %v %+v", err, created)
	}
	if meta := capture.last(); meta.TenantID != 3 || meta.ActorID != 7 || meta.Outcome != auditpolicy.OutcomeSuccess {
		t.Fatalf("create audit metadata = %+v", meta)
	}
	return created
}

func assertScriptHandlerCRUD(t *testing.T, engine *gin.Engine, created Response) {
	t.Helper()
	idPath := "/api/v1/business/cmdb/scripts/" + strconv.FormatUint(created.ID, 10)
	_, env := doScriptRequest(t, engine, http.MethodGet, idPath, "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("get script response = %+v", env)
	}
	_, env = doScriptRequest(t, engine, http.MethodGet, idPath, "7", "9", "")
	if env.Code != http.StatusNotFound || env.Message != KeyNotFound {
		t.Fatalf("cross-tenant get response = %+v", env)
	}
	_, env = doScriptRequest(t, engine, http.MethodPut, idPath, "7", "3",
		`{"key":"echo-demo","name":"Echo Demo 2","kind":"command","body":"echo {{text}}","parameters":[{"key":"text","type":"string","required":true,"maxLength":80}],"status":"active"}`)
	if env.Code != http.StatusOK {
		t.Fatalf("update script response = %+v", env)
	}
	var updated Response
	_ = json.Unmarshal(env.Data, &updated)
	if updated.Version != 2 || updated.Name != "Echo Demo 2" {
		t.Fatalf("unexpected updated script = %+v", updated)
	}
	// Invalid script id path parameter is rejected.
	_, env = doScriptRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/scripts/abc", "7", "3", "")
	if env.Code != http.StatusBadRequest {
		t.Fatalf("invalid script id response = %+v", env)
	}
}

func assertScriptHandlerDelete(t *testing.T, engine *gin.Engine, created Response) {
	t.Helper()
	idPath := "/api/v1/business/cmdb/scripts/" + strconv.FormatUint(created.ID, 10)
	_, env := doScriptRequest(t, engine, http.MethodDelete, idPath, "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("delete script response = %+v", env)
	}
	_, env = doScriptRequest(t, engine, http.MethodGet, idPath, "7", "3", "")
	if env.Code != http.StatusNotFound {
		t.Fatalf("deleted script get response = %+v", env)
	}
}

func assertScriptHandlerRunRoute(t *testing.T, engine *gin.Engine, capture *scriptAuditCapture, created Response) {
	t.Helper()
	// Host execution route validates the script id and reports delegated results.
	runPath := "/api/v1/business/cmdb/hosts/5/scripts/commands/" + strconv.FormatUint(created.ID, 10)
	_, env := doScriptRequest(t, engine, http.MethodPost, runPath, "7", "3", `not-json`)
	if env.Code != http.StatusBadRequest {
		t.Fatalf("malformed run JSON response = %+v", env)
	}
	_, env = doScriptRequest(t, engine, http.MethodPost, runPath, "7", "3", `{"params":{"text":"hello; id"}}`)
	if env.Code != http.StatusOK {
		t.Fatalf("run command script response = %+v", env)
	}
	var runResp CommandRunResponse
	if err := json.Unmarshal(env.Data, &runResp); err != nil || runResp.ScriptKey != "echo-demo" || runResp.Stdout != "ok" {
		t.Fatalf("decode command run response: %v %+v", err, runResp)
	}
	if meta := capture.last(); meta.TenantID != 3 || meta.ActorID != 7 || meta.Outcome != auditpolicy.OutcomeSuccess {
		t.Fatalf("run audit metadata = %+v", meta)
	}
	_, env = doScriptRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/hosts/5/scripts/commands/abc", "7", "3", `{}`)
	if env.Code != http.StatusBadRequest {
		t.Fatalf("invalid run script id response = %+v", env)
	}
}

func TestScriptHandlerAuthValidationCRUDAndAudit(t *testing.T) {
	service, _, _ := newHandlerTestService(t)
	capture := &scriptAuditCapture{}
	engine := newScriptTestRouter(t, service, capture)
	assertScriptHandlerRejectsAndBuiltins(t, engine)
	created := createScriptThroughHandler(t, engine, capture)
	assertScriptHandlerCRUD(t, engine, created)
	assertScriptHandlerRunRoute(t, engine, capture, created)
	assertScriptHandlerDelete(t, engine, created)
}

func TestScriptHandlerInspectionRouteAndOwnershipErrors(t *testing.T) {
	service, commands, inspections := newHandlerTestService(t)
	engine := newScriptTestRouter(t, service, nil)

	_, env := doScriptRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/scripts", "7", "3",
		`{"key":"probe","name":"Probe","kind":"inspection","checks":[{"id":"kernel","command":"uname -s"}],"timeoutSeconds":10}`)
	if env.Code != http.StatusOK {
		t.Fatalf("create inspection script response = %+v", env)
	}
	var created Response
	_ = json.Unmarshal(env.Data, &created)
	runPath := "/api/v1/business/cmdb/hosts/5/scripts/inspections/" + strconv.FormatUint(created.ID, 10)
	_, env = doScriptRequest(t, engine, http.MethodPost, runPath, "7", "3", `{"params":{}}`)
	if env.Code != http.StatusOK {
		t.Fatalf("run inspection script response = %+v", env)
	}
	if inspections.calls != 1 || commands.calls != 0 || inspections.lastReq.Profile != "dsl:probe" {
		t.Fatalf("unexpected inspection delegation: inspections=%d commands=%d req=%+v", inspections.calls, commands.calls, inspections.lastReq)
	}
	inspections.err = errors.New("internal remote detail")
	_, env = doScriptRequest(t, engine, http.MethodPost, runPath, "7", "3", `{"params":{}}`)
	if env.Code != http.StatusInternalServerError || env.Message != KeyRequestFailed {
		t.Fatalf("internal inspection run error response = %+v", env)
	}
	inspections.err = inspection.ErrUnsupportedOS
	_, env = doScriptRequest(t, engine, http.MethodPost, runPath, "7", "3", `{"params":{}}`)
	if env.Code != http.StatusBadRequest || env.Message != inspection.KeyUnsupportedOS {
		t.Fatalf("unsupported OS inspection run response = %+v", env)
	}
	inspections.err = nil
	// Scripts owned by another tenant cannot be read/updated/deleted.
	_, env = doScriptRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/scripts/"+strconv.FormatUint(created.ID, 10), "7", "4", "")
	if env.Code != http.StatusNotFound {
		t.Fatalf("cross-tenant handler get response = %+v", env)
	}
}

func TestScriptHandlerRunRequiresViewAndMatchingExecutionPermissions(t *testing.T) {
	service, _, _ := newHandlerTestService(t)
	commandScript, err := service.Create(context.Background(), 3, 7, Request{Key: "perm-cmd", Name: "Perm Cmd", Kind: KindCommand, Body: "id"})
	if err != nil {
		t.Fatalf("create command script: %v", err)
	}
	inspectionScript, err := service.Create(context.Background(), 3, 7, Request{
		Key: "perm-inspect", Name: "Perm Inspect", Kind: KindInspection,
		Checks: []CheckDef{{ID: "kernel", Command: "uname -s"}},
	})
	if err != nil {
		t.Fatalf("create inspection script: %v", err)
	}
	builtinList, err := service.List(context.Background(), 3, ListQuery{Keyword: "linux-readiness"})
	if err != nil || len(builtinList) != 1 {
		t.Fatalf("load builtin inspection: %v %+v", err, builtinList)
	}
	builtinInspection := builtinList[0]

	type permCase struct {
		name        string
		permissions map[string]bool
		route       string
		scriptID    uint64
		wantCode    int
		wantMessage string
	}
	cases := []permCase{
		{
			name:        "command missing script view",
			permissions: map[string]bool{PermissionHostCommandExec: true},
			route:       "/api/v1/business/cmdb/hosts/5/scripts/commands/", scriptID: commandScript.ID,
			wantCode: http.StatusForbidden, wantMessage: "permission.denied",
		},
		{
			name:        "command missing command exec",
			permissions: map[string]bool{PermissionScriptView: true},
			route:       "/api/v1/business/cmdb/hosts/5/scripts/commands/", scriptID: commandScript.ID,
			wantCode: http.StatusForbidden, wantMessage: "permission.denied",
		},
		{
			name:        "command allowed",
			permissions: map[string]bool{PermissionScriptView: true, PermissionHostCommandExec: true},
			route:       "/api/v1/business/cmdb/hosts/5/scripts/commands/", scriptID: commandScript.ID,
			wantCode: http.StatusOK,
		},
		{
			name:        "inspection missing inspect",
			permissions: map[string]bool{PermissionScriptView: true, PermissionHostCommandExec: true},
			route:       "/api/v1/business/cmdb/hosts/5/scripts/inspections/", scriptID: inspectionScript.ID,
			wantCode: http.StatusForbidden, wantMessage: "permission.denied",
		},
		{
			name:        "tenant inspection missing command exec",
			permissions: map[string]bool{PermissionScriptView: true, PermissionHostInspect: true},
			route:       "/api/v1/business/cmdb/hosts/5/scripts/inspections/", scriptID: inspectionScript.ID,
			wantCode: http.StatusForbidden, wantMessage: "permission.denied",
		},
		{
			name:        "tenant inspection allowed with both",
			permissions: map[string]bool{PermissionScriptView: true, PermissionHostInspect: true, PermissionHostCommandExec: true},
			route:       "/api/v1/business/cmdb/hosts/5/scripts/inspections/", scriptID: inspectionScript.ID,
			wantCode: http.StatusOK,
		},
		{
			name:        "builtin inspection allowed without command exec",
			permissions: map[string]bool{PermissionScriptView: true, PermissionHostInspect: true},
			route:       "/api/v1/business/cmdb/hosts/5/scripts/inspections/", scriptID: builtinInspection.ID,
			wantCode: http.StatusOK,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			permissions := tc.permissions
			engine := newScriptTestRouterWithChecker(t, service, nil, func(_ *gin.Context, key string) bool {
				return permissions[key]
			})
			_, env := doScriptRequest(t, engine, http.MethodPost, tc.route+strconv.FormatUint(tc.scriptID, 10), "7", "3", `{"params":{}}`)
			if env.Code != tc.wantCode {
				t.Fatalf("code = %d message = %q, want code %d", env.Code, env.Message, tc.wantCode)
			}
			if tc.wantMessage != "" && env.Message != tc.wantMessage {
				t.Fatalf("message = %q, want %q", env.Message, tc.wantMessage)
			}
		})
	}
}
