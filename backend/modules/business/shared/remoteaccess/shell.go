package remoteaccess

import (
	"context"
	"io"
	"regexp"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/crypto/ssh"
)

const (
	shellOpOpen      = "shell.open"
	defaultShellTerm = "xterm-256color"
	minShellCols     = 20
	maxShellCols     = 500
	minShellRows     = 5
	maxShellRows     = 200
)

var shellTermPattern = regexp.MustCompile(`^[A-Za-z0-9._-]{1,32}$`)

// ShellProvider is the default ShellSessionProvider implementation. It
// resolves credentials per request, enforces strict host-key verification and
// bounds concurrent sessions per user, per host and globally.
type ShellProvider struct {
	credentials CredentialResolver
	events      EventSink
	limits      Limits

	mu      sync.Mutex
	active  int
	perUser map[string]int
	perHost map[hostKey]int

	open func(ctx context.Context, target Target, credential Credential, opts ShellOptions, limits Limits) (ShellSession, error)
}

type hostKey struct {
	tenantID uint64
	hostID   uint64
}

// NewShellProvider constructs a bounded shell provider over an injected
// credential resolver and metadata-only event sink.
func NewShellProvider(credentials CredentialResolver, events EventSink, limits Limits) *ShellProvider {
	return &ShellProvider{
		credentials: credentials,
		events:      events,
		limits:      limits.normalized(),
		perUser:     make(map[string]int),
		perHost:     make(map[hostKey]int),
		open:        openSSHShell,
	}
}

// Limits returns the normalized limits applied by the provider.
func (p *ShellProvider) Limits() Limits {
	if p == nil {
		return DefaultLimits()
	}
	return p.limits
}

func (p *ShellProvider) acquire(actor string, target Target) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.active >= p.limits.MaxShellsGlobal {
		return ErrTooManySessions
	}
	if p.perUser[actor] >= p.limits.MaxShellsPerUser {
		return ErrTooManySessions
	}
	key := hostKey{tenantID: target.TenantID, hostID: target.HostID}
	if p.perHost[key] >= p.limits.MaxShellsPerHost {
		return ErrTooManySessions
	}
	p.active++
	p.perUser[actor]++
	p.perHost[key]++
	return nil
}

func (p *ShellProvider) release(actor string, target Target) {
	p.mu.Lock()
	defer p.mu.Unlock()
	key := hostKey{tenantID: target.TenantID, hostID: target.HostID}
	if p.active > 0 {
		p.active--
	}
	if p.perUser[actor] > 0 {
		p.perUser[actor]--
		if p.perUser[actor] == 0 {
			delete(p.perUser, actor)
		}
	}
	if p.perHost[key] > 0 {
		p.perHost[key]--
		if p.perHost[key] == 0 {
			delete(p.perHost, key)
		}
	}
}

func normalizeShellOptions(opts ShellOptions, limits Limits) ShellOptions {
	if !shellTermPattern.MatchString(opts.Term) {
		opts.Term = defaultShellTerm
	}
	if opts.Cols < minShellCols || opts.Cols > maxShellCols {
		if opts.Cols <= 0 {
			opts.Cols = 120
		} else if opts.Cols < minShellCols {
			opts.Cols = minShellCols
		} else {
			opts.Cols = maxShellCols
		}
	}
	if opts.Rows < minShellRows || opts.Rows > maxShellRows {
		if opts.Rows <= 0 {
			opts.Rows = 36
		} else if opts.Rows < minShellRows {
			opts.Rows = minShellRows
		} else {
			opts.Rows = maxShellRows
		}
	}
	if opts.IdleTimeout <= 0 || opts.IdleTimeout > limits.ShellIdleTimeout {
		opts.IdleTimeout = limits.ShellIdleTimeout
	}
	if opts.MaxDuration <= 0 || opts.MaxDuration > limits.ShellMaxDuration {
		opts.MaxDuration = limits.ShellMaxDuration
	}
	if opts.AttachExpiry <= 0 || opts.AttachExpiry > limits.AttachTimeout {
		opts.AttachExpiry = limits.AttachTimeout
	}
	return opts
}

