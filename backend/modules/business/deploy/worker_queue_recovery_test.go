package deploy

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"gorm.io/gorm"
)

func TestWorkerQueueRecoveryAfterPendingWorkerError(t *testing.T) {
	for _, phase := range []string{"startup-reconcile", "startup-task-read", "startup-host-read", "final-recompute"} {
		t.Run(phase, func(t *testing.T) {
			runWorkerQueueRecoveryCase(t, phase)
		})
	}
}

type queueRecoveryHarness struct {
	db          *gorm.DB
	svc         *DeployService
	taskID      uint64
	phase       string
	injected    error
	executions  atomic.Int32
	failed      atomic.Bool
	canceled    atomic.Bool
	pendingMiss atomic.Bool
	seen        sync.Map
	captured    chan *taskWorkerSlot
}

func runWorkerQueueRecoveryCase(t *testing.T, phase string) {
	h := newQueueRecoveryHarness(t, phase)
	before := ownershipFacts(t, h.db)
	if err := h.db.Callback().Query().Before("gorm:query").Register("queue_worker_error", h.onBeforeQuery); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { h.cleanup(t) })

	h.svc.runAsyncTask(h.taskID, "initial")
	if !h.failed.Load() {
		t.Fatal("worker did not reach the selected injected failure")
	}
	assertFailedWorkerRetiredWithPending(t, h, before)
	assertDurableQueueRecoveryCompletesOnce(t, h)
}

func newQueueRecoveryHarness(t *testing.T, phase string) *queueRecoveryHarness {
	t.Helper()
	db, svc, _, task, _ := ownershipFixture(t)
	configureUnclaimedSSHWorker(t, svc, task.ID)
	h := &queueRecoveryHarness{
		db:       db,
		svc:      svc,
		taskID:   task.ID,
		phase:    phase,
		injected: errors.New("pending worker " + phase + " query refused"),
		captured: make(chan *taskWorkerSlot, 2),
	}
	svc.SetExecutor(ownershipExecutorFunc(func(context.Context, DeployExecutionHostRequest) error {
		h.executions.Add(1)
		return nil
	}))
	return h
}

func (h *queueRecoveryHarness) requestPending() {
	if extra := h.svc.reserveTaskWorker(h.taskID); extra != nil {
		h.pendingMiss.Store(true)
		h.svc.releaseTaskWorker(h.taskID, extra, nil)
		close(extra.done)
	}
}

func (h *queueRecoveryHarness) onBeforeQuery(tx *gorm.DB) {
	if current, present := h.svc.taskWorkers.Load(h.taskID); present {
		if _, loaded := h.seen.LoadOrStore(current, true); !loaded {
			h.captured <- current.(*taskWorkerSlot)
		}
	}
	if h.failed.Load() {
		return
	}
	_, locking := tx.Statement.Clauses["FOR"]
	if h.matchesFaultPhase(tx.Statement.Table, locking) && h.failed.CompareAndSwap(false, true) {
		if h.phase != "final-recompute" {
			h.requestPending()
		}
		tx.AddError(h.injected)
	}
}

func (h *queueRecoveryHarness) matchesFaultPhase(table string, locking bool) bool {
	switch h.phase {
	case "startup-reconcile":
		return table == "biz_deploy_task_attempt"
	case "startup-task-read":
		return table == "biz_deploy_task" && !locking
	case "startup-host-read":
		return table == "biz_deploy_task_host" && !locking
	case "final-recompute":
		if table == "biz_deploy_task" && !locking {
			h.cancelRegisteredWorkerWithPending()
		}
		return table == "biz_deploy_task" && locking && h.canceled.Load()
	default:
		return false
	}
}

func (h *queueRecoveryHarness) cancelRegisteredWorkerWithPending() {
	cancel, present := h.svc.taskCancels.Load(h.taskID)
	if !present || !h.canceled.CompareAndSwap(false, true) {
		return
	}
	h.requestPending()
	cancel.(context.CancelFunc)()
}

func (h *queueRecoveryHarness) cleanup(t *testing.T) {
	if cancel, present := h.svc.taskCancels.Load(h.taskID); present {
		cancel.(context.CancelFunc)()
	}
	h.seen.Range(func(slot, _ any) bool {
		waitOwnership(t, slot.(*taskWorkerSlot).done, "queue recovery complete worker cleanup")
		return true
	})
	h.db.Callback().Query().Remove("queue_worker_error")
}

func assertFailedWorkerRetiredWithPending(t *testing.T, h *queueRecoveryHarness, before string) {
	t.Helper()
	var original *taskWorkerSlot
	select {
	case original = <-h.captured:
	default:
		t.Fatal("failure did not capture its actual worker reservation")
	}
	waitOwnership(t, original.done, "failed worker complete exit")
	original.mu.Lock()
	retired, pending := original.retired, original.pending
	original.mu.Unlock()
	if !retired || !pending || h.pendingMiss.Load() {
		t.Fatal("query failure did not retire a worker with pending dispatch")
	}
	if _, present := h.svc.taskWorkers.Load(h.taskID); present {
		t.Fatal("query failure stranded a process-local worker reservation")
	}
	if h.executions.Load() != 0 || ownershipFacts(t, h.db) != before {
		t.Fatal("failed unclaimed worker changed durable task/host/attempt/lease facts")
	}
}

func assertDurableQueueRecoveryCompletesOnce(t *testing.T, h *queueRecoveryHarness) {
	t.Helper()
	count, err := h.svc.ReconcileDeployQueue("recovered")
	if err != nil || count != 1 {
		t.Fatalf("durable queue recovery: queued=%d err=%v", count, err)
	}
	var recovered *taskWorkerSlot
	select {
	case recovered = <-h.captured:
	case <-time.After(5 * time.Second):
		t.Fatal("durable recovery did not reserve its replacement worker")
	}
	waitOwnership(t, recovered.done, "recovered complete worker exit")

	var completed DeployTask
	var attempts []DeployTaskAttempt
	var leases int64
	if err := h.db.First(&completed, h.taskID).Error; err != nil {
		t.Fatal(err)
	}
	if err := h.db.Where(taskIDWhereClause, h.taskID).Find(&attempts).Error; err != nil {
		t.Fatal(err)
	}
	if err := h.db.Model(&DeployHostLease{}).Count(&leases).Error; err != nil {
		t.Fatal(err)
	}
	if completed.Status != TaskStatusSuccess || h.executions.Load() != 1 || len(attempts) != 1 || attempts[0].Status != TaskHostStatusSuccess || leases != 0 {
		t.Fatalf("queue recovery did not complete exactly once: status=%s executions=%d attempts=%+v leases=%d", completed.Status, h.executions.Load(), attempts, leases)
	}
	settled := ownershipFacts(t, h.db)
	count, err = h.svc.ReconcileDeployQueue("replay")
	if err != nil || count != 0 || ownershipFacts(t, h.db) != settled {
		t.Fatalf("settled queue replay changed facts: queued=%d err=%v", count, err)
	}
}
