package webshell

import (
	"context"
	"time"
)

// RecordingMeta describes one WebShell session to be recorded for bastion replay.
type RecordingMeta struct {
	TenantID      uint64
	HostID        uint64
	HostName      string
	SessionID     string
	Actor         string
	Cols          int
	Rows          int
	RetentionDays int
}

// RecordingHandle receives terminal input/output/resize events for one session.
// Implementations must never block the terminal bridge; they encrypt content at
// rest and never expose plaintext through list/detail APIs.
type RecordingHandle interface {
	OnInput(elapsed time.Duration, data string)
	OnOutput(elapsed time.Duration, data string)
	OnResize(elapsed time.Duration, cols, rows int)
	Close(reason string)
}

// Recorder creates recording handles when the compliance recording feature is
// enabled for the request tenant. Callers pass nil to disable recording.
type Recorder interface {
	Start(meta RecordingMeta) (RecordingHandle, error)
}

// RecordingPolicy is the effective per-request recording switch and retention.
type RecordingPolicy struct {
	Enabled       bool
	RetentionDays int
}

type recordingPolicyContextKey struct{}

// WithRecordingPolicy binds the effective per-request recording policy to ctx.
func WithRecordingPolicy(ctx context.Context, policy RecordingPolicy) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithValue(ctx, recordingPolicyContextKey{}, policy)
}

// RecordingPolicyFrom returns the request-bound recording policy. An absent or
// zero policy means recording is disabled.
func RecordingPolicyFrom(ctx context.Context) RecordingPolicy {
	if ctx == nil {
		return RecordingPolicy{}
	}
	if policy, ok := ctx.Value(recordingPolicyContextKey{}).(RecordingPolicy); ok {
		return policy
	}
	return RecordingPolicy{}
}
