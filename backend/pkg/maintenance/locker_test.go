package maintenance

import (
	"context"
	"sync/atomic"
	"testing"
	"time"
)

type stubLocker struct {
	acquired bool
	err      error
	released atomic.Int32
}

func (l *stubLocker) Acquire(context.Context, string, time.Duration) (func(context.Context), bool, error) {
	if l.err != nil {
		return nil, false, l.err
	}
	if !l.acquired {
		return nil, false, nil
	}
	return func(context.Context) {
		l.released.Add(1)
	}, true, nil
}

func TestRegistryDistributedLockPreventsMultiReplicaOverlap(t *testing.T) {
	reg := NewRegistry()
	locker := &stubLocker{acquired: false}
	reg.SetLocker(locker)

	var ran atomic.Int32
	reg.Register(Task{
		Name:     "cleanup",
		Interval: time.Minute,
		Run: func(context.Context) error {
			ran.Add(1)
			return nil
		},
	})

	res, ok := reg.RunNow(context.Background(), "cleanup")
	if !ok || res.Outcome != OutcomeOverlap || ran.Load() != 0 {
		t.Fatalf("expected overlap skip when lock held by another replica, got ok=%v res=%+v ran=%d", ok, res, ran.Load())
	}

	locker.acquired = true
	res, ok = reg.RunNow(context.Background(), "cleanup")
	if !ok || res.Outcome != OutcomeSucceeded || ran.Load() != 1 || locker.released.Load() != 1 {
		t.Fatalf("expected lock acquire+run+release, got ok=%v res=%+v ran=%d released=%d", ok, res, ran.Load(), locker.released.Load())
	}
}
