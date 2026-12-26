package webshell

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

type envelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

func newWSTestRouter(t *testing.T, service *Service) *gin.Engine {
	t.Helper()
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
		c.Next()
	})
	NewHandler(service).RegisterRoutes(api.Group("/business/cmdb"))
	return engine
}

func decodeEnvelope(t *testing.T, resp *http.Response) envelope {
	t.Helper()
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("read response body: %v", err)
	}
	var env envelope
	if err := json.Unmarshal(body, &env); err != nil {
		t.Fatalf("decode envelope %q: %v", string(body), err)
	}
	return env
}

func createHTTPSession(t *testing.T, ts *httptest.Server, tenantID, userID, hostID uint64) (envelope, CreateSessionResponse) {
	t.Helper()
	req, err := http.NewRequest(http.MethodPost, fmt.Sprintf("%s/api/v1/business/cmdb/hosts/%d/webshell/sessions", ts.URL, hostID), nil)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	req.Header.Set("X-Test-User", strconv.FormatUint(userID, 10))
	req.Header.Set("X-Test-Tenant", strconv.FormatUint(tenantID, 10))
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("create session request: %v", err)
	}
	env := decodeEnvelope(t, resp)
	var data CreateSessionResponse
	if len(env.Data) > 0 && string(env.Data) != "null" {
		_ = json.Unmarshal(env.Data, &data)
	}
	return env, data
}

func wsURLFor(ts *httptest.Server, path string) string {
	parsed, _ := url.Parse(ts.URL)
	parsed.Scheme = "ws"
	parsed.Path = path
	return parsed.String()
}

func dialWS(t *testing.T, ts *httptest.Server, path, userID, tenantID, origin string) (*websocket.Conn, *http.Response, error) {
	t.Helper()
	header := http.Header{}
	if userID != "" {
		header.Set("X-Test-User", userID)
	}
	if tenantID != "" {
		header.Set("X-Test-Tenant", tenantID)
	}
	if origin != "" {
		header.Set("Origin", origin)
	}
	dialer := websocket.Dialer{HandshakeTimeout: 3 * time.Second}
	return dialer.Dial(wsURLFor(ts, path), header)
}

func readWSJSON(t *testing.T, conn *websocket.Conn, timeout time.Duration) serverControl {
	t.Helper()
	_ = conn.SetReadDeadline(time.Now().Add(timeout))
	messageType, data, err := conn.ReadMessage()
	if err != nil {
		t.Fatalf("read ws message: %v", err)
	}
	if messageType != websocket.TextMessage {
		t.Fatalf("expected text control, got message type %d", messageType)
	}
	var control serverControl
	if err := json.Unmarshal(data, &control); err != nil {
		t.Fatalf("decode control %q: %v", string(data), err)
	}
	return control
}

func TestCreateSessionHandlerFailsClosedAndAuthorizesHost(t *testing.T) {
	service, _, _, _ := newTestWSFixture(t, remoteaccess.DefaultLimits())
	ts := httptest.NewServer(newWSTestRouter(t, service))
	t.Cleanup(ts.Close)

	// Missing identity context must be rejected by the handler defensively.
	resp, err := http.Post(ts.URL+"/api/v1/business/cmdb/hosts/5/webshell/sessions", "application/json", nil)
	if err != nil {
		t.Fatalf("unauth request: %v", err)
	}
	env := decodeEnvelope(t, resp)
	if env.Code != http.StatusForbidden || env.Message != "permission.denied" {
		t.Fatalf("unauthenticated create = %+v", env)
	}

	// Authenticated user without host visibility (host resolver scopes tenant/DataScope).
	env, _ = createHTTPSession(t, ts, 3, 7, 99)
	if env.Code != http.StatusNotFound || env.Message != "business.cmdb.host.notFound" {
		t.Fatalf("unauthorized host create = %+v", env)
	}
	env, _ = createHTTPSession(t, ts, 4, 7, 5)
	if env.Code != http.StatusNotFound || env.Message != "business.cmdb.host.notFound" {
		t.Fatalf("cross-tenant create = %+v", env)
	}

	env, data := createHTTPSession(t, ts, 3, 7, 5)
	if env.Code != http.StatusOK || env.Message != "success" || data.SessionID == "" {
		t.Fatalf("authorized create = %+v data=%+v", env, data)
	}
	if data.WebSocketPath != fmt.Sprintf("/api/v1/business/cmdb/hosts/5/webshell/sessions/%s/ws", data.SessionID) {
		t.Fatalf("unexpected websocket path: %q", data.WebSocketPath)
	}
}

