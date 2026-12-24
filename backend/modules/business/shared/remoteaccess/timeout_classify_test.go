package remoteaccess

import (
	"context"
	"errors"
	"io"
	"testing"
	"time"
)

type staticContext struct {
	deadline time.Time
	err      error
}

func (c staticContext) Deadline() (time.Time, bool) { return c.deadline, !c.deadline.IsZero() }
func (c staticContext) Done() <-chan struct{}       { return nil }
func (c staticContext) Err() error                  { return c.err }
func (c staticContext) Value(any) any               { return nil }

func TestClassifyContextErrorDeadlineRaceKeepsClassifiedErrors(t *testing.T) {
	expired := staticContext{deadline: time.Now().Add(-time.Second)}
	if got := classifyContextError(expired, io.EOF); !errors.Is(got, ErrTimeout) {
		t.Fatalf("expired deadline EOF = %v, want timeout", got)
	}
	if got := classifyContextError(expired, ErrHostKeyMismatch); got != nil {
		t.Fatalf("classified host key error = %v, want nil (preserve error)", got)
	}
	if got := classifyContextError(expired, ErrAuthFailed); got != nil {
		t.Fatalf("classified auth error = %v, want nil (preserve error)", got)
	}
	if got := commandContextError(expired, expired, ErrHostKeyMismatch); got != nil {
		t.Fatalf("command deadline race = %v, want nil for classified error", got)
	}
	cancelled := staticContext{deadline: time.Now().Add(time.Minute), err: context.Canceled}
	if got := classifyContextError(cancelled, io.EOF); !errors.Is(got, ErrCancelled) {
		t.Fatalf("cancelled EOF = %v, want cancelled", got)
	}
}
