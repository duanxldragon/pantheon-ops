package webshell

import (
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
)

type wsHostResolver struct {
	mu       sync.Mutex
	tenantID uint64
	hostID   uint64
	target   *host.RemoteTarget
	calls    int
	err      error
}

func (f *wsHostResolver) ResolveRemoteTarget(ctx context.Context, id uint64, _ *common.DataScopeReq) (*host.RemoteTarget, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls++
	if f.err != nil {
		return nil, f.err
	}
	tenantCtx := tenantcontext.From(ctx)
	if tenantCtx == nil || (f.tenantID != 0 && tenantCtx.TenantID != f.tenantID) {
		return nil, errors.New("business.cmdb.host.notFound")
	}
	if id != f.hostID {
		return nil, errors.New("business.cmdb.host.notFound")
	}
	copied := *f.target
	return &copied, nil
}

type wsShellSession struct {
	mu        sync.Mutex
	done      chan struct{}
	closeOnce sync.Once
	reason    string
	input     []byte
	resizes   [][2]int
	output    chan []byte
	failWrite error
}

func newWsShellSession() *wsShellSession {
	return &wsShellSession{done: make(chan struct{}), output: make(chan []byte, 8)}
}

func (s *wsShellSession) Read(p []byte) (int, error) {
	select {
	case <-s.done:
		return 0, io.EOF
	case data := <-s.output:
		return copy(p, data), nil
	}
}

func (s *wsShellSession) Write(p []byte) (int, error) {
	select {
	case <-s.done:
		return 0, io.ErrClosedPipe
	default:
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.failWrite != nil {
		return 0, s.failWrite
	}
	s.input = append(s.input, p...)
	return len(p), nil
}

func (s *wsShellSession) Resize(cols, rows int) error {
	select {
	case <-s.done:
		return io.ErrClosedPipe
	default:
	}
	s.mu.Lock()
	s.resizes = append(s.resizes, [2]int{cols, rows})
	s.mu.Unlock()
	return nil
}

func (s *wsShellSession) Close() error {
	s.shutdown("client_closed")
	return nil
}

func (s *wsShellSession) shutdown(reason string) {
	s.closeOnce.Do(func() {
		s.mu.Lock()
		s.reason = reason
		s.mu.Unlock()
		close(s.done)
	})
}

func (s *wsShellSession) CloseReason() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.reason
}

func (s *wsShellSession) Closed() <-chan struct{} { return s.done }

func (s *wsShellSession) send(data string) {
	select {
	case s.output <- []byte(data):
	case <-s.done:
	}
}

func (s *wsShellSession) inputString() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return string(s.input)
}

type wsProvider struct {
	mu       sync.Mutex
	sessions []*wsShellSession
	targets  []remoteaccess.Target
	opts     []remoteaccess.ShellOptions
	openErr  error
}

func (p *wsProvider) OpenShell(_ context.Context, target remoteaccess.Target, _ string, opts remoteaccess.ShellOptions) (remoteaccess.ShellSession, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.targets = append(p.targets, target)
	p.opts = append(p.opts, opts)
	if p.openErr != nil {
		return nil, p.openErr
	}
	session := newWsShellSession()
	p.sessions = append(p.sessions, session)
	return session, nil
}

func (p *wsProvider) lastSession(t *testing.T) *wsShellSession {
	t.Helper()
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(p.sessions) == 0 {
		t.Fatal("no shell session opened")
	}
	return p.sessions[len(p.sessions)-1]
}

type wsEventSink struct {
	mu     sync.Mutex
	events []remoteaccess.Event
}

func (s *wsEventSink) Record(_ context.Context, event remoteaccess.Event) {
	s.mu.Lock()
	s.events = append(s.events, event)
	s.mu.Unlock()
}

func (s *wsEventSink) snapshot() []remoteaccess.Event {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]remoteaccess.Event(nil), s.events...)
}

func (s *wsEventSink) waitFor(t *testing.T, predicate func(remoteaccess.Event) bool) remoteaccess.Event {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		for _, event := range s.snapshot() {
			if predicate(event) {
				return event
			}
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("expected event not found; events=%+v", s.snapshot())
	return remoteaccess.Event{}
}

func tenantRequestContext(tenantID uint64) context.Context {
	return tenantcontext.With(context.Background(), &tenant.Context{TenantID: tenantID, Mode: tenant.ModeMulti})
}

func newTestWSFixture(t *testing.T, limits remoteaccess.Limits) (*Service, *wsProvider, *wsHostResolver, *wsEventSink) {
	t.Helper()
	resolver := &wsHostResolver{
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
	provider := &wsProvider{}
	sink := &wsEventSink{}
	service := NewService(resolver, provider, sink, limits)
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = service.Shutdown(ctx)
	})
	return service, provider, resolver, sink
}

