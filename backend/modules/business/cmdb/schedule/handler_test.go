package schedule

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/script"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

type scheduleEnvelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

type scheduleAuditCapture struct {
	mu    sync.Mutex
	items []auditpolicy.SafeMetadata
}

func (c *scheduleAuditCapture) append(meta auditpolicy.SafeMetadata) {
	c.mu.Lock()
	c.items = append(c.items, meta)
	c.mu.Unlock()
}

func (c *scheduleAuditCapture) last() auditpolicy.SafeMetadata {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.items) == 0 {
		return auditpolicy.SafeMetadata{}
	}
	return c.items[len(c.items)-1]
}

var registerScheduleAuditOnce sync.Once
var registerScheduleAuditErr error

func ensureScheduleAuditRoutes(t *testing.T) {
	t.Helper()
	registerScheduleAuditOnce.Do(func() {
		registerScheduleAuditErr = auditpolicy.RegisterMetadataOnly([]auditpolicy.Route{
			{Method: http.MethodGet, Template: "/api/v1/business/cmdb/schedules"},
			{Method: http.MethodPost, Template: "/api/v1/business/cmdb/schedules/preview"},
			{Method: http.MethodGet, Template: "/api/v1/business/cmdb/schedules/:id"},
			{Method: http.MethodPost, Template: "/api/v1/business/cmdb/schedules"},
			{Method: http.MethodPut, Template: "/api/v1/business/cmdb/schedules/:id"},
			{Method: http.MethodDelete, Template: "/api/v1/business/cmdb/schedules/:id"},
			{Method: http.MethodPatch, Template: "/api/v1/business/cmdb/schedules/:id/state"},
			{Method: http.MethodPost, Template: "/api/v1/business/cmdb/schedules/:id/run"},
			{Method: http.MethodGet, Template: "/api/v1/business/cmdb/schedules/:id/runs"},
		})
	})
	if registerScheduleAuditErr != nil {
		t.Fatalf("register schedule metadata-only routes: %v", registerScheduleAuditErr)
	}
}

func newScheduleTestRouter(t *testing.T, service *Service, capture *scheduleAuditCapture, checker PermissionChecker) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	ensureScheduleAuditRoutes(t)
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
				mode := tenant.ModeMulti
				if id == 0 {
					mode = tenant.ModeCompat
				}
				tenant.SetGin(c, &tenant.Context{TenantID: id, Mode: mode})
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

func doScheduleRequest(t *testing.T, engine *gin.Engine, method, path, userID, tenantID, body string) (*httptest.ResponseRecorder, scheduleEnvelope) {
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
	var env scheduleEnvelope
	_ = json.Unmarshal(rec.Body.Bytes(), &env)
	return rec, env
}

func allowAllPermissions(*gin.Context, string) bool { return true }

func denyAllPermissions(*gin.Context, string) bool { return false }

func allowPermissions(perms ...string) PermissionChecker {
	allowed := make(map[string]struct{}, len(perms))
	for _, perm := range perms {
		allowed[perm] = struct{}{}
	}
	return func(_ *gin.Context, permission string) bool {
		_, ok := allowed[permission]
		return ok
	}
}

func marshalScheduleRequest(t *testing.T, req Request) string {
	t.Helper()
	raw, err := json.Marshal(req)
	if err != nil {
		t.Fatalf("marshal schedule request: %v", err)
	}
	return string(raw)
}

func assertScheduleHandlerRejectsAndPreviews(t *testing.T, engine *gin.Engine) {
	t.Helper()
	// Missing identity is denied before any validation or persistence.
	_, env := doScheduleRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/schedules", "", "3", "")
	if env.Code != http.StatusForbidden || env.Message != "permission.denied" {
		t.Fatalf("missing identity response = %+v", env)
	}
	// Malformed JSON is rejected as a request-level parameter error.
	_, env = doScheduleRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/schedules", "7", "3", "not-json")
	if env.Code != http.StatusBadRequest || env.Message != "common.param_invalid" {
		t.Fatalf("malformed JSON response = %+v", env)
	}
	// Preview validates cron/timezone and returns server-computed fire times.
	_, env = doScheduleRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/schedules/preview", "7", "3", `{"cronExpr":"bad","timezone":"UTC"}`)
	if env.Code != http.StatusBadRequest || env.Message != keyCronInvalid {
		t.Fatalf("invalid preview response = %+v", env)
	}
	_, env = doScheduleRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/schedules/preview", "7", "3", `{"cronExpr":"0 9 * * 1-5","timezone":"Asia/Shanghai"}`)
	if env.Code != http.StatusOK {
		t.Fatalf("preview response = %+v", env)
	}
	var preview PreviewResponse
	if err := json.Unmarshal(env.Data, &preview); err != nil || len(preview.NextFireAt) != 5 || preview.Timezone != "Asia/Shanghai" {
		t.Fatalf("unexpected preview data: %+v err=%v", preview, err)
	}
	// Empty list before creation.
	_, env = doScheduleRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/schedules", "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("initial list response = %+v", env)
	}
	var listed []Response
	if err := json.Unmarshal(env.Data, &listed); err != nil || len(listed) != 0 {
		t.Fatalf("initial list = %+v err=%v", listed, err)
	}
}

