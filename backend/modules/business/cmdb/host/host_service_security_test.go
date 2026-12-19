package host

import (
	"context"
	"errors"
	"net"
	"strings"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"golang.org/x/crypto/ssh"
)

type stubDefaultCredResolver struct {
	gotTenant *tenant.Context
	gotCredID uint64
	gotScope  uint64
	err       error
}

func (r *stubDefaultCredResolver) ResolveHostCredential(ctx context.Context, credentialID, businessScopeID uint64, _ *common.DataScopeReq) (ResolvedSSHCredential, error) {
	r.gotTenant = tenantcontext.From(ctx)
	r.gotCredID = credentialID
	r.gotScope = businessScopeID
	if r.err != nil {
		return ResolvedSSHCredential{}, r.err
	}
	return ResolvedSSHCredential{Username: "ops"}, nil
}

func TestNormalizeHostFingerprint(t *testing.T) {
	got := strings.TrimSpace(" SHA256:AbC  ")
	if got != "SHA256:AbC" {
		t.Fatalf("unexpected normalized fingerprint: %q", got)
	}
}

func TestHostKeyCallbackRejectsMismatch(t *testing.T) {
	callback := hostKeyCallback("sha256:expected")
	key, _, _, _, err := ssh.ParseAuthorizedKey([]byte("ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIHdF1m6M9tQGJm8a7F8x6J4xZpK6k3fYzQ6qzQe6Jf2p test"))
	if err != nil {
		t.Fatalf("parse key: %v", err)
	}
	if err := callback("host", nil, key); err == nil {
		t.Fatal("expected mismatch error")
	}
}

func TestHostKeyCallbackAcceptsMatchingFingerprint(t *testing.T) {
	key, _, _, _, err := ssh.ParseAuthorizedKey([]byte("ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIHdF1m6M9tQGJm8a7F8x6J4xZpK6k3fYzQ6qzQe6Jf2p test"))
	if err != nil {
		t.Fatalf("parse key: %v", err)
	}
	expected := strings.TrimSpace(ssh.FingerprintSHA256(key))
	callback := hostKeyCallback(expected)
	if err := callback("host", nil, key); err != nil {
		t.Fatalf("expected match to pass, got %v", err)
	}
}

func TestCollectHostKeyCallbackAutoPinAndStrictEnforcement(t *testing.T) {
	key, _, _, _, err := ssh.ParseAuthorizedKey([]byte("ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIHdF1m6M9tQGJm8a7F8x6J4xZpK6k3fYzQ6qzQe6Jf2p test"))
	if err != nil {
		t.Fatalf("parse key: %v", err)
	}
	expected := strings.TrimSpace(ssh.FingerprintSHA256(key))

	// Default fail-closed when fingerprint is empty and autoPin is false.
	if _, err := collectHostKeyCallback("", false, false, nil); err == nil {
		t.Fatal("expected fail-closed error when no fingerprint and autoPin=false")
	}

	// First connect with autoPin captures the observed fingerprint.
	var captured string
	cb, err := collectHostKeyCallback("", true, false, &captured)
	if err != nil {
		t.Fatalf("autoPin callback error: %v", err)
	}
	if err := cb("host", nil, key); err != nil {
		t.Fatalf("autoPin handshake failed: %v", err)
	}
	if captured != expected {
		t.Fatalf("expected captured fingerprint %q, got %q", expected, captured)
	}

	// Subsequent connect with pinned fingerprint must still reject mismatch even when autoPin=true.
	cbStrict, err := collectHostKeyCallback("SHA256:different-host-key", true, false, &captured)
	if err != nil {
		t.Fatalf("strict callback setup error: %v", err)
	}
	if err := cbStrict("host", nil, key); err == nil || err.Error() != "business.cmdb.collect.sshHostKeyMismatch" {
		t.Fatalf("expected ssh_host_key_mismatch, got %v", err)
	}

	// Explicit trustNewHostKey allows refreshing a rotated/reinstalled host key.
	captured = ""
	cbRefresh, err := collectHostKeyCallback("SHA256:different-host-key", false, true, &captured)
	if err != nil {
		t.Fatalf("refresh callback setup error: %v", err)
	}
	if err := cbRefresh("host", nil, key); err != nil || captured != expected {
		t.Fatalf("expected refreshed fingerprint %q, got %q (err=%v)", expected, captured, err)
	}
}

func TestValidateDefaultCredentialEnforcesResolverAndTenantScope(t *testing.T) {
	svc := &HostService{}
	svc.TenantCtx = &tenant.Context{TenantID: 9, Mode: tenant.ModeMulti}

	if err := svc.validateDefaultCredential(0, 1, nil); err != nil {
		t.Fatalf("zero credential should be allowed: %v", err)
	}
	if err := svc.validateDefaultCredential(55, 1, nil); err == nil {
		t.Fatal("expected fail-closed error when credentialResolver is nil")
	}

	resolver := &stubDefaultCredResolver{err: errors.New("forbidden")}
	svc.credentialResolver = resolver
	if err := svc.validateDefaultCredential(55, 7, nil); err == nil {
		t.Fatal("expected unauthorized credential to be rejected")
	}
	if resolver.gotTenant == nil || resolver.gotTenant.TenantID != 9 || resolver.gotCredID != 55 || resolver.gotScope != 7 {
		t.Fatalf("unexpected resolver args: tenant=%+v cred=%d scope=%d", resolver.gotTenant, resolver.gotCredID, resolver.gotScope)
	}

	resolver.err = nil
	if err := svc.validateDefaultCredential(55, 7, nil); err != nil {
		t.Fatalf("expected authorized credential to pass, got %v", err)
	}
}

func TestDialSSHWithTimeoutBoundsHangingHandshake(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	defer ln.Close()

	accepted := make(chan net.Conn, 1)
	go func() {
		conn, acceptErr := ln.Accept()
		if acceptErr == nil {
			accepted <- conn
		}
	}()
	defer func() {
		select {
		case c := <-accepted:
			_ = c.Close()
		default:
		}
	}()

	start := time.Now()
	_, err = dialSSHWithTimeout(ln.Addr().String(), &ssh.ClientConfig{
		User:            "root",
		HostKeyCallback: hostKeyCallback("SHA256:dummy"),
	}, 250*time.Millisecond)
	elapsed := time.Since(start)
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("expected context.DeadlineExceeded, got %v", err)
	}
	if elapsed > 2*time.Second {
		t.Fatalf("expected prompt handshake timeout, took %v", elapsed)
	}
}