func TestCreateSessionBindingConcurrencyAndMissingCredential(t *testing.T) {
	limits := remoteaccess.DefaultLimits()
	limits.MaxShellsPerUser = 1
	limits.MaxShellsPerHost = 1
	limits.MaxShellsGlobal = 2
	service, provider, resolver, sink := newTestWSFixture(t, limits)
	ctx := tenantRequestContext(3)

	resp, err := service.CreateSession(ctx, 3, 7, 5, &common.DataScopeReq{})
	if err != nil {
		t.Fatalf("create session: %v", err)
	}
	if resp.SessionID == "" || resp.HostID != 5 || resp.State != StatePending || resp.WebSocketPath == "" {
		t.Fatalf("unexpected response: %+v", resp)
	}
	verifyWebShellCreateBinding(ctx, t, service, provider, resolver, sink, resp)
	verifyWebShellInactiveCredential(ctx, t, provider)
}

func verifyWebShellCreateBinding(ctx context.Context, t *testing.T, service *Service, provider *wsProvider, resolver *wsHostResolver, sink *wsEventSink, resp *CreateSessionResponse) {
	t.Helper()
	provider.mu.Lock()
	if len(provider.targets) != 1 || provider.targets[0].CredentialRefID != 11 || provider.targets[0].HostKeyFingerprint != "SHA256:trusted" {
		t.Fatalf("unexpected provider target: %+v", provider.targets)
	}
	if len(provider.opts) != 1 || provider.opts[0].SessionID != resp.SessionID {
		t.Fatalf("unexpected provider options: %+v", provider.opts)
	}
	provider.mu.Unlock()
	if _, err := service.CreateSession(ctx, 3, 7, 5, &common.DataScopeReq{}); !errors.Is(err, ErrTooManySessions) {
		t.Fatalf("second session = %v, want tooManySessions", err)
	}
	if _, err := service.CreateSession(tenantRequestContext(4), 4, 8, 5, &common.DataScopeReq{}); err == nil || err.Error() != "business.cmdb.host.notFound" {
		t.Fatalf("cross-tenant create = %v, want host not found", err)
	}
	if resolver.calls == 0 {
		t.Fatal("host resolver was not called")
	}
	created := sink.waitFor(t, func(e remoteaccess.Event) bool {
		return e.Kind == "webshell.session_created" && e.SessionID == resp.SessionID
	})
	if created.Actor != "7" || created.HostID != 5 || created.TenantID != 3 {
		t.Fatalf("unexpected created event: %+v", created)
	}
}

func verifyWebShellInactiveCredential(ctx context.Context, t *testing.T, provider *wsProvider) {
	t.Helper()
	provider.openErr = remoteaccess.ErrCredentialInactive
	service2, provider2, _, sink2 := newTestWSFixture(t, remoteaccess.DefaultLimits())
	provider2.openErr = provider.openErr
	if _, err := service2.CreateSession(ctx, 3, 9, 5, &common.DataScopeReq{}); !errors.Is(err, remoteaccess.ErrCredentialInactive) {
		t.Fatalf("inactive credential = %v", err)
	}
	failed := sink2.waitFor(t, func(e remoteaccess.Event) bool {
		return e.Kind == "webshell.session_create" && e.Result == remoteaccess.ResultFailed
	})
	if failed.ErrorKey != remoteaccess.KeyCredentialInactive {
		t.Fatalf("unexpected failed event: %+v", failed)
	}
}

func verifyAttachBindingErrors(ctx context.Context, t *testing.T, service *Service, resp *CreateSessionResponse) {
	t.Helper()
	if _, err := service.PrepareAttach(ctx, 3, 8, 5, resp.SessionID, &common.DataScopeReq{}); !errors.Is(err, ErrSessionNotFound) {
		t.Fatalf("wrong user attach = %v", err)
	}
	if _, err := service.PrepareAttach(ctx, 3, 7, 6, resp.SessionID, &common.DataScopeReq{}); err == nil || err.Error() != "business.cmdb.host.notFound" {
		t.Fatalf("wrong host attach = %v, want host not found", err)
	}
	if _, err := service.PrepareAttach(ctx, 3, 7, 5, resp.SessionID, &common.DataScopeReq{}); err != nil {
		t.Fatalf("prepare attach: %v", err)
	}
	if _, err := service.PrepareAttach(ctx, 3, 7, 5, resp.SessionID, &common.DataScopeReq{}); !errors.Is(err, ErrSessionUsed) {
		t.Fatalf("second attach = %v, want sessionUsed", err)
	}
}

