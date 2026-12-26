package filemanager

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

type fmHostResolver struct {
	tenantID uint64
	hostID   uint64
	target   *host.RemoteTarget
	calls    int
}

func (f *fmHostResolver) ResolveRemoteTarget(ctx context.Context, id uint64, _ *common.DataScopeReq) (*host.RemoteTarget, error) {
	f.calls++
	tenantCtx := tenantcontext.From(ctx)
	if tenantCtx == nil || tenantCtx.TenantID != f.tenantID || id != f.hostID {
		return nil, errors.New("business.cmdb.host.notFound")
	}
	copied := *f.target
	return &copied, nil
}

type fmFakeProvider struct {
	mu              sync.Mutex
	calls           []string
	lastTarget      remoteaccess.Target
	lastActor       string
	lastPath        string
	lastToPath      string
	list            remoteaccess.FileList
	listErr         error
	download        []byte
	downloadInfo    remoteaccess.FileInfo
	downloadClosed  bool
	uploadBody      string
	uploadSizeHint  int64
	uploadOverwrite bool
	uploadInfo      remoteaccess.FileInfo
	uploadErr       error
	opErr           error
}

func (f *fmFakeProvider) List(_ context.Context, target remoteaccess.Target, actor, virtualPath string) (remoteaccess.FileList, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, "list")
	f.lastTarget, f.lastActor, f.lastPath = target, actor, virtualPath
	return f.list, f.listErr
}

func (f *fmFakeProvider) Download(_ context.Context, target remoteaccess.Target, actor, virtualPath string) (*remoteaccess.FileDownload, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, "download")
	f.lastTarget, f.lastActor, f.lastPath = target, actor, virtualPath
	if f.uploadErr != nil {
		return nil, f.uploadErr
	}
	info := f.downloadInfo
	info.Size = int64(len(f.download))
	return &remoteaccess.FileDownload{
		Info:   info,
		Reader: bytes.NewReader(f.download),
		Close: func() error {
			f.mu.Lock()
			f.downloadClosed = true
			f.mu.Unlock()
			return nil
		},
	}, nil
}

func (f *fmFakeProvider) Upload(_ context.Context, target remoteaccess.Target, actor, virtualPath string, body io.Reader, sizeHint int64, overwrite bool) (remoteaccess.FileInfo, error) {
	data, _ := io.ReadAll(body)
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, "upload")
	f.lastTarget, f.lastActor, f.lastPath = target, actor, virtualPath
	f.uploadBody = string(data)
	f.uploadSizeHint = sizeHint
	f.uploadOverwrite = overwrite
	if f.uploadErr != nil {
		return remoteaccess.FileInfo{}, f.uploadErr
	}
	return f.uploadInfo, nil
}

func (f *fmFakeProvider) Mkdir(_ context.Context, target remoteaccess.Target, actor, virtualPath string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, "mkdir")
	f.lastTarget, f.lastActor, f.lastPath = target, actor, virtualPath
	return f.opErr
}

func (f *fmFakeProvider) Rename(_ context.Context, target remoteaccess.Target, actor, fromPath, toPath string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, "rename")
	f.lastTarget, f.lastActor, f.lastPath, f.lastToPath = target, actor, fromPath, toPath
	return f.opErr
}

func (f *fmFakeProvider) Delete(_ context.Context, target remoteaccess.Target, actor, virtualPath string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, "delete")
	f.lastTarget, f.lastActor, f.lastPath = target, actor, virtualPath
	return f.opErr
}

type fmEventSink struct {
	mu     sync.Mutex
	events []remoteaccess.Event
}

func (s *fmEventSink) Record(_ context.Context, event remoteaccess.Event) {
	s.mu.Lock()
	s.events = append(s.events, event)
	s.mu.Unlock()
}

func (s *fmEventSink) snapshot() []remoteaccess.Event {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]remoteaccess.Event(nil), s.events...)
}

type fmEnvelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