func assertWebShellOriginRejected(t *testing.T, ts *httptest.Server, path string) {
	t.Helper()
	// Foreign Origin is rejected before upgrade.
	conn, resp, err := dialWS(t, ts, path, "7", "3", "http://evil.example")
	if err == nil {
		_ = conn.Close()
		t.Fatal("foreign origin unexpectedly upgraded")
	}
	if resp == nil {
		t.Fatalf("expected HTTP response for origin rejection: %v", err)
	}
	env := decodeEnvelope(t, resp)
	if env.Code != http.StatusForbidden || env.Message != KeyOriginDenied {
		t.Fatalf("origin rejection envelope = %+v", env)
	}
}

func assertWebShellIdentityRejected(t *testing.T, ts *httptest.Server, path string) {
	t.Helper()
	// Missing tenant identity rejects before upgrade.
	conn, resp, err := dialWS(t, ts, path, "7", "", ts.URL)
	if err == nil {
		_ = conn.Close()
		t.Fatal("missing identity unexpectedly upgraded")
	}
	if resp == nil {
		t.Fatalf("expected HTTP response for identity rejection: %v", err)
	}
	env := decodeEnvelope(t, resp)
	if env.Code != http.StatusForbidden || env.Message != "permission.denied" {
		t.Fatalf("identity rejection envelope = %+v", env)
	}
}

func attachWebShellAndReadReady(t *testing.T, ts *httptest.Server, path, sessionID string) *websocket.Conn {
	t.Helper()
	// Same-origin attach succeeds.
	conn, _, err := dialWS(t, ts, path, "7", "3", ts.URL)
	if err != nil {
		t.Fatalf("same-origin dial: %v", err)
	}
	ready := readWSJSON(t, conn, 2*time.Second)
	if ready.Type != "ready" || ready.SessionID != sessionID || ready.HostID != 5 {
		t.Fatalf("unexpected ready control: %+v", ready)
	}
	return conn
}

func assertWebShellSecondAttachRejected(t *testing.T, ts *httptest.Server, path string) {
	t.Helper()
	// Second attach is rejected while the session is already attached.
	secondConn, secondResp, secondErr := dialWS(t, ts, path, "7", "3", ts.URL)
	if secondErr == nil {
		_ = secondConn.Close()
		t.Fatal("second attach unexpectedly upgraded")
	}
	if secondResp == nil {
		t.Fatalf("expected HTTP response for one-time attach rejection: %v", secondErr)
	}
	secondEnv := decodeEnvelope(t, secondResp)
	if secondEnv.Code != http.StatusForbidden || secondEnv.Message != KeySessionUsed {
		t.Fatalf("second attach envelope = %+v", secondEnv)
	}
}

func assertWebShellBridgeControls(t *testing.T, conn *websocket.Conn, shell *wsShellSession) {
	t.Helper()
	if err := conn.WriteJSON(clientControl{Type: "input", Data: "echo hi\n"}); err != nil {
		t.Fatalf("send input: %v", err)
	}
	waitCondition(t, 2*time.Second, func() bool { return shell.inputString() == "echo hi\n" })

	shell.send("output-你好")
	_ = conn.SetReadDeadline(time.Now().Add(2 * time.Second))
	msgType, data, err := conn.ReadMessage()
	if err != nil || msgType != websocket.BinaryMessage || string(data) != "output-你好" {
		t.Fatalf("binary output = type %d data %q err %v", msgType, string(data), err)
	}

	if err := conn.WriteJSON(clientControl{Type: "resize", Cols: 100, Rows: 40}); err != nil {
		t.Fatalf("send resize: %v", err)
	}
	waitCondition(t, 2*time.Second, func() bool {
		shell.mu.Lock()
		defer shell.mu.Unlock()
		return len(shell.resizes) == 1 && shell.resizes[0] == [2]int{100, 40}
	})

	if err := conn.WriteJSON(clientControl{Type: "ping"}); err != nil {
		t.Fatalf("send ping: %v", err)
	}
	pong := readWSJSON(t, conn, 2*time.Second)
	if pong.Type != "pong" {
		t.Fatalf("unexpected pong control: %+v", pong)
	}
}