func createScheduleThroughHandler(t *testing.T, engine *gin.Engine, capture *scheduleAuditCapture, req Request) Response {
	t.Helper()
	// Create and verify audit safe attribution captured tenant/actor only.
	_, env := doScheduleRequest(t, engine, http.MethodPost, "/api/v1/business/cmdb/schedules", "7", "3", marshalScheduleRequest(t, req))
	if env.Code != http.StatusOK {
		t.Fatalf("create response = %+v", env)
	}
	var created Response
	if err := json.Unmarshal(env.Data, &created); err != nil || created.ID == 0 || created.Name != req.Name {
		t.Fatalf("created schedule = %+v err=%v", created, err)
	}
	meta := capture.last()
	if meta.TenantID != 3 || meta.ActorID != 7 {
		t.Fatalf("safe audit metadata = %+v, want tenant 3 actor 7", meta)
	}
	// Body content must never be captured into safe audit metadata.
	if strings.Contains(metaString(meta), "daily-uptime") || strings.Contains(metaString(meta), "uptime") {
		t.Fatalf("audit metadata leaked request body content: %s", metaString(meta))
	}
	return created
}

func assertScheduleHandlerReadIsolation(t *testing.T, engine *gin.Engine, created Response) {
	t.Helper()
	// Tenant isolation on detail and list.
	_, env := doScheduleRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/schedules/"+strconv.FormatUint(created.ID, 10), "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("get response = %+v", env)
	}
	_, env = doScheduleRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/schedules/"+strconv.FormatUint(created.ID, 10), "7", "4", "")
	if env.Code != http.StatusNotFound || env.Message != keyNotFound {
		t.Fatalf("cross-tenant get response = %+v", env)
	}
	_, env = doScheduleRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/schedules/not-a-number", "7", "3", "")
	if env.Code != http.StatusBadRequest {
		t.Fatalf("invalid id response = %+v", env)
	}
	_, env = doScheduleRequest(t, engine, http.MethodGet, "/api/v1/business/cmdb/schedules?keyword=daily&enabled=true&scriptKind=command", "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("filtered list response = %+v", env)
	}
	var listed []Response
	if err := json.Unmarshal(env.Data, &listed); err != nil || len(listed) != 1 || listed[0].ID != created.ID {
		t.Fatalf("filtered list = %+v err=%v", listed, err)
	}
}

