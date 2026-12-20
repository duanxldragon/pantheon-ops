package remoteaccess

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"
)

func TestCommandProviderLimitsConcurrencyEventsAndSanitization(t *testing.T) {
	limits := DefaultLimits()
	limits.MaxCommandsPerUser = 1
	limits.MaxCommandsPerHost = 1
	limits.MaxCommandsGlobal = 2
	resolver := &fakeResolver{cred: validCredential()}
	sink := &recordingSink{}
	provider := NewCommandProvider(resolver, sink, limits)
	started := make(chan struct{})
	release := make(chan struct{})
	provider.run = func(_ context.Context, _ Target, _ Credential, req CommandRequest, _ Limits) (CommandResult, error) {
		close(started)
		<-release
		return CommandResult{ExitCode: 0, Stdout: "secret-output-sentinel", OutputBytes: 22}, nil
	}
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 9, HostKeyFingerprint: "SHA256:trusted"}
	ctx := context.Background()
	const command = "echo secret-command-sentinel"

	done := make(chan error, 1)
	go func() {
		_, err := provider.Run(ctx, target, "42", CommandRequest{Command: command})
		done <- err
	}()
	<-started
	if _, err := provider.Run(ctx, target, "42", CommandRequest{Command: "echo second"}); !errors.Is(err, ErrTooManyCommands) {
		t.Fatalf("second concurrent command = %v, want tooMany", err)
	}
	close(release)
	if err := <-done; err != nil {
		t.Fatalf("first command failed: %v", err)
	}

	event := sink.waitFor(t, func(e Event) bool { return e.Kind == "command.execute" && e.Result == ResultSuccess })
	rendered := fmt.Sprintf("%+v", event)
	for _, forbidden := range []string{command, "secret-output-sentinel", "correct-horse-battery", "SHA256:trusted"} {
		if strings.Contains(rendered, forbidden) {
			t.Fatalf("sensitive data %q leaked into command event: %s", forbidden, rendered)
		}
	}

	if _, err := provider.Run(ctx, target, "42", CommandRequest{Command: "   "}); !errors.Is(err, ErrCommandRequired) {
		t.Fatalf("empty command = %v, want required", err)
	}
	if _, err := provider.Run(ctx, target, "42", CommandRequest{Command: strings.Repeat("a", limits.MaxCommandBytes+1)}); !errors.Is(err, ErrCommandTooLong) {
		t.Fatalf("long command = %v, want tooLong", err)
	}

	resolver.err = ErrCredentialInactive
	if _, err := provider.Run(ctx, target, "43", CommandRequest{Command: "id"}); !errors.Is(err, ErrCredentialInactive) {
		t.Fatalf("inactive credential = %v", err)
	}
	failed := sink.waitFor(t, func(e Event) bool { return e.Actor == "43" && e.Result == ResultFailed })
	if failed.ErrorKey != KeyCredentialInactive {
		t.Fatalf("unexpected credential failure event: %+v", failed)
	}
}

func TestCommandProviderRealSSHRoundTripExitCodeTruncationAndErrors(t *testing.T) {
	server := startTestSSHServerWithCommand(t, "ssh-password", func(command string, channel ssh.Channel) uint32 {
		switch command {
		case "id":
			_, _ = channel.Write([]byte("uid=1000(tester)\n"))
			return 0
		case "fail":
			_, _ = channel.Write([]byte("partial-out"))
			_, _ = channel.Stderr().Write([]byte("boom"))
			return 7
		case "big":
			_, _ = channel.Write([]byte(strings.Repeat("x", 128)))
			return 0
		default:
			_, _ = channel.Write([]byte("unexpected"))
			return 2
		}
	})
	resolver := &fakeResolver{cred: Credential{Username: "tester", AuthMode: "password", Password: "ssh-password"}}
	sink := &recordingSink{}
	limits := DefaultLimits()
	limits.MaxCommandOutput = 32
	provider := NewCommandProvider(resolver, sink, limits)
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 5, Address: server.addr, HostKeyFingerprint: server.fingerprint}

	result, err := provider.Run(context.Background(), target, "7", CommandRequest{Command: "id"})
	if err != nil {
		t.Fatalf("run id: %v", err)
	}
	if result.ExitCode != 0 || !strings.Contains(result.Stdout, "uid=1000") || result.Truncated {
		t.Fatalf("unexpected id result: %+v", result)
	}

	result, err = provider.Run(context.Background(), target, "7", CommandRequest{Command: "fail"})
	if err != nil {
		t.Fatalf("run fail: %v", err)
	}
	if result.ExitCode != 7 || result.Stdout != "partial-out" || result.Stderr != "boom" {
		t.Fatalf("unexpected fail result: %+v", result)
	}
	nonzero := sink.waitFor(t, func(e Event) bool { return e.Kind == "command.execute" && e.Result == ResultFailed })
	if nonzero.ErrorKey != KeyCommandNonZeroExit {
		t.Fatalf("unexpected non-zero event: %+v", nonzero)
	}

	result, err = provider.Run(context.Background(), target, "7", CommandRequest{Command: "big"})
	if err != nil {
		t.Fatalf("run big: %v", err)
	}
	if !result.Truncated || len(result.Stdout) != 32 || result.OutputBytes != 128 {
		t.Fatalf("unexpected truncated result: %+v", result)
	}

	// Credential and host key failures must fail closed with safe keys.
	resolver.cred = Credential{Username: "tester", AuthMode: "password", Password: "wrong-password"}
	if _, err := provider.Run(context.Background(), target, "7", CommandRequest{Command: "id"}); !errors.Is(err, ErrAuthFailed) {
		t.Fatalf("wrong password = %v, want auth failed", err)
	}
	resolver.cred = Credential{Username: "tester", AuthMode: "password", Password: "ssh-password"}
	wrongFingerprint := target
	wrongFingerprint.HostKeyFingerprint = "SHA256:wrong"
	if _, err := provider.Run(context.Background(), wrongFingerprint, "7", CommandRequest{Command: "id"}); !errors.Is(err, ErrHostKeyMismatch) {
		t.Fatalf("wrong host key = %v, want host key mismatch", err)
	}
	security := sink.waitFor(t, func(e Event) bool { return e.Kind == "security.host_key" })
	if security.Result != ResultRejected || security.ErrorKey != KeyHostKeyMismatch {
		t.Fatalf("unexpected host key event: %+v", security)
	}
}