func newFMTestServer(t *testing.T, provider *fmFakeProvider, sink *fmEventSink) (*httptest.Server, *fmHostResolver, *Service) {
	t.Helper()
	resolver := &fmHostResolver{
		tenantID: 3,
		hostID:   5,
		target: &host.RemoteTarget{
			HostID:             5,
			TenantID:           3,
			Hostname:           "host-a",
			Address:            "127.0.0.1:22",
			HostKeyFingerprint: "SHA256:trusted",
			BusinessScopeID:    9,
			CredentialRefID:    11,
		},
	}
	service := NewService(resolver, provider, sink, remoteaccess.DefaultLimits())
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
	ts := httptest.NewServer(engine)
	t.Cleanup(ts.Close)
	return ts, resolver, service
}

func fmDoRequest(t *testing.T, method, url, body, user, tenantID string) (*http.Response, []byte) {
	t.Helper()
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	req, err := http.NewRequest(method, url, reader)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	if user != "" {
		req.Header.Set("X-Test-User", user)
	}
	if tenantID != "" {
		req.Header.Set("X-Test-Tenant", tenantID)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("request %s %s: %v", method, url, err)
	}
	defer func() { _ = resp.Body.Close() }()
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("read body: %v", err)
	}
	return resp, data
}

func decodeFMEnvelope(t *testing.T, data []byte) fmEnvelope {
	t.Helper()
	var env fmEnvelope
	if err := json.Unmarshal(data, &env); err != nil {
		t.Fatalf("decode envelope %q: %v", string(data), err)
	}
	return env
}

func TestFileManagerHandlerFailsClosedAndAuthorizesHost(t *testing.T) {
	provider := &fmFakeProvider{list: remoteaccess.FileList{Path: "/", Entries: []remoteaccess.FileEntry{}}}
	sink := &fmEventSink{}
	ts, _, _ := newFMTestServer(t, provider, sink)

	_, data := fmDoRequest(t, http.MethodGet, ts.URL+"/api/v1/business/cmdb/hosts/5/files?path=/", "", "", "")
	env := decodeFMEnvelope(t, data)
	if env.Code != http.StatusForbidden || env.Message != "permission.denied" {
		t.Fatalf("unauthenticated list = %+v", env)
	}
	_, data = fmDoRequest(t, http.MethodGet, ts.URL+"/api/v1/business/cmdb/hosts/99/files?path=/", "", "7", "3")
	env = decodeFMEnvelope(t, data)
	if env.Code != http.StatusNotFound || env.Message != "business.cmdb.host.notFound" {
		t.Fatalf("unauthorized host list = %+v", env)
	}
	_, data = fmDoRequest(t, http.MethodGet, ts.URL+"/api/v1/business/cmdb/hosts/5/files?path=/", "", "7", "4")
	env = decodeFMEnvelope(t, data)
	if env.Code != http.StatusNotFound || env.Message != "business.cmdb.host.notFound" {
		t.Fatalf("cross-tenant list = %+v", env)
	}
	if len(provider.calls) != 0 {
		t.Fatalf("provider called before authorization: %v", provider.calls)
	}
	events := sink.snapshot()
	if len(events) == 0 || events[len(events)-1].Result != remoteaccess.ResultRejected || events[len(events)-1].ErrorKey != "business.cmdb.host.notFound" {
		t.Fatalf("expected rejected auth event, got %+v", events)
	}

	provider.list = remoteaccess.FileList{
		Path:    "/",
		Entries: []remoteaccess.FileEntry{{Name: "readme.txt", Path: "/readme.txt", Type: "file", Size: 5}},
	}
	_, data = fmDoRequest(t, http.MethodGet, ts.URL+"/api/v1/business/cmdb/hosts/5/files?path=/", "", "7", "3")
	env = decodeFMEnvelope(t, data)
	if env.Code != http.StatusOK || env.Message != "success" {
		t.Fatalf("authorized list = %+v", env)
	}
	if provider.lastActor != "7" || provider.lastPath != "/" || provider.lastTarget.CredentialRefID != 11 || provider.lastTarget.HostKeyFingerprint != "SHA256:trusted" {
		t.Fatalf("unexpected provider invocation: actor=%q path=%q target=%+v", provider.lastActor, provider.lastPath, provider.lastTarget)
	}
}

