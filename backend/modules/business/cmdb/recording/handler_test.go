package recording

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

type recordingEnvelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

type fakeRecordingHosts struct {
	target *host.RemoteTarget
	err    error
	calls  int
	scope  *common.DataScopeReq
}

func (f *fakeRecordingHosts) ResolveRemoteTarget(_ context.Context, _ uint64, dataScope *common.DataScopeReq) (*host.RemoteTarget, error) {
	f.calls++
	f.scope = dataScope
	if f.err != nil {
		return nil, f.err
	}
	return f.target, nil
}

func newRecordingTestEngine(t *testing.T, resolver HostResolver) *gin.Engine {
	t.Helper()
	service, _ := setupRecordingTestDB(t)
	gin.SetMode(gin.TestMode)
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
		if c.GetHeader("X-Test-Scope") == "restricted" {
			c.Set(common.DataScopeContextKey, &common.DataScopeReq{UserID: 7, DeptID: 9, Mode: common.DataScopeModeDept, Resource: "host"})
		}
		c.Next()
	})
	handler := NewHandler(service)
	handler.SetHostResolver(resolver)
	handler.RegisterRoutes(api.Group("/business/cmdb"))
	return engine
}

func recordingDo(t *testing.T, engine *gin.Engine, method, path string) (*httptest.ResponseRecorder, recordingEnvelope) {
	t.Helper()
	req := httptest.NewRequest(method, path, nil)
	req.Header.Set("X-Test-User", "7")
	req.Header.Set("X-Test-Tenant", "3")
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	var env recordingEnvelope
	_ = json.Unmarshal(rec.Body.Bytes(), &env)
	return rec, env
}

func TestRecordingHostRoutesFailClosedWithoutResolver(t *testing.T) {
	engine := newRecordingTestEngine(t, nil)
	for _, path := range []string{
		"/api/v1/business/cmdb/hosts/5/recordings",
		"/api/v1/business/cmdb/hosts/5/recordings/9",
		"/api/v1/business/cmdb/hosts/5/recordings/9/replay",
	} {
		_, env := recordingDo(t, engine, http.MethodGet, path)
		if env.Code != http.StatusForbidden || env.Message != "permission.denied" {
			t.Fatalf("%s: expected fail-closed 403, got %+v", path, env)
		}
	}
}

func TestRecordingHostRoutesRejectInvisibleHost(t *testing.T) {
	resolver := &fakeRecordingHosts{err: errors.New("business.cmdb.host.notFound")}
	engine := newRecordingTestEngine(t, resolver)
	_, env := recordingDo(t, engine, http.MethodGet, "/api/v1/business/cmdb/hosts/5/recordings")
	if env.Code != http.StatusNotFound || env.Message != "business.cmdb.host.notFound" {
		t.Fatalf("invisible host env = %+v", env)
	}
	if resolver.calls != 1 {
		t.Fatalf("resolver must be checked once, got %d", resolver.calls)
	}
}

func TestRecordingHostRoutesPassDataScopeAndOwnerTenant(t *testing.T) {
	resolver := &fakeRecordingHosts{target: &host.RemoteTarget{HostID: 5, TenantID: 42}}
	engine := newRecordingTestEngine(t, resolver)
	req := httptest.NewRequest(http.MethodGet, "/api/v1/business/cmdb/hosts/5/recordings", nil)
	req.Header.Set("X-Test-User", "7")
	req.Header.Set("X-Test-Tenant", "3")
	req.Header.Set("X-Test-Scope", "restricted")
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	var env recordingEnvelope
	_ = json.Unmarshal(rec.Body.Bytes(), &env)
	if env.Code != http.StatusOK {
		t.Fatalf("authorized route must reach the service, got %+v", env)
	}
	if resolver.calls != 1 || resolver.scope == nil || resolver.scope.Mode != common.DataScopeModeDept || resolver.scope.DeptID != 9 {
		t.Fatalf("resolver did not receive caller DataScope: calls=%d scope=%+v", resolver.calls, resolver.scope)
	}
}

func TestRecordingPolicyRoutesReturnCamelCaseJSON(t *testing.T) {
	engine := newRecordingTestEngine(t, nil)
	req := httptest.NewRequest(http.MethodPut, "/api/v1/business/cmdb/recording/policy", strings.NewReader(`{"enabled":true,"retentionDays":7}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Test-User", "7")
	req.Header.Set("X-Test-Tenant", "3")
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	var env recordingEnvelope
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil || env.Code != http.StatusOK {
		t.Fatalf("update policy response = %d %s", rec.Code, rec.Body.String())
	}
	var updated map[string]any
	if err := json.Unmarshal(env.Data, &updated); err != nil {
		t.Fatalf("decode update data: %v", err)
	}
	if updated["enabled"] != true || updated["retentionDays"] != float64(7) {
		t.Fatalf("unexpected update payload: %s", env.Data)
	}
	if _, hasPascal := updated["Enabled"]; hasPascal {
		t.Fatalf("policy payload must use camelCase keys: %s", env.Data)
	}
	req = httptest.NewRequest(http.MethodGet, "/api/v1/business/cmdb/recording/policy", nil)
	req.Header.Set("X-Test-User", "7")
	req.Header.Set("X-Test-Tenant", "3")
	rec = httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil || env.Code != http.StatusOK {
		t.Fatalf("get policy response = %d %s", rec.Code, rec.Body.String())
	}
	var fetched map[string]any
	if err := json.Unmarshal(env.Data, &fetched); err != nil {
		t.Fatalf("decode get data: %v", err)
	}
	if fetched["enabled"] != true || fetched["retentionDays"] != float64(7) {
		t.Fatalf("unexpected get payload: %s", env.Data)
	}
}

func TestRecordingHostRouteRejectsMalformedHostIDBeforeResolution(t *testing.T) {
	resolver := &fakeRecordingHosts{target: &host.RemoteTarget{HostID: 5, TenantID: 3}}
	engine := newRecordingTestEngine(t, resolver)
	_, env := recordingDo(t, engine, http.MethodGet, "/api/v1/business/cmdb/hosts/abc/recordings")
	if env.Code != http.StatusBadRequest || env.Message != remote.MsgParamInvalid {
		t.Fatalf("malformed host id env = %+v", env)
	}
	if resolver.calls != 0 {
		t.Fatalf("malformed id must not invoke resolver, calls=%d", resolver.calls)
	}
}
