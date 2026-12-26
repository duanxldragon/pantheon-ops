package remoteaccess

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeShellSession struct {
	done      chan struct{}
	closeOnce sync.Once
	mu        sync.Mutex
	reason    string
	writes    []byte
	resizes   [][2]int
}

func newFakeShellSession() *fakeShellSession {
	return &fakeShellSession{done: make(chan struct{})}
}

func (f *fakeShellSession) Read(p []byte) (int, error) {
	<-f.done
	return 0, io.EOF
}

func (f *fakeShellSession) Write(p []byte) (int, error) {
	select {
	case <-f.done:
		return 0, io.ErrClosedPipe
	default:
	}
	f.mu.Lock()
	f.writes = append(f.writes, p...)
	f.mu.Unlock()
	return len(p), nil
}

func (f *fakeShellSession) Resize(cols, rows int) error {
	select {
	case <-f.done:
		return io.ErrClosedPipe
	default:
	}
	f.mu.Lock()
	f.resizes = append(f.resizes, [2]int{cols, rows})
	f.mu.Unlock()
	return nil
}

func (f *fakeShellSession) Close() error {
	f.shutdown("client_closed")
	return nil
}

func (f *fakeShellSession) shutdown(reason string) {
	f.closeOnce.Do(func() {
		f.mu.Lock()
		f.reason = reason
		f.mu.Unlock()
		close(f.done)
	})
}

func (f *fakeShellSession) CloseReason() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.reason
}

func (f *fakeShellSession) Closed() <-chan struct{} { return f.done }

func waitSessionClosed(t *testing.T, session ShellSession, timeout time.Duration) {
	t.Helper()
	select {
	case <-session.Closed():
	case <-time.After(timeout):
		t.Fatal("session did not close within timeout")
	}
}

func TestShellProviderLimitsEventsAndSanitization(t *testing.T) {
	limits := DefaultLimits()
	limits.MaxShellsPerUser = 1
	limits.MaxShellsPerHost = 1
	limits.MaxShellsGlobal = 2
	resolver := &fakeResolver{cred: validCredential()}
	sink := &recordingSink{}
	provider := NewShellProvider(resolver, sink, limits)
	opened := 0
	var openErr error
	var lastOpts ShellOptions
	provider.open = func(_ context.Context, _ Target, _ Credential, opts ShellOptions, _ Limits) (ShellSession, error) {
		opened++
		lastOpts = opts
		if openErr != nil {
			return nil, openErr
		}
		return newFakeShellSession(), nil
	}
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 9, HostKeyFingerprint: "SHA256:trusted"}
	ctx := context.Background()

	verifyShellDefaultOpenAndLimit(ctx, t, provider, sink, target, &lastOpts, &opened)
	verifyShellHostKeyMismatchEvent(ctx, t, provider, sink, target, &openErr)
	verifyShellCredentialFailureEvent(ctx, t, provider, sink, resolver, target, &openErr)
}

func verifyShellDefaultOpenAndLimit(ctx context.Context, t *testing.T, provider *ShellProvider, sink *recordingSink, target Target, lastOpts *ShellOptions, opened *int) {
	t.Helper()
	first, err := provider.OpenShell(ctx, target, "42", ShellOptions{SessionID: "sid-1"})
	if err != nil {
		t.Fatalf("open first shell: %v", err)
	}
	if lastOpts.Term != defaultShellTerm || lastOpts.Cols != 120 || lastOpts.Rows != 36 {
		t.Fatalf("unexpected default shell options: %+v", lastOpts)
	}
	if _, err := provider.OpenShell(ctx, target, "42", ShellOptions{SessionID: "sid-2"}); !errors.Is(err, ErrTooManySessions) {
		t.Fatalf("second concurrent shell = %v, want tooManySessions", err)
	}
	if *opened != 1 {
		t.Fatalf("open called %d times, want 1", *opened)
	}
	first.(*fakeShellSession).shutdown("idle_timeout")
	closeEvent := sink.waitFor(t, func(e Event) bool {
		return e.Kind == "shell.close" && e.SessionID == "sid-1"
	})
	if closeEvent.Result != ResultTimeout || closeEvent.ErrorKey != KeyTimeout {
		t.Fatalf("unexpected close event: %+v", closeEvent)
	}
}

func verifyShellHostKeyMismatchEvent(ctx context.Context, t *testing.T, provider *ShellProvider, sink *recordingSink, target Target, openErr *error) {
	t.Helper()
	*openErr = ErrHostKeyMismatch
	if _, err := provider.OpenShell(ctx, target, "43", ShellOptions{SessionID: "sid-3"}); !errors.Is(err, ErrHostKeyMismatch) {
		t.Fatalf("host key mismatch error = %v", err)
	}
	security := sink.waitFor(t, func(e Event) bool {
		return e.Kind == "security.host_key" && e.SessionID == "sid-3"
	})
	if security.Result != ResultRejected || security.ErrorKey != KeyHostKeyMismatch {
		t.Fatalf("unexpected security event: %+v", security)
	}
	if rendered := fmt.Sprintf("%+v", security); strings.Contains(rendered, "SHA256:trusted") || strings.Contains(rendered, "correct-horse") {
		t.Fatalf("sensitive data leaked into event: %s", rendered)
	}
}