func TestFileManagerDownloadHeadersAndStreaming(t *testing.T) {
	provider := &fmFakeProvider{
		download: []byte("hello"),
		downloadInfo: remoteaccess.FileInfo{
			Name: "文件 \"x\"\r\n.txt",
			Path: "/readme.txt",
			Type: "file",
			Size: 5,
		},
	}
	ts, _, _ := newFMTestServer(t, provider, &fmEventSink{})
	resp, data := fmDoRequest(t, http.MethodGet, ts.URL+"/api/v1/business/cmdb/hosts/5/files/download?path=/readme.txt", "", "7", "3")
	if resp.StatusCode != http.StatusOK || string(data) != "hello" {
		t.Fatalf("download status=%d body=%q", resp.StatusCode, data)
	}
	if got := resp.Header.Get("Content-Type"); got != "application/octet-stream" {
		t.Fatalf("Content-Type = %q", got)
	}
	if got := resp.Header.Get("X-Content-Type-Options"); got != "nosniff" {
		t.Fatalf("X-Content-Type-Options = %q", got)
	}
	if got := resp.Header.Get("Content-Length"); got != "5" {
		t.Fatalf("Content-Length = %q", got)
	}
	disposition := resp.Header.Get("Content-Disposition")
	if !strings.HasPrefix(disposition, `attachment; filename="`) || !strings.Contains(disposition, "filename*=UTF-8''") {
		t.Fatalf("Content-Disposition = %q", disposition)
	}
	if strings.ContainsAny(disposition, "\r\n") {
		t.Fatalf("Content-Disposition contains line break: %q", disposition)
	}
	if !strings.Contains(disposition, "%E6%96%87%E4%BB%B6") {
		t.Fatalf("expected UTF-8 filename encoding in %q", disposition)
	}
	provider.mu.Lock()
	closed := provider.downloadClosed
	provider.mu.Unlock()
	if !closed {
		t.Fatal("download reader was not closed after streaming")
	}
}

func verifyFileManagerUploadRoutes(t *testing.T, provider *fmFakeProvider, base string) {
	t.Helper()
	_, data := fmDoRequest(t, http.MethodPost, base+"/upload?path=/a.txt&overwrite=true", "payload", "7", "3")
	env := decodeFMEnvelope(t, data)
	if env.Code != http.StatusOK || env.Message != "success" {
		t.Fatalf("upload response = %+v", env)
	}
	if provider.uploadBody != "payload" || provider.uploadSizeHint != 7 || !provider.uploadOverwrite || provider.lastPath != "/a.txt" {
		t.Fatalf("unexpected upload call: body=%q hint=%d overwrite=%v path=%q", provider.uploadBody, provider.uploadSizeHint, provider.uploadOverwrite, provider.lastPath)
	}
	_, data = fmDoRequest(t, http.MethodPost, base+"/upload?path=/a.txt&overwrite=notabool", "payload", "7", "3")
	env = decodeFMEnvelope(t, data)
	if env.Code != http.StatusBadRequest || env.Message != "common.param_invalid" {
		t.Fatalf("invalid overwrite response = %+v", env)
	}
	_, data = fmDoRequest(t, http.MethodPost, base+"/directories", `{"path":"/newdir"}`, "7", "3")
	env = decodeFMEnvelope(t, data)
	if env.Code != http.StatusOK || provider.lastPath != "/newdir" {
		t.Fatalf("mkdir response=%+v path=%q", env, provider.lastPath)
	}
	_, data = fmDoRequest(t, http.MethodPost, base+"/directories", `{}`, "7", "3")
	env = decodeFMEnvelope(t, data)
	if env.Code != http.StatusBadRequest {
		t.Fatalf("mkdir invalid response = %+v", env)
	}
}

func verifyFileManagerRenameDeleteRoutes(t *testing.T, provider *fmFakeProvider, base string) {
	t.Helper()
	_, data := fmDoRequest(t, http.MethodPost, base+"/rename", `{"from":"/a.txt","to":"/b.txt"}`, "7", "3")
	env := decodeFMEnvelope(t, data)
	if env.Code != http.StatusOK || provider.lastPath != "/a.txt" || provider.lastToPath != "/b.txt" {
		t.Fatalf("rename response=%+v from=%q to=%q", env, provider.lastPath, provider.lastToPath)
	}
	_, data = fmDoRequest(t, http.MethodPost, base+"/rename", `{"from":"/a.txt"}`, "7", "3")
	env = decodeFMEnvelope(t, data)
	if env.Code != http.StatusBadRequest {
		t.Fatalf("rename invalid response = %+v", env)
	}
	_, data = fmDoRequest(t, http.MethodDelete, base+"?path=/b.txt", "", "7", "3")
	env = decodeFMEnvelope(t, data)
	if env.Code != http.StatusOK || provider.lastPath != "/b.txt" {
		t.Fatalf("delete response=%+v path=%q", env, provider.lastPath)
	}
	_, data = fmDoRequest(t, http.MethodDelete, base, "", "7", "3")
	env = decodeFMEnvelope(t, data)
	if env.Code != http.StatusBadRequest {
		t.Fatalf("delete missing path response = %+v", env)
	}
}

