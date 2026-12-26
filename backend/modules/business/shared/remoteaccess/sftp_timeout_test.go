package remoteaccess

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"net"
	"sync"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"
)

// startStalledSFTPTestServer accepts SSH sessions and password auth but never
// replies to the SFTP subsystem request, simulating a peer that stalls during
// SFTP client initialization.
func stalledSFTPPasswordCallback(password string) func(ssh.ConnMetadata, []byte) (*ssh.Permissions, error) {
	return func(meta ssh.ConnMetadata, pass []byte) (*ssh.Permissions, error) {
		if meta.User() == "tester" && string(pass) == password {
			return nil, nil
		}
		return nil, errors.New("invalid credentials")
	}
}

func handleStalledSFTPChannel(channel ssh.Channel, chReqs <-chan *ssh.Request) {
	defer func() { _ = channel.Close() }()
	for req := range chReqs {
		if req.Type == "subsystem" {
			// Stall without replying; the operation deadline or
			// cancellation must close the connection.
			continue
		}
		if req.WantReply {
			_ = req.Reply(false, nil)
		}
	}
}

func handleStalledSFTPConn(conn net.Conn, config *ssh.ServerConfig, mu *sync.Mutex, active map[net.Conn]struct{}) {
	defer func() {
		_ = conn.Close()
		mu.Lock()
		delete(active, conn)
		mu.Unlock()
	}()
	sconn, chans, reqs, err := ssh.NewServerConn(conn, config)
	if err != nil {
		return
	}
	defer func() { _ = sconn.Close() }()
	go ssh.DiscardRequests(reqs)
	for newChannel := range chans {
		if newChannel.ChannelType() != "session" {
			_ = newChannel.Reject(ssh.UnknownChannelType, "unsupported")
			continue
		}
		channel, chReqs, err := newChannel.Accept()
		if err != nil {
			continue
		}
		go handleStalledSFTPChannel(channel, chReqs)
	}
}

func acceptStalledSFTPConnections(listener net.Listener, config *ssh.ServerConfig, mu *sync.Mutex, active map[net.Conn]struct{}) {
	for {
		conn, err := listener.Accept()
		if err != nil {
			return
		}
		mu.Lock()
		active[conn] = struct{}{}
		mu.Unlock()
		go handleStalledSFTPConn(conn, config, mu, active)
	}
}

func startStalledSFTPTestServer(t *testing.T, password string) (string, string) {
	t.Helper()
	_, privateKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate host key: %v", err)
	}
	signer, err := ssh.NewSignerFromKey(privateKey)
	if err != nil {
		t.Fatalf("new signer: %v", err)
	}
	config := &ssh.ServerConfig{PasswordCallback: stalledSFTPPasswordCallback(password)}
	config.AddHostKey(signer)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	var mu sync.Mutex
	active := make(map[net.Conn]struct{})
	go acceptStalledSFTPConnections(listener, config, &mu, active)
	t.Cleanup(func() {
		_ = listener.Close()
		mu.Lock()
		for conn := range active {
			_ = conn.Close()
		}
		mu.Unlock()
	})
	return listener.Addr().String(), ssh.FingerprintSHA256(signer.PublicKey())
}

func TestOpenSFTPFileSystemBoundsInitAndCancellation(t *testing.T) {
	addr, fingerprint := startStalledSFTPTestServer(t, "correct-password")
	cred := Credential{Username: "tester", AuthMode: "password", Password: "correct-password"}
	limits := DefaultLimits()
	limits.ConnectTimeout = 2 * time.Second
	limits.HandshakeTimeout = 2 * time.Second
	limits.FileOpTimeout = 5 * time.Second
	target := Target{Address: addr, HostKeyFingerprint: fingerprint}

	timeoutCtx, cancelTimeout := context.WithTimeout(context.Background(), 500*time.Millisecond)
	started := time.Now()
	_, err := openSFTPFileSystem(timeoutCtx, target, cred, limits)
	cancelTimeout()
	if !errors.Is(err, ErrTimeout) {
		t.Fatalf("stalled SFTP init with deadline = %v, want timeout", err)
	}
	if elapsed := time.Since(started); elapsed > 3*time.Second {
		t.Fatalf("stalled SFTP init timeout took too long: %v", elapsed)
	}

	cancelCtx, cancel := context.WithCancel(context.Background())
	go func() {
		time.Sleep(100 * time.Millisecond)
		cancel()
	}()
	started = time.Now()
	_, err = openSFTPFileSystem(cancelCtx, target, cred, limits)
	if !errors.Is(err, ErrCancelled) {
		t.Fatalf("stalled SFTP init with cancellation = %v, want cancelled", err)
	}
	if elapsed := time.Since(started); elapsed > 3*time.Second {
		t.Fatalf("stalled SFTP init cancellation took too long: %v", elapsed)
	}
}
