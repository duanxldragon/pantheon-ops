package remoteaccess

import (
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"io"
	"net"
	"sync"
	"testing"

	"golang.org/x/crypto/ssh"
)

type testSSHServer struct {
	addr        string
	fingerprint string
	signer      ssh.Signer
	closeOnce   sync.Once
	listener    net.Listener
	wg          sync.WaitGroup
}

type testCommandHandler func(command string, channel ssh.Channel) uint32

func startTestSSHServer(t *testing.T, password string) *testSSHServer {
	t.Helper()
	return startTestSSHServerWithCommand(t, password, nil)
}

func startTestSSHServerWithCommand(t *testing.T, password string, command testCommandHandler) *testSSHServer {
	t.Helper()
	_, privateKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate host key: %v", err)
	}
	signer, err := ssh.NewSignerFromKey(privateKey)
	if err != nil {
		t.Fatalf("new signer: %v", err)
	}
	config := &ssh.ServerConfig{
		PasswordCallback: func(meta ssh.ConnMetadata, pass []byte) (*ssh.Permissions, error) {
			if meta.User() == "tester" && string(pass) == password {
				return nil, nil
			}
			return nil, errors.New("invalid credentials")
		},
	}
	config.AddHostKey(signer)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	server := &testSSHServer{
		addr:        listener.Addr().String(),
		fingerprint: ssh.FingerprintSHA256(signer.PublicKey()),
		signer:      signer,
		listener:    listener,
	}
	server.wg.Add(1)
	go func() {
		defer server.wg.Done()
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			server.wg.Add(1)
			go func(conn net.Conn) {
				defer server.wg.Done()
				serveTestSSHConn(conn, config, command)
			}(conn)
		}
	}()
	t.Cleanup(server.stop)
	return server
}

func (s *testSSHServer) stop() {
	s.closeOnce.Do(func() {
		_ = s.listener.Close()
		s.wg.Wait()
	})
}

func serveTestSSHConn(conn net.Conn, config *ssh.ServerConfig, command testCommandHandler) {
	sconn, chans, reqs, err := ssh.NewServerConn(conn, config)
	if err != nil {
		_ = conn.Close()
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
		go serveTestSSHSession(channel, chReqs, command)
	}
}

func handleTestSSHSessionRequest(channel ssh.Channel, req *ssh.Request) bool {
	switch req.Type {
	case "pty-req", "window-change", "env", "shell":
		if req.WantReply {
			_ = req.Reply(true, nil)
		}
		if req.Type == "shell" {
			go func() {
				_, _ = io.Copy(channel, channel)
				_ = channel.CloseWrite()
			}()
		}
		return true
	default:
		return false
	}
}

func handleTestSSHExecRequest(channel ssh.Channel, req *ssh.Request, command testCommandHandler) {
	if command == nil {
		if req.WantReply {
			_ = req.Reply(false, nil)
		}
		return
	}
	var payload struct {
		Command string
	}
	if err := ssh.Unmarshal(req.Payload, &payload); err != nil {
		if req.WantReply {
			_ = req.Reply(false, nil)
		}
		return
	}
	if req.WantReply {
		_ = req.Reply(true, nil)
	}
	go func(cmd string) {
		status := command(cmd, channel)
		_, _ = channel.SendRequest("exit-status", false, ssh.Marshal(struct {
			Status uint32
		}{Status: status}))
		_ = channel.Close()
	}(payload.Command)
}

func serveTestSSHSession(channel ssh.Channel, reqs <-chan *ssh.Request, command testCommandHandler) {
	defer func() { _ = channel.Close() }()
	for req := range reqs {
		if handleTestSSHSessionRequest(channel, req) {
			continue
		}
		if req.Type == "exec" {
			handleTestSSHExecRequest(channel, req, command)
			continue
		}
		if req.WantReply {
			_ = req.Reply(false, nil)
		}
	}
}