func verifyFileManagerErrorMapping(t *testing.T, provider *fmFakeProvider, base string) {
	t.Helper()
	// Provider error classes map to distinguishable envelope codes/messages.
	for _, tc := range []struct {
		err      error
		wantCode int
		wantKey  string
	}{
		{remoteaccess.ErrFileInvalidPath, http.StatusBadRequest, remoteaccess.KeyFileInvalidPath},
		{remoteaccess.ErrFilePathEscape, http.StatusForbidden, remoteaccess.KeyFilePathEscape},
		{remoteaccess.ErrFileNotFound, http.StatusNotFound, remoteaccess.KeyFileNotFound},
		{remoteaccess.ErrFileAlreadyExists, http.StatusInternalServerError, remoteaccess.KeyFileAlreadyExists},
		{remoteaccess.ErrFileDirectoryNotEmpty, http.StatusInternalServerError, remoteaccess.KeyFileDirectoryNotEmpty},
	} {
		provider.opErr = tc.err
		_, data := fmDoRequest(t, http.MethodDelete, base+"?path=/x", "", "7", "3")
		env := decodeFMEnvelope(t, data)
		if env.Code != tc.wantCode || env.Message != tc.wantKey {
			t.Fatalf("error %v mapped to %+v, want code %d key %s", tc.err, env, tc.wantCode, tc.wantKey)
		}
	}
}

func TestFileManagerUploadMkdirRenameDeleteRouting(t *testing.T) {
	provider := &fmFakeProvider{
		uploadInfo: remoteaccess.FileInfo{Name: "a.txt", Path: "/a.txt", Type: "file", Size: 7},
	}
	ts, _, _ := newFMTestServer(t, provider, &fmEventSink{})
	base := ts.URL + "/api/v1/business/cmdb/hosts/5/files"
	verifyFileManagerUploadRoutes(t, provider, base)
	verifyFileManagerRenameDeleteRoutes(t, provider, base)
	verifyFileManagerErrorMapping(t, provider, base)
}

func TestContentDispositionSanitizesName(t *testing.T) {
	header := contentDisposition("bad\r\n\"name\";.txt")
	if strings.ContainsAny(header, "\r\n") {
		t.Fatalf("header injection not sanitized: %q", header)
	}
	if !strings.Contains(header, "filename*=UTF-8''") {
		t.Fatalf("missing encoded filename: %q", header)
	}
	if got := contentDisposition("   "); !strings.Contains(got, `filename="download"`) {
		t.Fatalf("blank name fallback = %q", got)
	}
}

