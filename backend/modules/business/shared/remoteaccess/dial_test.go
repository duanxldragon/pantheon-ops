package remoteaccess

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/pem"
	"errors"
	"net"
	"strings"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"golang.org/x/crypto/ssh"
)

func testPublicKeyFingerprint(t *testing.T) (string, ssh.PublicKey) {
	t.Helper()
	pub, _, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	sshPub, err := ssh.NewPublicKey(pub)
	if err != nil {
		t.Fatalf("ssh public key: %v", err)
	}
	return ssh.FingerprintSHA256(sshPub), sshPub
}

func TestVerifyHostKeyStrict(t *testing.T) {
	fingerprint, key := testPublicKeyFingerprint(t)
	otherFingerprint, _ := testPublicKeyFingerprint(t)

	if err := verifyHostKey(fingerprint, key); err != nil {
		t.Fatalf("matching fingerprint rejected: %v", err)
	}
	if err := verifyHostKey(otherFingerprint, key); !errors.Is(err, ErrHostKeyMismatch) {
		t.Fatalf("mismatched fingerprint = %v, want hostKeyMismatch", err)
	}
	if err := verifyHostKey("", key); !errors.Is(err, ErrHostKeyRequired) {
		t.Fatalf("empty fingerprint = %v, want hostKeyRequired", err)
	}
	if err := verifyHostKey(fingerprint, nil); !errors.Is(err, ErrHostKeyMismatch) {
		t.Fatalf("nil key = %v, want hostKeyMismatch", err)
	}
}

func TestResolveCredentialClassificationAndNoSecretLeak(t *testing.T) {
	ctx := context.Background()
	cases := []struct {
		name string
		ref  uint64
		res  *fakeResolver
		want error
	}{
		{"missing reference", 0, &fakeResolver{cred: validCredential()}, ErrCredentialRequired},
		{"not found", 7, &fakeResolver{err: ErrCredentialNotFound}, ErrCredentialNotFound},
		{"inactive", 7, &fakeResolver{err: ErrCredentialInactive}, ErrCredentialInactive},
		{"unsupported", 7, &fakeResolver{err: ErrCredentialUnsupported}, ErrCredentialUnsupported},
		{"decrypt failure", 7, &fakeResolver{err: errors.New("ciphertext broken")}, ErrCredentialResolveFailed},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := resolveCredential(ctx, tc.res, Target{CredentialRefID: tc.ref, BusinessScopeID: 3, DataScope: &common.DataScopeReq{}})
			if !errors.Is(err, tc.want) {
				t.Fatalf("resolveCredential error = %v, want %v", err, tc.want)
			}
			if strings.Contains(err.Error(), "ciphertext") {
				t.Fatalf("raw resolver error leaked: %v", err)
			}
		})
	}

	invalid := &fakeResolver{cred: Credential{Username: "u", AuthMode: "token", Password: "super-secret-password"}}
	_, err := resolveCredential(ctx, invalid, Target{CredentialRefID: 1})
	if !errors.Is(err, ErrCredentialUnsupported) {
		t.Fatalf("unsupported auth mode = %v", err)
	}
	if strings.Contains(err.Error(), "super-secret") {
		t.Fatalf("secret leaked in error: %v", err)
	}
}

func TestDialSSHStrictHostKeyAuthAndTimeout(t *testing.T) {
	server := startTestSSHServer(t, "correct-password")
	limits := DefaultLimits()
	limits.ConnectTimeout = 2 * time.Second
	limits.HandshakeTimeout = 2 * time.Second
	cred := Credential{Username: "tester", AuthMode: "password", Password: "correct-password"}

	client, err := dialSSH(context.Background(), Target{Address: server.addr, HostKeyFingerprint: server.fingerprint}, cred, limits)
	if err != nil {
		t.Fatalf("dial reachable server failed: %v", err)
	}
	_ = client.Close()

	otherFingerprint, _ := testPublicKeyFingerprint(t)
	_, err = dialSSH(context.Background(), Target{Address: server.addr, HostKeyFingerprint: otherFingerprint}, cred, limits)
	if !errors.Is(err, ErrHostKeyMismatch) {
		t.Fatalf("wrong host key = %v, want hostKeyMismatch", err)
	}

	_, err = dialSSH(context.Background(), Target{Address: server.addr, HostKeyFingerprint: ""}, cred, limits)
	if !errors.Is(err, ErrHostKeyRequired) {
		t.Fatalf("missing host key = %v, want hostKeyRequired", err)
	}

	wrongCred := cred
	wrongCred.Password = "wrong-password"
	_, err = dialSSH(context.Background(), Target{Address: server.addr, HostKeyFingerprint: server.fingerprint}, wrongCred, limits)
	if !errors.Is(err, ErrAuthFailed) {
		t.Fatalf("wrong password = %v, want authFailed", err)
	}
	if strings.Contains(err.Error(), "wrong-password") || strings.Contains(err.Error(), server.fingerprint) {
		t.Fatalf("sensitive detail leaked in error: %v", err)
	}

	// Closed port maps to a safe network failure.
	closedListener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	closedAddr := closedListener.Addr().String()
	_ = closedListener.Close()
	_, err = dialSSH(context.Background(), Target{Address: closedAddr, HostKeyFingerprint: server.fingerprint}, cred, limits)
	if !errors.Is(err, ErrNetworkFailed) {
		t.Fatalf("closed port = %v, want networkFailed", err)
	}

	// Cancellation wins before dialing or during the handshake.
	canceled, cancel := context.WithCancel(context.Background())
	cancel()
	_, err = dialSSH(canceled, Target{Address: server.addr, HostKeyFingerprint: server.fingerprint}, cred, limits)
	if !errors.Is(err, ErrCancelled) {
		t.Fatalf("cancelled context = %v, want cancelled", err)
	}

	// A listener that accepts but never handshakes must hit the bounded timeout.
	blackhole, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("blackhole listen: %v", err)
	}
	defer func() { _ = blackhole.Close() }()
	go func() {
		for {
			conn, err := blackhole.Accept()
			if err != nil {
				return
			}
			defer func() { _ = conn.Close() }()
		}
	}()
	shortLimits := limits
	shortLimits.ConnectTimeout = 200 * time.Millisecond
	shortLimits.HandshakeTimeout = 150 * time.Millisecond
	_, err = dialSSH(context.Background(), Target{Address: blackhole.Addr().String(), HostKeyFingerprint: server.fingerprint}, cred, shortLimits)
	if !errors.Is(err, ErrTimeout) {
		t.Fatalf("handshake timeout = %v, want timeout", err)
	}
}

func TestSSHAuthMethodsCredentialInvalid(t *testing.T) {
	_, err := sshAuthMethods(Credential{Username: "tester", AuthMode: "password", Password: ""})
	if !errors.Is(err, ErrCredentialInvalid) {
		t.Fatalf("empty password = %v", err)
	}
	_, err = sshAuthMethods(Credential{Username: "tester", AuthMode: "private_key", PrivateKey: "not-a-key"})
	if !errors.Is(err, ErrCredentialInvalid) {
		t.Fatalf("invalid key = %v", err)
	}
	_, err = sshAuthMethods(Credential{Username: "tester", AuthMode: "private_key", PrivateKey: string(pem.EncodeToMemory(&pem.Block{Type: "ENCRYPTED PRIVATE KEY", Bytes: []byte("x")}))})
	if err == nil {
		t.Fatal("expected encrypted key to be rejected")
	}
}