func verifyShellCredentialFailureEvent(ctx context.Context, t *testing.T, provider *ShellProvider, sink *recordingSink, resolver *fakeResolver, target Target, openErr *error) {
	t.Helper()
	*openErr = nil
	resolver.err = ErrCredentialInactive
	if _, err := provider.OpenShell(ctx, target, "44", ShellOptions{SessionID: "sid-4"}); !errors.Is(err, ErrCredentialInactive) {
		t.Fatalf("inactive credential error = %v", err)
	}
	failed := sink.waitFor(t, func(e Event) bool {
		return e.Kind == "shell.open" && e.SessionID == "sid-4" && e.Result == ResultFailed
	})
	if failed.ErrorKey != KeyCredentialInactive {
		t.Fatalf("unexpected credential failure event: %+v", failed)
	}
}

func TestShellProviderRealSSHRoundTripResizeAndClose(t *testing.T) {
	server := startTestSSHServer(t, "ssh-password")
	resolver := &fakeResolver{cred: Credential{Username: "tester", AuthMode: "password", Password: "ssh-password"}}
	sink := &recordingSink{}
	limits := DefaultLimits()
	limits.ShellIdleTimeout = 5 * time.Second
	limits.ShellMaxDuration = 10 * time.Second
	provider := NewShellProvider(resolver, sink, limits)
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 5, Address: server.addr, HostKeyFingerprint: server.fingerprint}
	session, err := provider.OpenShell(context.Background(), target, "7", ShellOptions{SessionID: "real-1", Cols: 100, Rows: 30})
	if err != nil {
		t.Fatalf("open real SSH shell: %v", err)
	}
	if _, err := session.Write([]byte("hello-utf8-你好\n")); err != nil {
		t.Fatalf("write shell: %v", err)
	}
	readDone := make(chan []byte, 1)
	readErr := make(chan error, 1)
	go func() {
		buf := make([]byte, 0, 64)
		tmp := make([]byte, 32)
		for len(buf) < len("hello-utf8-你好\n") {
			n, err := session.Read(tmp)
			buf = append(buf, tmp[:n]...)
			if err != nil {
				readErr <- err
				return
			}
		}
		readDone <- buf
	}()
	select {
	case got := <-readDone:
		if !bytes.Contains(got, []byte("hello-utf8-你好")) {
			t.Fatalf("unexpected echoed output: %q", got)
		}
	case err := <-readErr:
		t.Fatalf("read shell output: %v", err)
	case <-time.After(3 * time.Second):
		t.Fatal("timed out reading echoed shell output")
	}
	if err := session.Resize(140, 42); err != nil {
		t.Fatalf("resize shell: %v", err)
	}
	if err := session.Close(); err != nil {
		t.Fatalf("close shell: %v", err)
	}
	waitSessionClosed(t, session, 3*time.Second)
	if err := session.Resize(120, 40); !errors.Is(err, io.ErrClosedPipe) {
		t.Fatalf("resize after close = %v", err)
	}
	closeEvent := sink.waitFor(t, func(e Event) bool { return e.Kind == "shell.close" && e.SessionID == "real-1" })
	if closeEvent.Result != ResultSuccess {
		t.Fatalf("unexpected close event: %+v", closeEvent)
	}
}

func TestShellProviderIdleAndMaxDurationTimeouts(t *testing.T) {
	server := startTestSSHServer(t, "ssh-password")
	resolver := &fakeResolver{cred: Credential{Username: "tester", AuthMode: "password", Password: "ssh-password"}}
	sink := &recordingSink{}
	limits := DefaultLimits()
	limits.ShellIdleTimeout = 120 * time.Millisecond
	limits.ShellMaxDuration = 2 * time.Second
	provider := NewShellProvider(resolver, sink, limits)
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 5, Address: server.addr, HostKeyFingerprint: server.fingerprint}
	session, err := provider.OpenShell(context.Background(), target, "8", ShellOptions{SessionID: "idle-1"})
	if err != nil {
		t.Fatalf("open idle shell: %v", err)
	}
	waitSessionClosed(t, session, 3*time.Second)
	if session.CloseReason() != "idle_timeout" {
		t.Fatalf("idle close reason = %q", session.CloseReason())
	}
	event := sink.waitFor(t, func(e Event) bool { return e.Kind == "shell.close" && e.SessionID == "idle-1" })
	if event.Result != ResultTimeout || event.ErrorKey != KeyTimeout {
		t.Fatalf("unexpected idle timeout event: %+v", event)
	}

	limits.ShellIdleTimeout = 2 * time.Second
	limits.ShellMaxDuration = 150 * time.Millisecond
	provider = NewShellProvider(resolver, sink, limits)
	maxSession, err := provider.OpenShell(context.Background(), target, "9", ShellOptions{SessionID: "max-1"})
	if err != nil {
		t.Fatalf("open max-duration shell: %v", err)
	}
	waitSessionClosed(t, maxSession, 3*time.Second)
	if maxSession.CloseReason() != "max_duration" {
		t.Fatalf("max duration close reason = %q", maxSession.CloseReason())
	}
}