func assertScheduleHandlerUpdateStateAndRun(t *testing.T, engine *gin.Engine, created Response, req Request) {
	t.Helper()
	idPath := "/api/v1/business/cmdb/schedules/" + strconv.FormatUint(created.ID, 10)
	// Update, state toggle, run-now and history.
	updateReq := req
	updateReq.Name = "daily-uptime-updated"
	_, env := doScheduleRequest(t, engine, http.MethodPut, idPath, "7", "3", marshalScheduleRequest(t, updateReq))
	if env.Code != http.StatusOK {
		t.Fatalf("update response = %+v", env)
	}
	var updated Response
	if err := json.Unmarshal(env.Data, &updated); err != nil || updated.Name != updateReq.Name {
		t.Fatalf("updated schedule = %+v err=%v", updated, err)
	}
	_, env = doScheduleRequest(t, engine, http.MethodPatch, idPath+"/state", "7", "3", `{}`)
	if env.Code != http.StatusBadRequest {
		t.Fatalf("missing enabled state response = %+v", env)
	}
	_, env = doScheduleRequest(t, engine, http.MethodPatch, idPath+"/state", "7", "3", `{"enabled":false}`)
	if env.Code != http.StatusOK {
		t.Fatalf("disable response = %+v", env)
	}
	var disabled Response
	if err := json.Unmarshal(env.Data, &disabled); err != nil || disabled.Enabled || disabled.NextFireAt != nil {
		t.Fatalf("disabled schedule = %+v err=%v", disabled, err)
	}
	_, env = doScheduleRequest(t, engine, http.MethodPost, idPath+"/run", "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("run-now response = %+v", env)
	}
	var run RunResponse
	if err := json.Unmarshal(env.Data, &run); err != nil || run.Status != StatusSuccess || run.HostCount != 2 || len(run.HostResults) != 2 {
		t.Fatalf("run-now data = %+v err=%v", run, err)
	}
	if strings.Contains(string(env.Data), "RAW-SECRET") {
		t.Fatalf("run-now response leaked raw output: %s", env.Data)
	}
	_, env = doScheduleRequest(t, engine, http.MethodGet, idPath+"/runs?limit=10", "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("runs response = %+v", env)
	}
	var runs []RunResponse
	if err := json.Unmarshal(env.Data, &runs); err != nil || len(runs) != 1 || runs[0].ID != run.ID {
		t.Fatalf("runs data = %+v err=%v", runs, err)
	}
	_, env = doScheduleRequest(t, engine, http.MethodGet, idPath+"/runs?limit=bad", "7", "3", "")
	if env.Code != http.StatusBadRequest {
		t.Fatalf("invalid run limit response = %+v", env)
	}
}

func assertScheduleHandlerDelete(t *testing.T, engine *gin.Engine, created Response) {
	t.Helper()
	idPath := "/api/v1/business/cmdb/schedules/" + strconv.FormatUint(created.ID, 10)
	// Delete removes the job and history; a second delete is not found.
	_, env := doScheduleRequest(t, engine, http.MethodDelete, idPath, "7", "4", "")
	if env.Code != http.StatusNotFound {
		t.Fatalf("cross-tenant delete response = %+v", env)
	}
	_, env = doScheduleRequest(t, engine, http.MethodDelete, idPath, "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("delete response = %+v", env)
	}
	_, env = doScheduleRequest(t, engine, http.MethodGet, idPath+"/runs", "7", "3", "")
	if env.Code != http.StatusNotFound {
		t.Fatalf("runs after delete response = %+v", env)
	}
}

func TestScheduleHandlerAuthCRUDRunAndAudit(t *testing.T) {
	svc, _, _, _ := newScheduleTestService(t)
	capture := &scheduleAuditCapture{}
	engine := newScheduleTestRouter(t, svc, capture, allowAllPermissions)
	assertScheduleHandlerRejectsAndPreviews(t, engine)
	req := validScheduleRequest()
	created := createScheduleThroughHandler(t, engine, capture, req)
	assertScheduleHandlerReadIsolation(t, engine, created)
	assertScheduleHandlerUpdateStateAndRun(t, engine, created, req)
	assertScheduleHandlerDelete(t, engine, created)
}

func metaString(meta auditpolicy.SafeMetadata) string {
	raw, _ := json.Marshal(meta)
	return string(raw)
}

