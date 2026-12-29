package filedist

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// executionInterruptedKey is the shared error/i18n key for tasks ended by an
// execution interruption; declared once to keep every surface spelling equal.
const executionInterruptedKey = "business.filedist.task.executionInterrupted"

func unfinishedTargetStatuses() []string {
	return []string{statusPending, statusTransferring, statusRetrying}
}

func (s *DistributionService) executionContext() context.Context {
	s.runtimeMu.Lock()
	defer s.runtimeMu.Unlock()
	if s.runtimeStopped {
		ctx, cancel := context.WithCancel(context.Background())
		cancel()
		return ctx
	}
	if s.runtimeCtxFn != nil {
		return s.runtimeCtxFn()
	}
	return context.Background()
}

const distributionLifecyclePollInterval = 500 * time.Millisecond

// Start joins the distributed FileDist lifecycle as a leader when the recovery
// lease is free, or as a passive standby when another replica owns it. The
// second replica must remain startable for a multi-replica deployment; it takes
// over recovery/dispatch only after the current owner releases or loses the
// MySQL GET_LOCK lease.
func (s *DistributionService) Start(ctx context.Context) error {
	if ctx == nil || s.db == nil || s.transferEngine == nil {
		return errors.New("database.not_initialized")
	}
	s.runtimeMu.Lock()
	defer s.runtimeMu.Unlock()
	if s.runtimeStopped {
		return errors.New(executionInterruptedKey)
	}
	if s.lifecycleCancel != nil {
		return nil
	}
	lifeCtx, lifeCancel := context.WithCancel(ctx)
	done := make(chan struct{})
	canceled, cancel := context.WithCancel(context.Background())
	cancel()
	s.lifecycleCancel = lifeCancel
	s.lifecycleDone = done
	s.runtimeCtxFn = func() context.Context { return canceled }
	s.runtimeLeader = false
	go s.runLifecycle(lifeCtx, done)
	return nil
}

// Stop interrupts the owned transport before releasing recovery ownership.
func (s *DistributionService) Stop() {
	s.runtimeMu.Lock()
	s.runtimeStopped = true
	cancel := s.lifecycleCancel
	done := s.lifecycleDone
	s.runtimeMu.Unlock()
	if cancel != nil {
		cancel()
	}
	if done != nil {
		<-done
	}
	if s.transferEngine != nil {
		s.transferEngine.Stop()
	}
}

// IsLeader reports whether this service currently owns the FileDist execution
// lease and is dispatching transfer work.
func (s *DistributionService) IsLeader() bool {
	s.runtimeMu.Lock()
	defer s.runtimeMu.Unlock()
	return s.runtimeLeader
}

func (s *DistributionService) runLifecycle(ctx context.Context, done chan struct{}) {
	defer close(done)
	for {
		if ctx.Err() != nil {
			return
		}
		release, checkLease, err := acquireDistributionLease(ctx, s.db)
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(distributionLifecyclePollInterval):
			}
			continue
		}
		runtimeCtx, runtimeCancel := context.WithCancel(ctx)
		if err := s.recoverInterruptedTasks(runtimeCtx); err != nil {
			runtimeCancel()
			release()
			if ctx.Err() != nil {
				return
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(distributionLifecyclePollInterval):
			}
			continue
		}
		s.runtimeMu.Lock()
		if s.runtimeStopped || ctx.Err() != nil {
			s.runtimeMu.Unlock()
			runtimeCancel()
			release()
			return
		}
		leaseDone := make(chan struct{})
		s.runtimeCtxFn = func() context.Context { return runtimeCtx }
		s.runtimeCancel = runtimeCancel
		s.releaseLease = release
		s.runtimeLeaseDone = leaseDone
		s.runtimeLeader = true
		s.runtimeMu.Unlock()

		s.transferEngine.Start(runtimeCtx)
		dispatchDone := make(chan struct{})
		go s.runDispatcher(runtimeCtx, dispatchDone)
		go monitorDistributionLease(runtimeCtx, leaseDone, checkLease, runtimeCancel)

		<-runtimeCtx.Done()
		runtimeCancel()
		s.transferEngine.Stop()
		<-dispatchDone
		<-leaseDone
		release()

		s.runtimeMu.Lock()
		canceled, cancel := context.WithCancel(context.Background())
		cancel()
		s.runtimeCtxFn = func() context.Context { return canceled }
		s.runtimeCancel = nil
		s.releaseLease = nil
		s.runtimeLeaseDone = nil
		s.runtimeLeader = false
		s.runtimeMu.Unlock()
		if ctx.Err() != nil {
			return
		}
	}
}

