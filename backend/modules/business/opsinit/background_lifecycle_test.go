package opsinit

import (
	"context"
	"errors"
	"runtime"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func assertLifecycleTasksRunning(t *testing.T, manager *LifecycleManager) {
	t.Helper()
	statuses := manager.Status()
	if len(statuses) != 3 {
		t.Fatalf("expected 3 tasks, got %d", len(statuses))
	}
	for _, status := range statuses {
		if !status.Running {
			t.Fatalf("task %s must be running after start", status.Name)
		}
	}
}

func assertLifecycleStopOrder(t *testing.T, got []string) {
	t.Helper()
	wantStops := []string{"stop:third", "stop:second", "stop:first"}
	var stops []string
	for _, entry := range got {
		if len(entry) > 5 && entry[:5] == "stop:" {
			stops = append(stops, entry)
		}
	}
	if len(stops) != len(wantStops) {
		t.Fatalf("stops = %v, want %v (full %v)", stops, wantStops, got)
	}
	for i := range wantStops {
		if stops[i] != wantStops[i] {
			t.Fatalf("stop[%d] = %s, want %s (full %v)", i, stops[i], wantStops[i], got)
		}
	}
}

func assertLifecycleStarterOrder(t *testing.T, got []string) {
	t.Helper()
	firstStart, thirdStart := -1, -1
	for i, entry := range got {
		if entry == "start:first" {
			firstStart = i
		}
		if entry == "start:third" {
			thirdStart = i
		}
	}
	if firstStart < 0 || thirdStart < 0 || firstStart >= thirdStart {
		t.Fatalf("starters must start in registration order: %v", got)
	}
}

func assertLifecycleStopped(t *testing.T, manager *LifecycleManager, ctxSeen atomic.Value) {
	t.Helper()
	if ctx, ok := ctxSeen.Load().(context.Context); !ok || ctx == nil || ctx.Err() == nil {
		t.Fatal("stop must cancel the shared task context")
	}
	for _, status := range manager.Status() {
		if status.Running {
			t.Fatalf("task %s still reported running after stop", status.Name)
		}
	}
}

func TestLifecycleManagerStartsAndStopsInReverseOrder(t *testing.T) {
	manager := NewLifecycleManager(2 * time.Second)
	var mu sync.Mutex
	var order []string
	record := func(name string) {
		mu.Lock()
		order = append(order, name)
		mu.Unlock()
	}
	var ctxSeen atomic.Value
	runnerStarted := make(chan struct{})

	manager.AddStarter("first", "mod-a", func(ctx context.Context) error {
		ctxSeen.Store(ctx)
		record("start:first")
		return nil
	}, func() { record("stop:first") })
	manager.AddRunner("second", "mod-b", func(ctx context.Context) {
		record("start:second")
		close(runnerStarted)
		<-ctx.Done()
	}, func() { record("stop:second") })
	manager.AddStarter("third", "mod-c", func(ctx context.Context) error {
		record("start:third")
		return nil
	}, func() { record("stop:third") })

	if err := manager.Start(context.Background()); err != nil {
		t.Fatalf("start: %v", err)
	}
	select {
	case <-runnerStarted:
	case <-time.After(2 * time.Second):
		t.Fatal("runner did not start")
	}
	assertLifecycleTasksRunning(t, manager)
	if err := manager.Stop(context.Background()); err != nil {
		t.Fatalf("stop: %v", err)
	}
	// Second stop is idempotent.
	if err := manager.Stop(context.Background()); err != nil {
		t.Fatalf("second stop: %v", err)
	}

	mu.Lock()
	got := append([]string(nil), order...)
	mu.Unlock()
	// Starter start order is synchronous; runner goroutine scheduling may place
	// its start event between the starters, so assert stop order and starter
	// order separately.
	assertLifecycleStopOrder(t, got)
	assertLifecycleStarterOrder(t, got)
	assertLifecycleStopped(t, manager, ctxSeen)
}

func TestLifecycleManagerStartFailureRollsBackStartedTasks(t *testing.T) {
	manager := NewLifecycleManager(2 * time.Second)
	var stops atomic.Int32
	manager.AddStarter("ok", "mod-a", func(context.Context) error { return nil }, func() {
		stops.Add(1)
	})
	manager.AddRunner("never", "mod-b", func(ctx context.Context) { <-ctx.Done() }, nil)
	manager.AddStarter("fails", "mod-c", func(context.Context) error { return errors.New("boom") }, func() {
		stops.Add(1)
	})

	err := manager.Start(context.Background())
	if err == nil || !contains(err.Error(), "fails") || !contains(err.Error(), "boom") {
		t.Fatalf("expected failing task error, got %v", err)
	}
	// "ok" and the failed starter's own cleanup both run; runner never started.
	if stops.Load() != 2 {
		t.Fatalf("expected 2 stop calls, got %d", stops.Load())
	}
	for _, status := range manager.Status() {
		if status.Running {
			t.Fatalf("task %s must not be running after failed start", status.Name)
		}
	}
	if err := manager.Stop(context.Background()); err != nil {
		t.Fatalf("stop after failed start must be safe: %v", err)
	}
}

func TestLifecycleManagerStopTimeout(t *testing.T) {
	manager := NewLifecycleManager(50 * time.Millisecond)
	release := make(chan struct{})
	manager.AddRunner("stuck", "mod-a", func(ctx context.Context) {
		<-release
	}, nil)
	if err := manager.Start(context.Background()); err != nil {
		t.Fatalf("start: %v", err)
	}
	err := manager.Stop(context.Background())
	if !errors.Is(err, ErrBackgroundStopTimeout) {
		t.Fatalf("expected timeout error, got %v", err)
	}
	close(release)
	// Wait for the runner goroutine to exit before the test finishes.
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if !manager.Status()[0].Running {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("runner goroutine did not exit after release")
}

func TestLifecycleManagerRejectsInvalidParentAndDoubleStart(t *testing.T) {
	manager := NewLifecycleManager(time.Second)
	if err := manager.Start(nil); err == nil { //nolint:staticcheck // verifies nil parent context is rejected
		t.Fatal("nil parent must fail")
	}
	cancelled, cancel := context.WithCancel(context.Background())
	cancel()
	if err := manager.Start(cancelled); err == nil {
		t.Fatal("cancelled parent must fail")
	}
	if err := manager.Start(context.Background()); err != nil {
		t.Fatalf("start: %v", err)
	}
	if err := manager.Start(context.Background()); err == nil {
		t.Fatal("double start must fail")
	}
	if err := manager.Stop(context.Background()); err != nil {
		t.Fatalf("stop: %v", err)
	}
}

func TestLifecycleManagerPanickingRunnerIsIsolated(t *testing.T) {
	manager := NewLifecycleManager(time.Second)
	manager.AddRunner("panics", "mod-a", func(context.Context) { panic("kaboom") }, nil)
	if err := manager.Start(context.Background()); err != nil {
		t.Fatalf("start: %v", err)
	}
	if err := manager.Stop(context.Background()); err != nil {
		t.Fatalf("stop: %v", err)
	}
	statuses := manager.Status()
	if len(statuses) != 1 || !contains(statuses[0].LastError, "kaboom") {
		t.Fatalf("panic must be recorded as task error, got %+v", statuses)
	}
}

func TestLifecycleManagerLeavesNoGoroutines(t *testing.T) {
	before := runtime.NumGoroutine()
	manager := NewLifecycleManager(time.Second)
	for i := 0; i < 5; i++ {
		manager.AddRunner("loop", "mod-a", func(ctx context.Context) {
			ticker := time.NewTicker(5 * time.Millisecond)
			defer ticker.Stop()
			for {
				select {
				case <-ctx.Done():
					return
				case <-ticker.C:
				}
			}
		}, nil)
	}
	if err := manager.Start(context.Background()); err != nil {
		t.Fatalf("start: %v", err)
	}
	if err := manager.Stop(context.Background()); err != nil {
		t.Fatalf("stop: %v", err)
	}
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		runtime.GC()
		if runtime.NumGoroutine() <= before {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("goroutines leaked: before=%d after=%d", before, runtime.NumGoroutine())
}

func contains(s, sub string) bool {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return true
		}
	}
	return false
}