func assertScheduleCreatePermissions(t *testing.T, svc *Service, baseReq Request) {
	t.Helper()
	// Command script requires script:view + host:command-exec.
	engineNoExec := newScheduleTestRouter(t, svc, nil, allowPermissions(script.PermissionScriptView, script.PermissionHostInspect))
	_, env := doScheduleRequest(t, engineNoExec, http.MethodPost, "/api/v1/business/cmdb/schedules", "7", "3", marshalScheduleRequest(t, baseReq))
	if env.Code != http.StatusForbidden || env.Message != "permission.denied" {
		t.Fatalf("command create without command-exec = %+v", env)
	}
	var count int64
	if err := svc.db.Model(&Job{}).Count(&count).Error; err != nil || count != 0 {
		t.Fatalf("unauthorized create persisted jobs = %d err=%v", count, err)
	}
	// Missing script:view is also denied even if execution permissions exist.
	engineNoView := newScheduleTestRouter(t, svc, nil, allowPermissions(script.PermissionHostCommandExec))
	_, env = doScheduleRequest(t, engineNoView, http.MethodPost, "/api/v1/business/cmdb/schedules", "7", "3", marshalScheduleRequest(t, baseReq))
	if env.Code != http.StatusForbidden {
		t.Fatalf("command create without script:view = %+v", env)
	}
	// Built-in inspection only needs script:view + host:inspect.
	inspectReq := baseReq
	inspectReq.Name = "builtin-inspection"
	inspectReq.ScriptID = 3
	_, env = doScheduleRequest(t, engineNoExec, http.MethodPost, "/api/v1/business/cmdb/schedules", "7", "3", marshalScheduleRequest(t, inspectReq))
	if env.Code != http.StatusOK {
		t.Fatalf("builtin inspection create = %+v", env)
	}
	// Tenant-authored inspection DSL checks are arbitrary commands, requiring
	// host:command-exec in addition to host:inspect.
	tenantInspectReq := baseReq
	tenantInspectReq.Name = "tenant-inspection-perm"
	tenantInspectReq.ScriptID = 4
	_, env = doScheduleRequest(t, engineNoExec, http.MethodPost, "/api/v1/business/cmdb/schedules", "7", "3", marshalScheduleRequest(t, tenantInspectReq))
	if env.Code != http.StatusForbidden {
		t.Fatalf("tenant inspection create without command-exec = %+v", env)
	}
}

func TestScheduleHandlerScriptPermissionMatrix(t *testing.T) {
	svc, _, _, _ := newScheduleTestService(t)
	baseReq := validScheduleRequest()
	assertScheduleCreatePermissions(t, svc, baseReq)

	// Create a disabled command job with full permissions for read/run checks.
	full := newScheduleTestRouter(t, svc, nil, allowAllPermissions)
	commandReq := baseReq
	commandReq.Name = "perm-command"
	commandReq.Enabled = false
	_, env := doScheduleRequest(t, full, http.MethodPost, "/api/v1/business/cmdb/schedules", "7", "3", marshalScheduleRequest(t, commandReq))
	if env.Code != http.StatusOK {
		t.Fatalf("command create with permissions = %+v", env)
	}
	var job Response
	if err := json.Unmarshal(env.Data, &job); err != nil || job.ID == 0 {
		t.Fatalf("created command job = %+v err=%v", job, err)
	}
	idPath := "/api/v1/business/cmdb/schedules/" + strconv.FormatUint(job.ID, 10)
	engineNoExec := newScheduleTestRouter(t, svc, nil, allowPermissions(script.PermissionScriptView, script.PermissionHostInspect))

	// Update, enable and run-now all enforce script execution permissions.
	_, env = doScheduleRequest(t, engineNoExec, http.MethodPut, idPath, "7", "3", marshalScheduleRequest(t, commandReq))
	if env.Code != http.StatusForbidden {
		t.Fatalf("command update without command-exec = %+v", env)
	}
	_, env = doScheduleRequest(t, engineNoExec, http.MethodPatch, idPath+"/state", "7", "3", `{"enabled":true}`)
	if env.Code != http.StatusForbidden {
		t.Fatalf("enable without command-exec = %+v", env)
	}
	_, env = doScheduleRequest(t, engineNoExec, http.MethodPost, idPath+"/run", "7", "3", "")
	if env.Code != http.StatusForbidden {
		t.Fatalf("run-now without command-exec = %+v", env)
	}
	// Disabling requires only the base schedule:update route permission, not
	// script execution permission.
	_, env = doScheduleRequest(t, engineNoExec, http.MethodPatch, idPath+"/state", "7", "3", `{"enabled":false}`)
	if env.Code != http.StatusOK {
		t.Fatalf("disable without exec permission = %+v", env)
	}
	// Run-now with full permissions records the run.
	_, env = doScheduleRequest(t, full, http.MethodPost, idPath+"/run", "7", "3", "")
	if env.Code != http.StatusOK {
		t.Fatalf("run-now with permissions = %+v", env)
	}
	// Empty checker also denies run-now entirely.
	denied := newScheduleTestRouter(t, svc, nil, denyAllPermissions)
	_, env = doScheduleRequest(t, denied, http.MethodPost, idPath+"/run", "7", "3", "")
	if env.Code != http.StatusForbidden {
		t.Fatalf("run-now denied all = %+v", env)
	}
}
