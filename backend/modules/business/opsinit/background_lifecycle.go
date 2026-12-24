package opsinit

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/modulegovernance"
)

const defaultBackgroundStopTimeout = 5 * time.Second

// ErrBackgroundStopTimeout reports that one or more background tasks did not
// exit within the shutdown budget.
var ErrBackgroundStopTimeout = errors.New("business.module_governance.background_stop_timeout")

// BackgroundTaskStatus is the read-only status of one managed background task.
type BackgroundTaskStatus struct {
	Name      string
	ModuleID  string
	Running   bool
	LastError string
}

type backgroundTask struct {
	name   string
	module string
	// starter tasks are started synchronously and expose an explicit Stop.
	starter bool
	start   func(context.Context) error
	run     func(context.Context)
	stop    func()

	done      chan struct{}
	started   bool
	running   bool
	lastError string
	stopOnce  sync.Once
}

// LifecycleManager owns every background loop started by the Ops composition
// root. Start order is registration order; Stop is reverse order, idempotent,
// waits for goroutines to exit and enforces a timeout.
type LifecycleManager struct {
	mu          sync.Mutex
	tasks       []*backgroundTask
	ctx         context.Context
	cancel      context.CancelFunc
	started     bool
	stopped     bool
	wg          sync.WaitGroup
	stopTimeout time.Duration
	onChange    func([]BackgroundTaskStatus)
}

// NewLifecycleManager creates a manager with the given Stop wait budget.
func NewLifecycleManager(stopTimeout time.Duration) *LifecycleManager {
	if stopTimeout <= 0 {
		stopTimeout = defaultBackgroundStopTimeout
	}
	return &LifecycleManager{stopTimeout: stopTimeout}
}

// SetOnChange registers a callback invoked after start/stop status changes.
func (m *LifecycleManager) SetOnChange(fn func([]BackgroundTaskStatus)) {
	if m == nil {
		return
	}
	m.mu.Lock()
	m.onChange = fn
	m.mu.Unlock()
}

// AddStarter registers a task whose Start returns immediately (or with an
// error) and whose Stop releases owned resources.
func (m *LifecycleManager) AddStarter(name, moduleID string, start func(context.Context) error, stop func()) {
	if m == nil || name == "" || start == nil {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.started {
		return
	}
	m.tasks = append(m.tasks, &backgroundTask{
		name:    name,
		module:  moduleID,
		starter: true,
		start:   start,
		stop:    stop,
		done:    make(chan struct{}),
	})
}

// AddRunner registers a blocking loop. Stop is optional; context cancellation
// is the primary shutdown signal.
func (m *LifecycleManager) AddRunner(name, moduleID string, run func(context.Context), stop func()) {
	if m == nil || name == "" || run == nil {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.started {
		return
	}
	m.tasks = append(m.tasks, &backgroundTask{
		name:   name,
		module: moduleID,
		run:    run,
		stop:   stop,
		done:   make(chan struct{}),
	})
}

// Start launches all registered tasks. On failure, previously started tasks
// are stopped in reverse order and the error identifies the failing task.
func (m *LifecycleManager) Start(parent context.Context) error {
	if m == nil {
		return nil
	}
	if parent == nil {
		return errors.New("business.module_governance.invalid_context")
	}
	if err := parent.Err(); err != nil {
		return err
	}
	m.mu.Lock()
	if m.started {
		m.mu.Unlock()
		return errors.New("business.module_governance.already_started")
	}
	if m.stopped {
		m.mu.Unlock()
		return errors.New("business.module_governance.already_stopped")
	}
	ctx, cancel := context.WithCancel(parent)
	m.ctx = ctx
	m.cancel = cancel
	m.started = true
	tasks := append([]*backgroundTask(nil), m.tasks...)
	m.mu.Unlock()

	started := make([]*backgroundTask, 0, len(tasks))
	for _, task := range tasks {
		if task.starter {
			if err := task.start(ctx); err != nil {
				m.recordError(task, err)
				if task.stop != nil {
					safeCall(task.stop)
				}
				m.rollback(ctx, started)
				return fmt.Errorf("background task %s start failed: %w", task.name, err)
			}
		}
		m.mu.Lock()
		task.started = true
		task.running = true
		m.mu.Unlock()
		started = append(started, task)
		if !task.starter {
			m.wg.Add(1)
			go m.runTask(ctx, task)
		}
	}
	m.notify()
	return nil
}

func (m *LifecycleManager) runTask(ctx context.Context, task *backgroundTask) {
	defer m.wg.Done()
	defer close(task.done)
	defer func() {
		if recovered := recover(); recovered != nil {
			m.recordError(task, fmt.Errorf("panic: %v", recovered))
		}
		m.mu.Lock()
		task.running = false
		m.mu.Unlock()
		m.notify()
	}()
	task.run(ctx)
}

func (m *LifecycleManager) recordError(task *backgroundTask, err error) {
	m.mu.Lock()
	task.lastError = modulegovernance.SanitizeErrorMessage(err.Error())
	task.running = false
	m.mu.Unlock()
}

func (m *LifecycleManager) rollback(ctx context.Context, started []*backgroundTask) {
	m.mu.Lock()
	m.cancel()
	m.stopped = true
	m.mu.Unlock()
	for i := len(started) - 1; i >= 0; i-- {
		task := started[i]
		if task.stop != nil {
			task.stopOnce.Do(func() { safeCall(task.stop) })
		}
		m.mu.Lock()
		task.running = false
		m.mu.Unlock()
		if task.starter {
			close(task.done)
		}
	}
	m.wg.Wait()
	m.notify()
	_ = ctx
}

// Stop cancels the shared context, stops tasks in reverse order and waits for
// all goroutines. It is safe to call repeatedly and after a failed Start.
func (m *LifecycleManager) Stop(ctx context.Context) error {
	if m == nil {
		return nil
	}
	if ctx == nil {
		ctx = context.Background()
	}
	m.mu.Lock()
	if m.stopped || !m.started {
		m.stopped = true
		m.mu.Unlock()
		return nil
	}
	m.stopped = true
	cancel := m.cancel
	tasks := append([]*backgroundTask(nil), m.tasks...)
	m.mu.Unlock()
	cancel()

	for i := len(tasks) - 1; i >= 0; i-- {
		task := tasks[i]
		if task.stop != nil {
			task.stopOnce.Do(func() { safeCall(task.stop) })
		}
		m.mu.Lock()
		if task.starter && task.started {
			task.running = false
		}
		m.mu.Unlock()
	}

	waitCtx, cancelWait := context.WithTimeout(ctx, m.stopTimeout)
	defer cancelWait()
	done := make(chan struct{})
	go func() {
		m.wg.Wait()
		close(done)
	}()
	var waitErr error
	select {
	case <-done:
	case <-waitCtx.Done():
		waitErr = ErrBackgroundStopTimeout
	}
	m.notify()
	return waitErr
}

// Status returns a stable snapshot of all managed tasks.
func (m *LifecycleManager) Status() []BackgroundTaskStatus {
	if m == nil {
		return nil
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]BackgroundTaskStatus, 0, len(m.tasks))
	for _, task := range m.tasks {
		out = append(out, BackgroundTaskStatus{
			Name:      task.name,
			ModuleID:  task.module,
			Running:   task.running,
			LastError: task.lastError,
		})
	}
	return out
}

func (m *LifecycleManager) notify() {
	m.mu.Lock()
	callback := m.onChange
	m.mu.Unlock()
	if callback != nil {
		callback(m.Status())
	}
}

func safeCall(fn func()) {
	defer func() { _ = recover() }()
	fn()
}