func TestFileManagerHandlersRecordMetadataAuditIdentityAndOutcome(t *testing.T) {
	gin.SetMode(gin.TestMode)
	if err := auditpolicy.RegisterMetadataOnly([]auditpolicy.Route{
		{Method: http.MethodGet, Template: "/api/v1/business/cmdb/hosts/:id/files"},
		{Method: http.MethodGet, Template: "/api/v1/business/cmdb/hosts/:id/files/download"},
		{Method: http.MethodPost, Template: "/api/v1/business/cmdb/hosts/:id/files/upload"},
		{Method: http.MethodPost, Template: "/api/v1/business/cmdb/hosts/:id/files/directories"},
		{Method: http.MethodPost, Template: "/api/v1/business/cmdb/hosts/:id/files/rename"},
		{Method: http.MethodDelete, Template: "/api/v1/business/cmdb/hosts/:id/files"},
	}); err != nil {
		t.Fatalf("register metadata-only routes: %v", err)
	}

	provider := &fmFakeProvider{
		list:         remoteaccess.FileList{Path: "/"},
		download:     []byte("hello"),
		downloadInfo: remoteaccess.FileInfo{Name: "readme.txt", Path: "/readme.txt", Type: "file", Size: 5},
		uploadInfo:   remoteaccess.FileInfo{Name: "a.txt", Path: "/a.txt", Type: "file", Size: 7},
	}
	resolver := &fmHostResolver{
		tenantID: 3,
		hostID:   5,
		target: &host.RemoteTarget{
			HostID:             5,
			TenantID:           3,
			Hostname:           "host-a",
			Address:            "127.0.0.1:22",
			HostKeyFingerprint: "SHA256:trusted",
			BusinessScopeID:    9,
			CredentialRefID:    11,
		},
	}
	service := NewService(resolver, provider, &fmEventSink{}, remoteaccess.DefaultLimits())
	var capturedMu sync.Mutex
	var captured []auditpolicy.SafeMetadata
	engine := gin.New()
	api := engine.Group("/api/v1")
	api.Use(fileManagerAuditIdentityMiddleware)
	api.Use(fileManagerAuditCaptureMiddleware(&capturedMu, &captured))
	NewHandler(service).RegisterRoutes(api.Group("/business/cmdb"))
	ts := httptest.NewServer(engine)
	t.Cleanup(ts.Close)

	base := ts.URL + "/api/v1/business/cmdb/hosts/5/files"
	cases := []struct {
		name        string
		method      string
		url         string
		body        string
		wantOutcome auditpolicy.Outcome
	}{
		{"list-success", http.MethodGet, base + "?path=/", "", auditpolicy.OutcomeSuccess},
		{"download-success", http.MethodGet, base + "/download?path=/readme.txt", "", auditpolicy.OutcomeSuccess},
		{"upload-success", http.MethodPost, base + "/upload?path=/a.txt&overwrite=false", "payload", auditpolicy.OutcomeSuccess},
		{"mkdir-success", http.MethodPost, base + "/directories", `{"path":"/d"}`, auditpolicy.OutcomeSuccess},
		{"rename-success", http.MethodPost, base + "/rename", `{"from":"/a.txt","to":"/b.txt"}`, auditpolicy.OutcomeSuccess},
		{"delete-success", http.MethodDelete, base + "?path=/a.txt", "", auditpolicy.OutcomeSuccess},
		{"denied-host-not-found", http.MethodGet, ts.URL + "/api/v1/business/cmdb/hosts/99/files?path=/", "", auditpolicy.OutcomeDenied},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			verifyFileManagerAuditCase(t, tc.name, tc.method, tc.url, tc.body, tc.wantOutcome, &capturedMu, &captured)
		})
	}
}

func fileManagerAuditIdentityMiddleware(c *gin.Context) {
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
}

func fileManagerAuditCaptureMiddleware(mu *sync.Mutex, captured *[]auditpolicy.SafeMetadata) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Next()
		meta := auditpolicy.Metadata(c)
		mu.Lock()
		*captured = append(*captured, meta)
		mu.Unlock()
	}
}

func verifyFileManagerAuditCase(t *testing.T, name, method, url, body string, wantOutcome auditpolicy.Outcome, capturedMu *sync.Mutex, captured *[]auditpolicy.SafeMetadata) {
	t.Helper()
	_, data := fmDoRequest(t, method, url, body, "7", "3")
	if name == "download-success" {
		if string(data) != "hello" {
			t.Fatalf("download body = %q, want hello", data)
		}
	} else {
		env := decodeFMEnvelope(t, data)
		if wantOutcome == auditpolicy.OutcomeSuccess && (env.Code != http.StatusOK || env.Message != "success") {
			t.Fatalf("response = %+v", env)
		}
		if wantOutcome == auditpolicy.OutcomeDenied && env.Message != "business.cmdb.host.notFound" {
			t.Fatalf("response = %+v", env)
		}
	}
	capturedMu.Lock()
	if len(*captured) == 0 {
		capturedMu.Unlock()
		t.Fatal("audit metadata was not captured")
	}
	meta := (*captured)[len(*captured)-1]
	capturedMu.Unlock()
	if meta.TenantID != 3 || meta.ActorID != 7 {
		t.Fatalf("audit metadata identity = tenant %d actor %d, want 3/7", meta.TenantID, meta.ActorID)
	}
	if meta.Outcome != wantOutcome {
		t.Fatalf("audit metadata outcome = %v, want %v", meta.Outcome, wantOutcome)
	}
}