func verifyAttachCloseCleanup(ctx context.Context, t *testing.T, service *Service, provider *wsProvider, sink *wsEventSink, resp *CreateSessionResponse) {
	t.Helper()
	if !service.MarkAttached(resp.SessionID) {
		t.Fatal("mark attached failed")
	}
	sink.waitFor(t, func(e remoteaccess.Event) bool {
		return e.Kind == "webshell.session_attached" && e.SessionID == resp.SessionID
	})
	provider.lastSession(t).shutdown("client_closed")
	closed := sink.waitFor(t, func(e remoteaccess.Event) bool {
		return e.Kind == "webshell.session_closed" && e.SessionID == resp.SessionID
	})
	if closed.Result != remoteaccess.ResultSuccess {
		t.Fatalf("unexpected close event: %+v", closed)
	}
	if _, err := service.PrepareAttach(ctx, 3, 7, 5, resp.SessionID, &common.DataScopeReq{}); !errors.Is(err, ErrSessionExpired) {
		t.Fatalf("attach closed session = %v, want sessionExpired", err)
	}
}

func verifyAttachExpiry(ctx context.Context, t *testing.T, service *Service, sink *wsEventSink) {
	t.Helper()
	expiring, err := service.CreateSession(ctx, 3, 10, 5, &common.DataScopeReq{})
	if err != nil {
		t.Fatalf("create expiring session: %v", err)
	}
	time.Sleep(120 * time.Millisecond)
	expired := sink.waitFor(t, func(e remoteaccess.Event) bool {
		return e.Kind == "webshell.session_closed" && e.SessionID == expiring.SessionID
	})
	if expired.Result != remoteaccess.ResultTimeout || expired.ErrorKey != remoteaccess.KeyTimeout {
		t.Fatalf("unexpected expiry event: %+v", expired)
	}
	if _, err := service.PrepareAttach(ctx, 3, 10, 5, expiring.SessionID, &common.DataScopeReq{}); !errors.Is(err, ErrSessionExpired) {
		t.Fatalf("attach expired session = %v, want sessionExpired", err)
	}
}

func TestAttachOneTimeBindingExpiryAndClose(t *testing.T) {
	limits := remoteaccess.DefaultLimits()
	limits.AttachTimeout = 80 * time.Millisecond
	service, provider, _, sink := newTestWSFixture(t, limits)
	ctx := tenantRequestContext(3)
	resp, err := service.CreateSession(ctx, 3, 7, 5, &common.DataScopeReq{})
	if err != nil {
		t.Fatalf("create session: %v", err)
	}
	verifyAttachBindingErrors(ctx, t, service, resp)
	verifyAttachCloseCleanup(ctx, t, service, provider, sink, resp)
	verifyAttachExpiry(ctx, t, service, sink)
}

func TestCreateSessionHostKeyErrorRecordedAndNoSecretLeak(t *testing.T) {
	limits := remoteaccess.DefaultLimits()
	service, provider, _, sink := newTestWSFixture(t, limits)
	provider.openErr = remoteaccess.ErrHostKeyMismatch
	ctx := tenantRequestContext(3)
	if _, err := service.CreateSession(ctx, 3, 7, 5, &common.DataScopeReq{}); !errors.Is(err, remoteaccess.ErrHostKeyMismatch) {
		t.Fatalf("host key error = %v", err)
	}
	failed := sink.waitFor(t, func(e remoteaccess.Event) bool { return e.Kind == "webshell.session_create" })
	if failed.Result != remoteaccess.ResultFailed || failed.ErrorKey != remoteaccess.KeyHostKeyMismatch {
		t.Fatalf("unexpected event: %+v", failed)
	}
	for _, event := range sink.snapshot() {
		rendered := fmt.Sprintf("%+v", event)
		if strings.Contains(rendered, "trusted-hash") || strings.Contains(rendered, "correct-horse") {
			t.Fatalf("secret leaked into event: %s", rendered)
		}
	}
}