func assertWebShellProtocolViolation(t *testing.T, conn *websocket.Conn, sink *wsEventSink, sessionID string) {
	t.Helper()
	// Protocol violation: error control + policy close + session cleanup.
	if err := conn.WriteJSON(clientControl{Type: "bogus"}); err != nil {
		t.Fatalf("send invalid control: %v", err)
	}
	violation := readWSJSON(t, conn, 2*time.Second)
	if violation.Type != "error" || violation.Code != KeyProtocolInvalid {
		t.Fatalf("unexpected violation control: %+v", violation)
	}
	_ = conn.SetReadDeadline(time.Now().Add(2 * time.Second))
	if _, _, err := conn.ReadMessage(); err == nil {
		t.Fatal("expected websocket close after protocol violation")
	}
	violationEvent := sink.waitFor(t, func(e remoteaccess.Event) bool {
		return e.Kind == "webshell.protocol_violation" && e.SessionID == sessionID
	})
	if violationEvent.ErrorKey != KeyProtocolInvalid || violationEvent.Result != remoteaccess.ResultFailed {
		t.Fatalf("unexpected violation event: %+v", violationEvent)
	}
	sink.waitFor(t, func(e remoteaccess.Event) bool {
		return e.Kind == "webshell.session_closed" && e.SessionID == sessionID
	})
}

func TestAttachRejectsOriginAndAllowsOneTimeBridge(t *testing.T) {
	t.Setenv("PANTHEON_ALLOWED_ORIGINS", "")
	limits := remoteaccess.DefaultLimits()
	service, provider, _, sink := newTestWSFixture(t, limits)
	ts := httptest.NewServer(newWSTestRouter(t, service))
	t.Cleanup(ts.Close)
	_, created := createHTTPSession(t, ts, 3, 7, 5)
	path := fmt.Sprintf("/api/v1/business/cmdb/hosts/5/webshell/sessions/%s/ws", created.SessionID)

	assertWebShellOriginRejected(t, ts, path)
	assertWebShellIdentityRejected(t, ts, path)
	conn := attachWebShellAndReadReady(t, ts, path, created.SessionID)
	assertWebShellSecondAttachRejected(t, ts, path)
	shell := provider.lastSession(t)
	assertWebShellBridgeControls(t, conn, shell)
	assertWebShellProtocolViolation(t, conn, sink, created.SessionID)
}

func TestParseClientControlStrict(t *testing.T) {
	valid := []struct {
		raw  string
		want clientControl
	}{
		{`{"type":"input","data":"ls\n"}`, clientControl{Type: "input", Data: "ls\n"}},
		{`{"type":"resize","cols":120,"rows":40}`, clientControl{Type: "resize", Cols: 120, Rows: 40}},
		{`{"type":"ping"}`, clientControl{Type: "ping"}},
		{`{"type":"close"}`, clientControl{Type: "close"}},
	}
	for _, tc := range valid {
		got, ok := parseClientControl([]byte(tc.raw), 16)
		if !ok || got != tc.want {
			t.Fatalf("parseClientControl(%s) = %+v ok=%v", tc.raw, got, ok)
		}
	}
	invalid := []string{
		``, `{}`, `{"type":"unknown"}`, `{"type":"input","data":"x","extra":1}`,
		`{"type":"input","data":"0123456789abcdefg"}`, `{"type":"resize","cols":10,"rows":40}`,
		`{"type":"resize","cols":120,"rows":500}`, `{"type":"input","cols":120,"data":"x"}`,
		`{"type":"ping","data":"x"}`, `{"type":"close"} {"type":"ping"}`,
	}
	for _, raw := range invalid {
		if got, ok := parseClientControl([]byte(raw), 16); ok {
			t.Fatalf("expected invalid control %s, got %+v", raw, got)
		}
	}
}

func waitCondition(t *testing.T, timeout time.Duration, predicate func() bool) {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if predicate() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("condition not met within timeout")
}

type wsAuditCapture struct {
	mu    sync.Mutex
	items []auditpolicy.SafeMetadata
}

func (c *wsAuditCapture) append(meta auditpolicy.SafeMetadata) {
	c.mu.Lock()
	c.items = append(c.items, meta)
	c.mu.Unlock()
}