// OpenShell resolves credentials, enforces concurrency limits, opens a
// strictly verified SSH PTY session and returns a bounded shell session.
func (p *ShellProvider) OpenShell(ctx context.Context, target Target, actor string, opts ShellOptions) (ShellSession, error) {
	if p == nil {
		return nil, ErrConnectionFailed
	}
	if ctx == nil {
		ctx = context.Background()
	}
	opts = normalizeShellOptions(opts, p.limits)
	started := time.Now()
	baseEvent := Event{
		TenantID:  target.TenantID,
		HostID:    target.HostID,
		Actor:     actor,
		SessionID: opts.SessionID,
		Kind:      shellOpOpen,
		Operation: shellOpOpen,
	}
	credential, err := resolveCredential(ctx, p.credentials, target)
	if err != nil {
		result, key := eventResult(err)
		baseEvent.Result = result
		baseEvent.ErrorKey = key
		baseEvent.DurationMs = time.Since(started).Milliseconds()
		recordEvent(ctx, p.events, baseEvent)
		return nil, err
	}
	if err := p.acquire(actor, target); err != nil {
		baseEvent.Result = ResultRejected
		baseEvent.ErrorKey = KeyOf(err)
		baseEvent.DurationMs = time.Since(started).Milliseconds()
		recordEvent(ctx, p.events, baseEvent)
		return nil, err
	}
	session, err := p.open(ctx, target, credential, opts, p.limits)
	if err != nil {
		p.release(actor, target)
		result, key := eventResult(err)
		baseEvent.Result = result
		baseEvent.ErrorKey = key
		baseEvent.DurationMs = time.Since(started).Milliseconds()
		recordEvent(ctx, p.events, baseEvent)
		recordHostKeyEvent(ctx, p.events, target, actor, opts.SessionID, shellOpOpen, err)
		return nil, err
	}
	baseEvent.Result = ResultSuccess
	baseEvent.DurationMs = time.Since(started).Milliseconds()
	recordEvent(ctx, p.events, baseEvent)
	go func() {
		<-session.Closed()
		p.release(actor, target)
		reason := session.CloseReason()
		result, key := eventResultForClose(reason)
		recordEvent(context.Background(), p.events, Event{
			TenantID:   target.TenantID,
			HostID:     target.HostID,
			Actor:      actor,
			SessionID:  opts.SessionID,
			Kind:       "shell.close",
			Operation:  "shell.close",
			Result:     result,
			ErrorKey:   key,
			DurationMs: time.Since(started).Milliseconds(),
		})
	}()
	return session, nil
}

func openSSHShell(ctx context.Context, target Target, credential Credential, opts ShellOptions, limits Limits) (ShellSession, error) {
	setupCtx, cancel := context.WithTimeout(ctx, limits.ConnectTimeout+limits.HandshakeTimeout)
	defer cancel()
	client, err := dialSSH(setupCtx, target, credential, limits)
	if err != nil {
		return nil, err
	}
	stopSetup := context.AfterFunc(setupCtx, func() {
		_ = client.Close()
	})
	session, err := client.NewSession()
	if err != nil {
		stopSetup()
		_ = client.Close()
		if setupCtx.Err() != nil {
			return nil, classifyContextError(ctx, setupCtx.Err())
		}
		return nil, ErrConnectionFailed
	}
	fail := func(err error) (ShellSession, error) {
		stopSetup()
		_ = session.Close()
		_ = client.Close()
		if setupCtx.Err() != nil {
			return nil, classifyContextError(ctx, setupCtx.Err())
		}
		return nil, err
	}
	if err := session.RequestPty(opts.Term, opts.Rows, opts.Cols, ssh.TerminalModes{
		ssh.ECHO:          1,
		ssh.TTY_OP_ISPEED: 14400,
		ssh.TTY_OP_OSPEED: 14400,
	}); err != nil {
		return fail(ErrConnectionFailed)
	}
	stdin, err := session.StdinPipe()
	if err != nil {
		return fail(ErrConnectionFailed)
	}
	stdout, err := session.StdoutPipe()
	if err != nil {
		return fail(ErrConnectionFailed)
	}
	if err := session.Shell(); err != nil {
		return fail(ErrConnectionFailed)
	}
	if !stopSetup() && setupCtx.Err() != nil {
		_ = session.Close()
		_ = client.Close()
		return nil, classifyContextError(ctx, setupCtx.Err())
	}
	if setupCtx.Err() != nil {
		_ = session.Close()
		_ = client.Close()
		return nil, classifyContextError(ctx, setupCtx.Err())
	}
	shell := &sshShellSession{
		client:      client,
		session:     session,
		stdin:       stdin,
		stdout:      stdout,
		done:        make(chan struct{}),
		started:     time.Now(),
		idleTimeout: opts.IdleTimeout,
		maxDuration: opts.MaxDuration,
	}
	shell.lastActivity.Store(time.Now().UnixNano())
	go shell.waitRemote()
	go shell.monitorLimits()
	return shell, nil
}

