package filedist

import (
	"context"
	"sync/atomic"
	"testing"
	"time"
)

// A full buffer is transient: submission waits for capacity instead of
// failing the target permanently. Only engine shutdown rejects work.
func TestDistributionQueueWaitsForCapacityInsteadOfDropping(t *testing.T) {
	engine := NewTransferEngine(nil, nil, 1)
	capacity := cap(engine.taskQueue)
	for i := 1; i <= capacity; i++ {
		if err := engine.SubmitTask(&TransferTask{ID: uint64(i)}); err != nil {
			t.Fatalf("submission %d within capacity failed: %v", i, err)
		}
	}
	overflow := make(chan error, 1)
	go func() { overflow <- engine.SubmitTask(&TransferTask{ID: uint64(capacity + 1)}) }()
	select {
	case err := <-overflow:
		t.Fatalf("overflow submission returned %v instead of waiting for capacity", err)
	case <-time.After(100 * time.Millisecond):
	}
	engine.Stop()
	select {
	case err := <-overflow:
		if err == nil {
			t.Fatal("stopped engine accepted waiting submission")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("shutdown did not release waiting submission")
	}
}

// More targets than the queue buffer must all be transferred, not failed for
// queue capacity.
func TestDistributionMoreTargetsThanQueueBufferAllComplete(t *testing.T) {
	db, service, engine, file := newDistributionLifecycleFixture(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	engine.Start(ctx)

	total := cap(engine.taskQueue) + 30
	task := DistributionTask{Name: "oversized", FileID: file.ID, Status: statusPending}
	if err := db.Create(&task).Error; err != nil {
		t.Fatal(err)
	}
	targets := make([]DistributionTarget, total)
	for i := range targets {
		targets[i] = DistributionTarget{TaskID: task.ID, Host: "fixture", TargetPath: "/fixture", Status: statusPending}
	}
	if err := db.Create(&targets).Error; err != nil {
		t.Fatal(err)
	}
	var uploads atomic.Int64
	engine.upload = func(context.Context, SFTPConfig, string, string) error {
		uploads.Add(1)
		return nil
	}
	service.executeTaskContext(ctx, task.ID)

	deadline := time.Now().Add(30 * time.Second)
	for {
		var completed, failed int64
		if err := db.Model(&DistributionTarget{}).Where(whereTaskAndStatus, task.ID, statusCompleted).Count(&completed).Error; err != nil {
			t.Fatal(err)
		}
		if err := db.Model(&DistributionTarget{}).Where(whereTaskAndStatus, task.ID, statusFailed).Count(&failed).Error; err != nil {
			t.Fatal(err)
		}
		if failed > 0 {
			t.Fatalf("%d targets failed for queue capacity, uploads=%d", failed, uploads.Load())
		}
		if completed == int64(total) {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("only %d/%d targets completed before deadline, uploads=%d", completed, total, uploads.Load())
		}
		time.Sleep(20 * time.Millisecond)
	}
	if uploads.Load() != int64(total) {
		t.Fatalf("uploaded %d times; want %d", uploads.Load(), total)
	}
}

// A panicking upload fails only its target; the worker and engine remain
// usable for subsequent transfers.
func TestDistributionPanicFailsOnlyItsTarget(t *testing.T) {
	db, service, engine, file := newDistributionLifecycleFixture(t)
	_ = service
	task := DistributionTask{Name: "panic", FileID: file.ID, Status: statusRunning}
	if err := db.Create(&task).Error; err != nil {
		t.Fatal(err)
	}
	targets := []DistributionTarget{
		{TaskID: task.ID, Host: "panic", TargetPath: "/fixture", Status: statusPending},
		{TaskID: task.ID, Host: "healthy", TargetPath: "/fixture", Status: statusPending},
	}
	if err := db.Create(&targets).Error; err != nil {
		t.Fatal(err)
	}
	engine.upload = func(context.Context, SFTPConfig, string, string) error { panic("fixture panic") }
	engine.processTask(context.Background(), &TransferTask{ID: targets[0].ID, TaskID: task.ID, FileID: file.ID})

	var failed DistributionTarget
	if err := db.First(&failed, targets[0].ID).Error; err != nil {
		t.Fatal(err)
	}
	if failed.Status != statusFailed || failed.Error != "business.filedist.task.transferFailed" {
		t.Fatalf("panicking target = %q/%q; want failed transfer marker", failed.Status, failed.Error)
	}
	if engine.engineContext().Err() != nil {
		t.Fatal("panic stopped the engine")
	}

	engine.upload = func(context.Context, SFTPConfig, string, string) error { return nil }
	engine.processTask(context.Background(), &TransferTask{ID: targets[1].ID, TaskID: task.ID, FileID: file.ID})
	var healthy DistributionTarget
	if err := db.First(&healthy, targets[1].ID).Error; err != nil {
		t.Fatal(err)
	}
	if healthy.Status != statusCompleted {
		t.Fatalf("healthy target after panic = %q; want completed", healthy.Status)
	}
}