func (c *wsAuditCapture) waitFor(t *testing.T, n int) auditpolicy.SafeMetadata {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		c.mu.Lock()
		if len(c.items) >= n {
			meta := c.items[n-1]
			c.mu.Unlock()
			return meta
		}
		c.mu.Unlock()
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("audit metadata #%d was not recorded", n)
	return auditpolicy.SafeMetadata{}
}

func newWSCapturedRouter(t *testing.T, service *Service, capture *wsAuditCapture) *gin.Engine {
	t.Helper()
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
		c.Next()
	})
	api.Use(func(c *gin.Context) {
		c.Next()
		capture.append(auditpolicy.Metadata(c))
	})
	NewHandler(service).RegisterRoutes(api.Group("/business/cmdb"))
	return engine
}

func TestWebshellHandlersRecordMetadataAuditIdentityAndOutcome(t *testing.T) {
	t.Setenv("PANTHEON_ALLOWED_ORIGINS", "")
	if err := auditpolicy.RegisterMetadataOnly([]auditpolicy.Route{
		{Method: http.MethodPost, Template: "/api/v1/business/cmdb/hosts/:id/webshell/sessions"},
		{Method: http.MethodGet, Template: "/api/v1/business/cmdb/hosts/:id/webshell/sessions/:sessionId/ws"},
	}); err != nil {
		t.Fatalf("register metadata-only routes: %v", err)
	}
	service, _, _, _ := newTestWSFixture(t, remoteaccess.DefaultLimits())
	capture := &wsAuditCapture{}
	ts := httptest.NewServer(newWSCapturedRouter(t, service, capture))
	t.Cleanup(ts.Close)

	// Successful session creation records success outcome and attribution.
	env, created := createHTTPSession(t, ts, 3, 7, 5)
	if env.Code != http.StatusOK || created.SessionID == "" {
		t.Fatalf("authorized create = %+v data=%+v", env, created)
	}
	meta := capture.waitFor(t, 1)
	if meta.TenantID != 3 || meta.ActorID != 7 || meta.Outcome != auditpolicy.OutcomeSuccess {
		t.Fatalf("create audit metadata = %+v, want tenant=3 actor=7 success", meta)
	}

	// Failed session creation still attributes the authenticated caller with denied outcome.
	env, _ = createHTTPSession(t, ts, 3, 7, 99)
	if env.Code != http.StatusNotFound {
		t.Fatalf("unauthorized create = %+v", env)
	}
	meta = capture.waitFor(t, 2)
	if meta.TenantID != 3 || meta.ActorID != 7 || meta.Outcome != auditpolicy.OutcomeDenied {
		t.Fatalf("failed create audit metadata = %+v, want tenant=3 actor=7 denied", meta)
	}

	// Successful one-time WebSocket attach records success attribution after the bridge returns.
	path := fmt.Sprintf("/api/v1/business/cmdb/hosts/5/webshell/sessions/%s/ws", created.SessionID)
	conn, _, err := dialWS(t, ts, path, "7", "3", ts.URL)
	if err != nil {
		t.Fatalf("same-origin dial: %v", err)
	}
	ready := readWSJSON(t, conn, 2*time.Second)
	if ready.Type != "ready" {
		t.Fatalf("unexpected ready control: %+v", ready)
	}
	_ = conn.Close()
	meta = capture.waitFor(t, 3)
	if meta.TenantID != 3 || meta.ActorID != 7 || meta.Outcome != auditpolicy.OutcomeSuccess {
		t.Fatalf("attach audit metadata = %+v, want tenant=3 actor=7 success", meta)
	}

	// Origin rejection before upgrade attributes caller and records denied outcome.
	_, _ = createHTTPSession(t, ts, 3, 7, 5)
	_ = capture.waitFor(t, 4)
	secondPath := "/api/v1/business/cmdb/hosts/5/webshell/sessions/" + "0000000000000000000000000000abcd" + "/ws"
	_, resp, err := dialWS(t, ts, secondPath, "7", "3", "http://evil.example")
	if err == nil {
		t.Fatal("foreign origin unexpectedly upgraded")
	}
	if resp != nil {
		_ = resp.Body.Close()
	}
	meta = capture.waitFor(t, 5)
	if meta.TenantID != 3 || meta.ActorID != 7 || meta.Outcome != auditpolicy.OutcomeDenied {
		t.Fatalf("origin-denied attach audit metadata = %+v, want tenant=3 actor=7 denied", meta)
	}
}
