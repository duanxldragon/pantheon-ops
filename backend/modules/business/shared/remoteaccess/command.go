package remoteaccess

import (
	"bytes"
	"context"
	"errors"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/ssh"
)

const (
	commandAuditOperation    = "command.execute"
	inspectionAuditOperation = "inspection.execute"
)

// ValidateCommand checks the bounded command text shared by the command and
// inspection callers. It rejects empty text, NUL bytes and oversized input.
func ValidateCommand(command string, maxBytes int) error {
	trimmed := strings.TrimSpace(command)
	if trimmed == "" {
		return ErrCommandRequired
	}
	if strings.ContainsRune(trimmed, '\x00') {
		return ErrCommandInvalid
	}
	if maxBytes > 0 && len(trimmed) > maxBytes {
		return ErrCommandTooLong
	}
	return nil
}

func normalizeCommandRequest(req CommandRequest, limits Limits) CommandRequest {
	req.Command = strings.TrimSpace(req.Command)
	op := strings.TrimSpace(req.AuditOperation)
	switch op {
	case commandAuditOperation, inspectionAuditOperation:
		req.AuditOperation = op
	default:
		req.AuditOperation = commandAuditOperation
	}
	if req.Timeout <= 0 || req.Timeout > limits.CommandMaxDuration {
		req.Timeout = limits.CommandTimeout
		if req.Timeout > limits.CommandMaxDuration {
			req.Timeout = limits.CommandMaxDuration
		}
	}
	if req.MaxOutputBytes <= 0 || req.MaxOutputBytes > limits.MaxCommandOutput {
		req.MaxOutputBytes = limits.MaxCommandOutput
	}
	return req
}

// SSHCommandProvider is the default CommandProvider implementation. It
// enforces strict host-key verification, fail-closed credential resolution,
// bounded output capture and per-user/per-host/global concurrency limits.
type SSHCommandProvider struct {
	credentials CredentialResolver
	events      EventSink
	limits      Limits

	mu      sync.Mutex
	active  int
	perUser map[string]int
	perHost map[hostKey]int

	run func(ctx context.Context, target Target, credential Credential, req CommandRequest, limits Limits) (CommandResult, error)
}

// NewCommandProvider constructs a bounded command provider over an injected
// credential resolver and metadata-only event sink.
func NewCommandProvider(credentials CredentialResolver, events EventSink, limits Limits) *SSHCommandProvider {
	return &SSHCommandProvider{
		credentials: credentials,
		events:      events,
		limits:      limits.normalized(),
		perUser:     make(map[string]int),
		perHost:     make(map[hostKey]int),
		run:         runSSHCommand,
	}
}

// Limits returns the normalized limits applied by the provider.
func (p *SSHCommandProvider) Limits() Limits {
	if p == nil {
		return DefaultLimits()
	}
	return p.limits
}

func (p *SSHCommandProvider) acquire(actor string, target Target) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.active >= p.limits.MaxCommandsGlobal ||
		p.perUser[actor] >= p.limits.MaxCommandsPerUser ||
		p.perHost[hostKey{tenantID: target.TenantID, hostID: target.HostID}] >= p.limits.MaxCommandsPerHost {
		return ErrTooManyCommands
	}
	p.active++
	p.perUser[actor]++
	p.perHost[hostKey{tenantID: target.TenantID, hostID: target.HostID}]++
	return nil
}

func (p *SSHCommandProvider) release(actor string, target Target) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.active > 0 {
		p.active--
	}
	if p.perUser[actor] > 0 {
		p.perUser[actor]--
		if p.perUser[actor] == 0 {
			delete(p.perUser, actor)
		}
	}
	key := hostKey{tenantID: target.TenantID, hostID: target.HostID}
	if p.perHost[key] > 0 {
		p.perHost[key]--
		if p.perHost[key] == 0 {
			delete(p.perHost, key)
		}
	}
}