func TestCommandProviderTimeoutCancellationAndOutputCap(t *testing.T) {
	started := make(chan struct{}, 2)
	server := startTestSSHServerWithCommand(t, "ssh-password", func(command string, channel ssh.Channel) uint32 {
		started <- struct{}{}
		if command == "slow" {
			time.Sleep(300 * time.Millisecond)
		}
		_, _ = channel.Write([]byte("late"))
		return 0
	})
	resolver := &fakeResolver{cred: Credential{Username: "tester", AuthMode: "password", Password: "ssh-password"}}
	sink := &recordingSink{}
	provider := NewCommandProvider(resolver, sink, DefaultLimits())
	target := Target{TenantID: 1, HostID: 2, CredentialRefID: 5, Address: server.addr, HostKeyFingerprint: server.fingerprint}

	timeoutCtx, cancel := context.WithTimeout(context.Background(), 40*time.Millisecond)
	defer cancel()
	if _, err := provider.Run(timeoutCtx, target, "7", CommandRequest{Command: "slow"}); !errors.Is(err, ErrTimeout) {
		t.Fatalf("timeout command = %v, want timeout", err)
	}
	timeoutEvent := sink.waitFor(t, func(e Event) bool { return e.Result == ResultTimeout })
	if timeoutEvent.ErrorKey != KeyTimeout {
		t.Fatalf("unexpected timeout event: %+v", timeoutEvent)
	}

	cancelCtx, cancelRun := context.WithCancel(context.Background())
	go func() {
		<-started
		cancelRun()
	}()
	if _, err := provider.Run(cancelCtx, target, "8", CommandRequest{Command: "slow"}); !errors.Is(err, ErrCancelled) {
		t.Fatalf("cancelled command = %v, want cancelled", err)
	}
	cancelledEvent := sink.waitFor(t, func(e Event) bool { return e.Result == ResultCancelled })
	if cancelledEvent.ErrorKey != KeyCancelled {
		t.Fatalf("unexpected cancelled event: %+v", cancelledEvent)
	}
}

func TestLimitedOutputCapsMemoryAndTracksTotal(t *testing.T) {
	out := newLimitedOutput(5)
	writers := []limitedStream{{out: out, stdout: true}, {out: out, stdout: false}}
	var wg sync.WaitGroup
	for _, writer := range writers {
		wg.Add(1)
		go func(w limitedStream) {
			defer wg.Done()
			for i := 0; i < 10; i++ {
				_, _ = w.Write([]byte("abc"))
			}
		}(writer)
	}
	wg.Wait()
	result, truncated, total := out.snapshot()
	if !truncated || total != 60 {
		t.Fatalf("truncated=%v total=%d, want true/60", truncated, total)
	}
	if len(result.Stdout)+len(result.Stderr) != 5 {
		t.Fatalf("captured %d bytes, want 5 (stdout=%q stderr=%q)", len(result.Stdout)+len(result.Stderr), result.Stdout, result.Stderr)
	}
}

func TestValidateCommandRejectsNUL(t *testing.T) {
	if !errors.Is(ValidateCommand("echo hi\x00", 1024), ErrCommandInvalid) {
		t.Fatal("NUL command was not rejected")
	}
	if err := ValidateCommand(" echo hi ", 1024); err != nil {
		t.Fatalf("valid command rejected: %v", err)
	}
}