func acquireDistributionLease(ctx context.Context, db *gorm.DB) (func(), func(context.Context) error, error) {
	pool, err := db.DB()
	if err != nil {
		return nil, nil, err
	}
	connection, err := pool.Conn(ctx)
	if err != nil {
		return nil, nil, err
	}
	var databaseName string
	if err := connection.QueryRowContext(ctx, "SELECT DATABASE()").Scan(&databaseName); err != nil {
		_ = connection.Close()
		return nil, nil, err
	}
	key := fmt.Sprintf("pantheon:filedist:%x", sha256.Sum256([]byte(databaseName)))[:63]
	var acquired sql.NullInt64
	if err := connection.QueryRowContext(ctx, "SELECT GET_LOCK(?, 0)", key).Scan(&acquired); err != nil || !acquired.Valid || acquired.Int64 != 1 {
		_ = connection.Close()
		if err != nil {
			return nil, nil, err
		}
		return nil, nil, errors.New("business.filedist.task.executionBusy")
	}
	return func() {
			releaseCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_, _ = connection.ExecContext(releaseCtx, "SELECT RELEASE_LOCK(?)", key)
			_ = connection.Close()
		}, func(ctx context.Context) error {
			checkCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
			defer cancel()
			var owned sql.NullBool
			if err := connection.QueryRowContext(checkCtx, "SELECT IS_USED_LOCK(?) = CONNECTION_ID()", key).Scan(&owned); err != nil {
				return err
			}
			if !owned.Valid || !owned.Bool {
				return errors.New("business.filedist.task.executionBusy")
			}
			return nil
		}, nil
}

func (s *DistributionService) recoverInterruptedTasks(ctx context.Context) error {
	var after uint64
	for {
		var tasks []DistributionTask
		if err := s.db.WithContext(ctx).Where("id > ? AND status IN ?", after, []string{statusRunning, statusCancelled}).Order("id ASC").Limit(100).Find(&tasks).Error; err != nil {
			return err
		}
		if len(tasks) == 0 {
			return nil
		}
		for _, subject := range tasks {
			after = subject.ID
			if err := s.recoverInterruptedTask(ctx, subject.ID); err != nil {
				return err
			}
		}
	}
}

func (s *DistributionService) recoverInterruptedTask(ctx context.Context, taskID uint64) error {
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		return reconcileInterruptedTaskTx(tx, taskID)
	})
}

func reconcileInterruptedTaskTx(tx *gorm.DB, taskID uint64) error {
	var task DistributionTask
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&task, taskID).Error; err != nil {
		return err
	}
	if task.Status != statusRunning && task.Status != statusCancelled {
		return nil
	}
	status, message := statusFailed, executionInterruptedKey
	if task.Status == statusCancelled {
		status, message = statusCancelled, ""
	}
	now := time.Now()
	if err := tx.Model(&DistributionTarget{}).Where("task_id = ? AND status IN ?", task.ID, unfinishedTargetStatuses()).Updates(map[string]interface{}{"status": status, "error": message, "finished_at": now}).Error; err != nil {
		return err
	}
	if task.Status == statusCancelled {
		return nil
	}
	var completed, failed int64
	if err := tx.Model(&DistributionTarget{}).Where(whereTaskAndStatus, task.ID, statusCompleted).Count(&completed).Error; err != nil {
		return err
	}
	if err := tx.Model(&DistributionTarget{}).Where(whereTaskAndStatus, task.ID, statusFailed).Count(&failed).Error; err != nil {
		return err
	}
	return tx.Model(&task).Updates(map[string]interface{}{
		"status": statusFailed, "error": message, "finished_at": now,
		"success_count": completed, "failed_count": failed, "progress": 100,
	}).Error
}

func monitorDistributionLease(ctx context.Context, done chan struct{}, checkLease func(context.Context) error, cancel context.CancelFunc) {
	defer close(done)
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		if ctx.Err() != nil {
			return
		}
		// A dropped lease connection must stop this owner's IO. This is bounded
		// failure detection, not remote-write fencing across network partitions.
		if err := checkLease(ctx); err != nil {
			cancel()
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *DistributionService) runDispatcher(ctx context.Context, done chan struct{}) {
	defer close(done)
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	discoveryFailed := false
	for {
		if ctx.Err() != nil {
			return
		}
		if err := s.dispatchDueTasks(ctx, time.Now()); err != nil {
			if ctx.Err() != nil {
				return
			}
			if !discoveryFailed {
				slog.Error("file distribution due-task discovery failed", "subsystem", "business.filedist.scheduler", "error_type", fmt.Sprintf("%T", err))
			}
			discoveryFailed = true
		} else if discoveryFailed {
			slog.Info("file distribution due-task discovery recovered", "subsystem", "business.filedist.scheduler")
			discoveryFailed = false
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *DistributionService) dispatchDueTasks(ctx context.Context, now time.Time) error {
	var tasks []DistributionTask
	if err := s.db.WithContext(ctx).Select("id").Where("status = ? AND (scheduled_at IS NULL OR scheduled_at <= ?)", statusPending, now).Order("id ASC").Limit(100).Find(&tasks).Error; err != nil {
		return err
	}
	for _, task := range tasks {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		// Dispatch off the ticker: submitting a large task may wait for queue
		// capacity, and that wait must not delay other due tasks.
		go s.executeTaskContext(ctx, task.ID)
	}
	return nil
}