type sshShellSession struct {
	client    *ssh.Client
	session   *ssh.Session
	stdin     io.WriteCloser
	stdout    io.Reader
	done      chan struct{}
	closeOnce sync.Once
	started   time.Time

	idleTimeout time.Duration
	maxDuration time.Duration

	lastActivity atomic.Int64
	reasonMu     sync.Mutex
	reason       string
}

func (s *sshShellSession) waitRemote() {
	_ = s.session.Wait()
	s.shutdown("remote_exit")
}

func (s *sshShellSession) monitorLimits() {
	interval := minDuration(s.idleTimeout, s.maxDuration)
	if interval <= 0 {
		interval = time.Second
	}
	interval /= 10
	if interval > 500*time.Millisecond {
		interval = 500 * time.Millisecond
	}
	if interval < 20*time.Millisecond {
		interval = 20 * time.Millisecond
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-s.done:
			return
		case now := <-ticker.C:
			if s.maxDuration > 0 && now.Sub(s.started) >= s.maxDuration {
				s.shutdown("max_duration")
				return
			}
			if s.idleTimeout > 0 {
				last := time.Unix(0, s.lastActivity.Load())
				if now.Sub(last) >= s.idleTimeout {
					s.shutdown("idle_timeout")
					return
				}
			}
		}
	}
}

func minDuration(a, b time.Duration) time.Duration {
	if a <= 0 {
		return b
	}
	if b <= 0 || a < b {
		return a
	}
	return b
}

func (s *sshShellSession) shutdown(reason string) {
	s.closeOnce.Do(func() {
		s.reasonMu.Lock()
		if s.reason == "" {
			s.reason = reason
		}
		s.reasonMu.Unlock()
		_ = s.session.Close()
		_ = s.client.Close()
		close(s.done)
	})
}

func (s *sshShellSession) touch() {
	s.lastActivity.Store(time.Now().UnixNano())
}

func (s *sshShellSession) Read(p []byte) (int, error) {
	n, err := s.stdout.Read(p)
	if n > 0 {
		s.touch()
	}
	return n, err
}

func (s *sshShellSession) Write(p []byte) (int, error) {
	select {
	case <-s.done:
		return 0, io.ErrClosedPipe
	default:
	}
	n, err := s.stdin.Write(p)
	if n > 0 {
		s.touch()
	}
	return n, err
}

func (s *sshShellSession) Resize(cols, rows int) error {
	select {
	case <-s.done:
		return io.ErrClosedPipe
	default:
	}
	if cols < minShellCols || cols > maxShellCols || rows < minShellRows || rows > maxShellRows {
		return ErrCancelled
	}
	if err := s.session.WindowChange(rows, cols); err != nil {
		return ErrConnectionFailed
	}
	s.touch()
	return nil
}

func (s *sshShellSession) Close() error {
	s.shutdown("client_closed")
	return nil
}

func (s *sshShellSession) CloseReason() string {
	s.reasonMu.Lock()
	defer s.reasonMu.Unlock()
	return s.reason
}

func (s *sshShellSession) Closed() <-chan struct{} {
	return s.done
}