// Run resolves credentials, enforces concurrency limits and executes one
// bounded non-interactive command over a strictly verified SSH connection. It
// records metadata-only events and never includes command text or output.
func (p *SSHCommandProvider) Run(ctx context.Context, target Target, actor string, req CommandRequest) (CommandResult, error) {
	if p == nil || p.run == nil {
		return CommandResult{}, ErrConnectionFailed
	}
	if ctx == nil {
		ctx = context.Background()
	}
	req = normalizeCommandRequest(req, p.limits)
	started := time.Now()
	baseEvent := Event{
		TenantID:  target.TenantID,
		HostID:    target.HostID,
		Actor:     actor,
		Kind:      req.AuditOperation,
		Operation: req.AuditOperation,
	}
	finish := func(result CommandResult, err error) {
		baseEvent.DurationMs = time.Since(started).Milliseconds()
		baseEvent.Bytes = result.OutputBytes
		if err != nil {
			baseEvent.Result, baseEvent.ErrorKey = eventResult(err)
			if KeyOf(err) == KeyCommandRequired || KeyOf(err) == KeyCommandInvalid || KeyOf(err) == KeyCommandTooLong {
				baseEvent.Result = ResultRejected
			}
			recordEvent(ctx, p.events, baseEvent)
			recordHostKeyEvent(ctx, p.events, target, actor, "", req.AuditOperation, err)
			return
		}
		if result.ExitCode != 0 {
			baseEvent.Result = ResultFailed
			baseEvent.ErrorKey = KeyCommandNonZeroExit
		} else {
			baseEvent.Result = ResultSuccess
		}
		recordEvent(ctx, p.events, baseEvent)
	}
	if err := ValidateCommand(req.Command, p.limits.MaxCommandBytes); err != nil {
		finish(CommandResult{}, err)
		return CommandResult{}, err
	}
	if err := p.acquire(actor, target); err != nil {
		finish(CommandResult{}, err)
		return CommandResult{}, err
	}
	credential, err := resolveCredential(ctx, p.credentials, target)
	if err != nil {
		p.release(actor, target)
		finish(CommandResult{}, err)
		return CommandResult{}, err
	}
	result, err := p.run(ctx, target, credential, req, p.limits)
	p.release(actor, target)
	if err != nil {
		finish(CommandResult{}, err)
		return CommandResult{}, err
	}
	result.DurationMs = time.Since(started).Milliseconds()
	finish(result, nil)
	return result, nil
}

func commandContextError(parent, op context.Context) error {
	if parent != nil {
		if errors.Is(parent.Err(), context.Canceled) {
			return ErrCancelled
		}
		if errors.Is(parent.Err(), context.DeadlineExceeded) {
			return ErrTimeout
		}
	}
	if op != nil {
		if errors.Is(op.Err(), context.Canceled) {
			return ErrCancelled
		}
		if errors.Is(op.Err(), context.DeadlineExceeded) {
			return ErrTimeout
		}
	}
	return nil
}

func runSSHCommand(ctx context.Context, target Target, credential Credential, req CommandRequest, limits Limits) (CommandResult, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	execCtx, cancel := context.WithTimeout(ctx, req.Timeout)
	defer cancel()
	deadline, _ := execCtx.Deadline()
	client, conn, err := dialSSHConn(execCtx, target, credential, limits, deadline)
	if err != nil {
		if contextErr := commandContextError(ctx, execCtx); contextErr != nil {
			return CommandResult{}, contextErr
		}
		return CommandResult{}, err
	}
	defer func() { _ = client.Close() }()
	if conn != nil {
		defer func() { _ = conn.Close() }()
	}
	stop := context.AfterFunc(execCtx, func() {
		if conn != nil {
			_ = conn.Close()
		}
		_ = client.Close()
	})
	defer stop()
	session, err := client.NewSession()
	if err != nil {
		if contextErr := commandContextError(ctx, execCtx); contextErr != nil {
			return CommandResult{}, contextErr
		}
		return CommandResult{}, ErrConnectionFailed
	}
	defer func() { _ = session.Close() }()
	output := newLimitedOutput(req.MaxOutputBytes)
	session.Stdout = limitedStream{out: output, stdout: true}
	session.Stderr = limitedStream{out: output, stdout: false}
	runErr := session.Run(req.Command)
	result, truncated, total := output.snapshot()
	if contextErr := commandContextError(ctx, execCtx); contextErr != nil {
		return CommandResult{}, contextErr
	}
	if runErr != nil {
		var exitErr *ssh.ExitError
		if errors.As(runErr, &exitErr) {
			result.ExitCode = exitErr.ExitStatus()
			result.Truncated = truncated
			result.OutputBytes = total
			return result, nil
		}
		return CommandResult{}, ErrConnectionFailed
	}
	result.ExitCode = 0
	result.Truncated = truncated
	result.OutputBytes = total
	return result, nil
}

type limitedOutput struct {
	mu        sync.Mutex
	max       int64
	stdout    bytes.Buffer
	stderr    bytes.Buffer
	captured  int64
	total     int64
	truncated bool
}

func newLimitedOutput(max int64) *limitedOutput {
	return &limitedOutput{max: max}
}

type limitedStream struct {
	out    *limitedOutput
	stdout bool
}

func (w limitedStream) Write(p []byte) (int, error) {
	w.out.write(w.stdout, p)
	return len(p), nil
}

func (o *limitedOutput) write(stdout bool, p []byte) {
	o.mu.Lock()
	defer o.mu.Unlock()
	n := int64(len(p))
	o.total += n
	if o.max <= 0 || n == 0 {
		return
	}
	remaining := o.max - o.captured
	if remaining <= 0 {
		o.truncated = true
		return
	}
	take := n
	if take > remaining {
		take = remaining
		o.truncated = true
	}
	if stdout {
		_, _ = o.stdout.Write(p[:take])
	} else {
		_, _ = o.stderr.Write(p[:take])
	}
	o.captured += take
}

func (o *limitedOutput) snapshot() (CommandResult, bool, int64) {
	o.mu.Lock()
	defer o.mu.Unlock()
	return CommandResult{
		Stdout: o.stdout.String(),
		Stderr: o.stderr.String(),
	}, o.truncated, o.total
}
