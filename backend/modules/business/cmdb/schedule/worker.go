package schedule

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/script"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	jobByIDWhere       = "job_id = ?"
	jobLeaseOwnerWhere = "job_id = ? AND holder = ? AND lease_version = ?"
)

// DefaultTickInterval is the background schedule polling interval.
const DefaultTickInterval = 60 * time.Second

// MaxRunRequestDuration bounds the run-now request timeout to cover the
// maximum bounded execution duration plus persistence headroom.
const MaxRunRequestDuration = maxJobRunRequest

var (
	manualSequence        uint64
	errLeaseOwnershipLost = errors.New("schedule.leaseOwnershipLost")
)

func writeContext(ctx context.Context) (context.Context, context.CancelFunc) {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
}

func scheduleErrorKey(err error) string {
	if err == nil {
		return ""
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return remoteaccess.KeyTimeout
	}
	if errors.Is(err, context.Canceled) {
		return remoteaccess.KeyCancelled
	}
	if key := remote.ErrorKey(err); key != "" {
		return key
	}
	return keyRequestFailed
}

func outcomeForError(err error) (string, string) {
	if err == nil {
		return remoteaccess.ResultSuccess, ""
	}
	key := scheduleErrorKey(err)
	switch key {
	case remoteaccess.KeyTimeout:
		return remoteaccess.ResultTimeout, key
	case remoteaccess.KeyCancelled:
		return remoteaccess.ResultCancelled, key
	case remoteaccess.KeyCommandRequired, remoteaccess.KeyCommandInvalid, remoteaccess.KeyCommandTooLong,
		remoteaccess.KeyCommandTooMany, script.KeyDisabled, script.KeyKindMismatch,
		inspection.KeyUnsupportedOS, inspection.KeyOutputTruncated:
		return remoteaccess.ResultRejected, key
	default:
		return remoteaccess.ResultFailed, key
	}
}

func (s *Service) renewInterval() time.Duration {
	seconds := s.leaseSeconds
	if seconds < 1 {
		seconds = defaultLeaseSeconds
	}
	interval := time.Duration(seconds) * time.Second / 3
	if interval < 100*time.Millisecond {
		interval = 100 * time.Millisecond
	}
	return interval
}

func clampLeaseDuration(d time.Duration) int64 {
	ms := d.Milliseconds()
	if ms < 0 {
		return 0
	}
	return ms
}

func settleOrphanRuns(tx *gorm.DB, jobID uint64, now time.Time) error {
	// Any still-running execution row for this job is an orphan because
	// the previous lease was released or has expired.
	var orphans []Run
	if err := tx.Where("job_id = ? AND status = ?", jobID, StatusRunning).
		Order("id DESC").Find(&orphans).Error; err != nil {
		return err
	}
	for i := range orphans {
		orphan := &orphans[i]
		duration := clampLeaseDuration(now.Sub(orphan.StartedAt))
		if err := tx.Model(&Run{}).Where("id = ? AND status = ?", orphan.ID, StatusRunning).
			Updates(map[string]interface{}{
				"status":      StatusFailed,
				"error_key":   keyLeaseLost,
				"duration_ms": duration,
				"finished_at": now,
			}).Error; err != nil {
			return err
		}
	}
	if len(orphans) == 0 {
		return nil
	}
	latest := orphans[0]
	duration := clampLeaseDuration(now.Sub(latest.StartedAt))
	return tx.Model(&Job{}).Where("id = ?", jobID).Updates(map[string]interface{}{
		"last_run_at":      latest.StartedAt.UTC(),
		"last_run_id":      latest.ID,
		"last_run_status":  StatusFailed,
		"last_error_key":   keyLeaseLost,
		"last_duration_ms": duration,
	}).Error
}

func (s *Service) claimLeaseTx(tx *gorm.DB, jobID uint64, now, expireAt time.Time) (uint64, bool, error) {
	result := tx.Model(&Lease{}).
		Where("job_id = ? AND (holder = '' OR holder IS NULL OR lease_expire_at IS NULL OR lease_expire_at < ?)", jobID, now).
		Updates(map[string]interface{}{
			"holder":          s.instanceID,
			"lease_expire_at": expireAt,
			"lease_version":   gorm.Expr("lease_version + 1"),
			"renewed_at":      now,
			"updated_at":      now,
		})
	if result.Error != nil {
		return 0, false, result.Error
	}
	if result.RowsAffected == 0 {
		return 0, false, nil
	}
	var row Lease
	if err := tx.Where(jobByIDWhere, jobID).First(&row).Error; err != nil {
		return 0, false, err
	}
	if row.Holder != s.instanceID {
		return 0, false, nil
	}
	if err := settleOrphanRuns(tx, jobID, now); err != nil {
		return 0, false, err
	}
	return row.LeaseVersion, true, nil
}

func (s *Service) claimLease(ctx context.Context, jobID uint64, now time.Time) (uint64, bool, error) {
	if s == nil || s.db == nil || jobID == 0 {
		return 0, false, errors.New(keyRequestFailed)
	}
	leaseSeconds := s.leaseSeconds
	if leaseSeconds < 1 {
		leaseSeconds = defaultLeaseSeconds
	}
	expireAt := now.Add(time.Duration(leaseSeconds) * time.Second)
	if err := s.db.WithContext(ctx).
		Clauses(clause.OnConflict{DoNothing: true}).
		Create(&Lease{JobID: jobID, CreatedAt: now, UpdatedAt: now}).Error; err != nil {
		return 0, false, err
	}
	var version uint64
	claimed := false
	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		claimedVersion, ok, txErr := s.claimLeaseTx(tx, jobID, now, expireAt)
		if txErr != nil {
			return txErr
		}
		version = claimedVersion
		claimed = ok
		return nil
	})
	if err != nil {
		return 0, false, err
	}
	if !claimed {
		return 0, false, nil
	}
	return version, true, nil
}

func (s *Service) renewLease(ctx context.Context, jobID, version uint64, now time.Time) (bool, error) {
	leaseSeconds := s.leaseSeconds
	if leaseSeconds < 1 {
		leaseSeconds = defaultLeaseSeconds
	}
	expireAt := now.Add(time.Duration(leaseSeconds) * time.Second)
	result := s.db.WithContext(ctx).Model(&Lease{}).
		Where(jobLeaseOwnerWhere, jobID, s.instanceID, version).
		Updates(map[string]interface{}{
			"lease_expire_at": expireAt,
			"renewed_at":      now,
			"updated_at":      now,
		})
	if result.Error != nil {
		return false, result.Error
	}
	if result.RowsAffected == 1 {
		return true, nil
	}
	// MySQL reports zero affected rows when a renew writes identical values
	// (for example the same test clock instant twice). Confirm ownership
	// explicitly before treating it as a lost lease.
	return s.ownsLease(ctx, jobID, version), nil
}

func (s *Service) releaseLease(ctx context.Context, jobID, version uint64, now time.Time) {
	writeCtx, cancel := writeContext(ctx)
	defer cancel()
	_ = s.db.WithContext(writeCtx).Model(&Lease{}).
		Where(jobLeaseOwnerWhere, jobID, s.instanceID, version).
		Updates(map[string]interface{}{
			"holder":          "",
			"lease_expire_at": nil,
			"renewed_at":      nil,
			"updated_at":      now,
		}).Error
}

type leaseGuard struct {
	cancel context.CancelFunc
	done   chan struct{}
	lost   atomic.Bool
}

func (g *leaseGuard) stop() {
	if g == nil || g.cancel == nil {
		return
	}
	g.cancel()
	<-g.done
	g.cancel = nil
}

func (s *Service) startLeaseRenew(ctx context.Context, jobID, version uint64) (*leaseGuard, context.Context) {
	renewCtx, cancel := context.WithCancel(ctx)
	guard := &leaseGuard{cancel: cancel, done: make(chan struct{})}
	go func() {
		defer close(guard.done)
		ticker := time.NewTicker(s.renewInterval())
		defer ticker.Stop()
		for {
			select {
			case <-renewCtx.Done():
				return
			case <-ticker.C:
				renewCtxTimeout, timeoutCancel := context.WithTimeout(context.Background(), 5*time.Second)
				ok, err := s.renewLease(renewCtxTimeout, jobID, version, s.now())
				timeoutCancel()
				if err != nil || !ok {
					guard.lost.Store(true)
					cancel()
					return
				}
			}
		}
	}()
	return guard, renewCtx
}

func (s *Service) ownsLease(ctx context.Context, jobID, version uint64) bool {
	var count int64
	err := s.db.WithContext(ctx).Model(&Lease{}).
		Where(jobLeaseOwnerWhere, jobID, s.instanceID, version).
		Count(&count).Error
	return err == nil && count > 0
}

func intPointer(value int) *int {
	return &value
}

func tenantExecutionContext(ctx context.Context, tenantID uint64) context.Context {
	mode := tenant.ModeMulti
	if tenantID == 0 {
		mode = tenant.ModeCompat
	}
	tenantCtx := &tenant.Context{
		TenantID:   tenantID,
		Mode:       mode,
		ResolvedBy: tenant.ResolvedBySubject,
	}
	return tenantcontext.With(ctx, tenantCtx)
}

func actorIDFromJob(job *Job) uint64 {
	if job == nil {
		return 0
	}
	id, err := strconv.ParseUint(strings.TrimSpace(job.CreatedBy), 10, 64)
	if err != nil {
		return 0
	}
	return id
}

func (s *Service) runHost(
	ctx context.Context,
	job *Job,
	scriptRow *script.Response,
	actorID, hostID uint64,
	params map[string]interface{},
	dataScope *common.DataScopeReq,
) HostResult {
	if err := ctx.Err(); err != nil {
		result, key := outcomeForError(err)
		return HostResult{HostID: hostID, Result: result, ErrorKey: key}
	}
	target := hostExecutionTarget{
		job: job, scriptRow: scriptRow, actorID: actorID, hostID: hostID,
		params: params, dataScope: dataScope, started: time.Now(),
	}
	if scriptRow.Kind == script.KindCommand {
		return s.runHostCommand(ctx, target)
	}
	return s.runHostInspection(ctx, target)
}

type hostExecutionTarget struct {
	job       *Job
	scriptRow *script.Response
	actorID   uint64
	hostID    uint64
	params    map[string]interface{}
	dataScope *common.DataScopeReq
	started   time.Time
}

func (s *Service) runHostCommand(ctx context.Context, target hostExecutionTarget) HostResult {
	job, scriptRow, actorID, hostID := target.job, target.scriptRow, target.actorID, target.hostID
	params, dataScope, started := target.params, target.dataScope, target.started
	resp, err := s.scripts.RunCommand(ctx, job.TenantID, actorID, hostID, scriptRow.ID, params, dataScope)
	elapsed := time.Since(started).Milliseconds()
	if err != nil {
		result, key := outcomeForError(err)
		return HostResult{HostID: hostID, Result: result, ErrorKey: key, DurationMs: elapsed}
	}
	if resp == nil {
		return HostResult{HostID: hostID, Result: remoteaccess.ResultFailed, ErrorKey: keyRequestFailed, DurationMs: elapsed}
	}
	result := resp.Result
	if result == "" {
		result = remoteaccess.ResultSuccess
	}
	item := HostResult{
		HostID:      hostID,
		Result:      result,
		DurationMs:  resp.DurationMs,
		ExitCode:    intPointer(resp.ExitCode),
		OutputBytes: resp.OutputBytes,
		RecordID:    resp.ID,
	}
	if item.DurationMs <= 0 {
		item.DurationMs = elapsed
	}
	if result != remoteaccess.ResultSuccess {
		item.ErrorKey = remoteaccess.KeyCommandNonZeroExit
	}
	return item
}

func (s *Service) runHostInspection(ctx context.Context, target hostExecutionTarget) HostResult {
	job, scriptRow, actorID, hostID := target.job, target.scriptRow, target.actorID, target.hostID
	params, dataScope, started := target.params, target.dataScope, target.started
	resp, err := s.scripts.RunInspection(ctx, job.TenantID, actorID, hostID, scriptRow.ID, params, dataScope)
	elapsed := time.Since(started).Milliseconds()
	if err != nil {
		result, key := outcomeForError(err)
		return HostResult{HostID: hostID, Result: result, ErrorKey: key, DurationMs: elapsed}
	}
	if resp == nil {
		return HostResult{HostID: hostID, Result: remoteaccess.ResultFailed, ErrorKey: keyRequestFailed, DurationMs: elapsed}
	}
	result := resp.Result
	if result == "" {
		result = remoteaccess.ResultSuccess
	}
	item := HostResult{
		HostID:                 hostID,
		Result:                 result,
		DurationMs:             resp.DurationMs,
		RecordID:               resp.ID,
		InspectionOverallState: resp.OverallStatus,
		CheckCount:             resp.CheckCount,
		PassCount:              resp.PassCount,
		WarnCount:              resp.WarnCount,
		FailCount:              resp.FailCount,
		UnknownCount:           resp.UnknownCount,
	}
	if item.DurationMs <= 0 {
		item.DurationMs = elapsed
	}
	if result != remoteaccess.ResultSuccess {
		item.ErrorKey = keyRequestFailed
	}
	return item
}

func (s *Service) executeHosts(
	ctx context.Context,
	job *Job,
	hostIDs []uint64,
	scriptRow *script.Response,
	actorID uint64,
	params map[string]interface{},
	dataScope *common.DataScopeReq,
) []HostResult {
	if len(hostIDs) == 0 {
		return []HostResult{}
	}
	results := make([]HostResult, len(hostIDs))
	workers := s.workers
	if workers < 1 {
		workers = 1
	}
	if workers > len(hostIDs) {
		workers = len(hostIDs)
	}
	indexes := make(chan int, len(hostIDs))
	for i := range hostIDs {
		indexes <- i
	}
	close(indexes)
	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for index := range indexes {
				results[index] = s.runHost(ctx, job, scriptRow, actorID, hostIDs[index], params, dataScope)
			}
		}()
	}
	wg.Wait()
	return results
}

type finalizeRunInput struct {
	job          *Job
	run          *Run
	leaseVersion uint64
	leaseLost    bool
	status       string
	errorKey     string
	results      []HostResult
	finishedAt   time.Time
}

func summarizeHostResults(results []HostResult) (successCount, failedCount int, firstErrorKey string) {
	for _, item := range results {
		if item.Result == remoteaccess.ResultSuccess {
			successCount++
		} else {
			failedCount++
		}
		if firstErrorKey == "" && item.ErrorKey != "" {
			firstErrorKey = item.ErrorKey
		}
	}
	return successCount, failedCount, firstErrorKey
}

func applyFinalRunFields(run *Run, status, errorKey string, results []HostResult, finishedAt time.Time) {
	duration := finishedAt.Sub(run.StartedAt).Milliseconds()
	if duration < 0 {
		duration = 0
	}
	run.Status = status
	run.ErrorKey = errorKey
	run.DurationMs = duration
	run.HostResults = encodeHostResults(results)
	finished := finishedAt.UTC()
	run.FinishedAt = &finished
}

func (s *Service) finalizeRunTx(ctx context.Context, job *Job, run *Run, leaseVersion uint64, finishedAt time.Time) error {
	writeCtx, cancel := writeContext(ctx)
	defer cancel()
	return s.db.WithContext(writeCtx).Transaction(func(tx *gorm.DB) error {
		// Lock the lease row so ownership and the final run/job writes are
		// fenced atomically against a concurrent expiry takeover.
		var lease Lease
		leaseErr := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
			Where(jobByIDWhere, job.ID).First(&lease).Error
		if errors.Is(leaseErr, gorm.ErrRecordNotFound) {
			return errLeaseOwnershipLost
		}
		if leaseErr != nil {
			return leaseErr
		}
		if lease.Holder != s.instanceID || lease.LeaseVersion != leaseVersion {
			return errLeaseOwnershipLost
		}
		if err := tx.Model(&Run{}).Where("id = ?", run.ID).Updates(map[string]interface{}{
			"status":        run.Status,
			"success_count": run.SuccessCount,
			"failed_count":  run.FailedCount,
			"error_key":     run.ErrorKey,
			"duration_ms":   run.DurationMs,
			"host_results":  run.HostResults,
			"finished_at":   finishedAt,
		}).Error; err != nil {
			return err
		}
		return tx.Model(&Job{}).Where("id = ? AND tenant_id = ?", job.ID, job.TenantID).
			Updates(map[string]interface{}{
				"last_run_at":      startedTime(run.StartedAt),
				"last_run_id":      run.ID,
				"last_run_status":  run.Status,
				"last_error_key":   run.ErrorKey,
				"last_duration_ms": run.DurationMs,
			}).Error
	})
}

func (s *Service) finalizeRun(ctx context.Context, input finalizeRunInput) error {
	job, run, leaseVersion, leaseLost := input.job, input.run, input.leaseVersion, input.leaseLost
	status, errorKey, results, finishedAt := input.status, input.errorKey, input.results, input.finishedAt
	if leaseLost {
		status = StatusFailed
		errorKey = keyLeaseLost
	}
	successCount, failedCount, firstErrorKey := summarizeHostResults(results)
	if len(results) == 0 && run.HostCount > 0 && status != StatusSuccess {
		failedCount = run.HostCount
	}
	if errorKey == "" && firstErrorKey != "" {
		errorKey = firstErrorKey
	}
	run.SuccessCount = successCount
	run.FailedCount = failedCount
	applyFinalRunFields(run, status, errorKey, results, finishedAt)
	err := s.finalizeRunTx(ctx, job, run, leaseVersion, finishedAt)
	if errors.Is(err, errLeaseOwnershipLost) {
		// Another holder already took over and reconciled this execution. Do
		// not overwrite its run row or job summary; reflect the lost fence.
		run.Status = StatusFailed
		run.ErrorKey = keyLeaseLost
		return nil
	}
	if err != nil {
		return err
	}
	s.pruneRuns(ctx, job.ID)
	return nil
}

func startedTime(value time.Time) time.Time {
	return value.UTC()
}

func (s *Service) pruneRuns(ctx context.Context, jobID uint64) {
	writeCtx, cancel := writeContext(ctx)
	defer cancel()
	var cutoff uint64
	if err := s.db.WithContext(writeCtx).Model(&Run{}).
		Where(jobByIDWhere, jobID).
		Order("id DESC").Offset(maxRetainedRuns-1).Limit(1).
		Pluck("id", &cutoff).Error; err != nil || cutoff == 0 {
		return
	}
	_ = s.db.WithContext(writeCtx).Where("job_id = ? AND id < ?", jobID, cutoff).Delete(&Run{}).Error
}

func (s *Service) loadJobScript(execCtx context.Context, job *Job, params map[string]interface{}) (*script.Response, string) {
	scriptRow, err := s.scripts.Get(execCtx, job.TenantID, job.ScriptID)
	if err != nil {
		return nil, scheduleErrorKey(err)
	}
	if scriptRow == nil {
		return nil, script.KeyNotFound
	}
	if scriptRow.Status != script.StatusActive {
		return nil, script.KeyDisabled
	}
	if scriptRow.Kind != job.ScriptKind {
		return nil, script.KeyKindMismatch
	}
	if err := script.ValidateParameterValues(scriptRow.Parameters, params); err != nil {
		return nil, scheduleErrorKey(err)
	}
	return scriptRow, ""
}

func resolveRunStatus(execCtx context.Context, results []HostResult, hostIDs []uint64) (string, string) {
	if err := execCtx.Err(); err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			return StatusTimeout, remoteaccess.KeyTimeout
		}
		return StatusCancelled, remoteaccess.KeyCancelled
	}
	successes := 0
	for _, item := range results {
		if item.Result == remoteaccess.ResultSuccess {
			successes++
		}
	}
	switch {
	case successes == len(hostIDs) && len(hostIDs) > 0:
		return StatusSuccess, ""
	case successes > 0:
		return StatusPartial, ""
	default:
		return StatusFailed, ""
	}
}

func (s *Service) executeLeased(
	ctx context.Context,
	job *Job,
	run *Run,
	leaseVersion uint64,
	dataScope *common.DataScopeReq,
) error {
	maxRun := s.maxRun
	if maxRun <= 0 {
		maxRun = maxJobDuration
	}
	execCtx, cancelTimeout := context.WithTimeout(ctx, maxRun)
	defer cancelTimeout()
	guard, guardedCtx := s.startLeaseRenew(execCtx, job.ID, leaseVersion)
	execCtx = guardedCtx

	hostIDs := decodeUint64s(job.HostIDs)
	params := decodeParams(job.Params)
	actorID := run.OperatorID
	if actorID == 0 {
		actorID = actorIDFromJob(job)
	}
	results := []HostResult{}
	status := StatusFailed
	errorKey := ""
	scriptRow, loadErrKey := s.loadJobScript(execCtx, job, params)
	if loadErrKey != "" {
		errorKey = loadErrKey
	} else {
		tenantCtx := tenantExecutionContext(execCtx, job.TenantID)
		results = s.executeHosts(tenantCtx, job, hostIDs, scriptRow, actorID, params, dataScope)
		status, errorKey = resolveRunStatus(execCtx, results, hostIDs)
	}
	guard.stop()
	leaseLost := guard.lost.Load()
	return s.finalizeRun(ctx, finalizeRunInput{
		job: job, run: run, leaseVersion: leaseVersion, leaseLost: leaseLost,
		status: status, errorKey: errorKey, results: results, finishedAt: s.now(),
	})
}

// ProcessDue claims due enabled jobs once, advances their next_fire_at cursor
// with skip-misfire semantics, inserts an idempotent run row and executes the
// job under a fenced lease. It returns the number of runs started.
func (s *Service) advanceDueJob(ctx context.Context, job *Job, jobNow time.Time, version uint64) (*Job, bool) {
	parsed, err := ParseCron(job.CronExpr)
	if err != nil {
		s.releaseLease(ctx, job.ID, version, jobNow)
		return nil, false
	}
	timezone, location, err := ParseTimezone(job.Timezone)
	if err != nil {
		s.releaseLease(ctx, job.ID, version, jobNow)
		return nil, false
	}
	next, err := parsed.Next(jobNow, location)
	if err != nil {
		s.releaseLease(ctx, job.ID, version, jobNow)
		return nil, false
	}
	nextUTC := next.UTC()
	result := s.db.WithContext(ctx).Model(&Job{}). // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
							Where("id = ? AND tenant_id = ? AND enabled = ? AND cron_expr = ? AND timezone = ?",
			job.ID, job.TenantID, true, job.CronExpr, timezone).
		Updates(map[string]interface{}{
			"next_fire_at": nextUTC,
			"updated_at":   jobNow,
		})
	if result.Error != nil || result.RowsAffected == 0 {
		s.releaseLease(ctx, job.ID, version, jobNow)
		return nil, false
	}
	var fresh Job
	if err := s.db.WithContext(ctx).Where("id = ? AND tenant_id = ?", job.ID, job.TenantID).First(&fresh).Error; err != nil {
		s.releaseLease(ctx, job.ID, version, jobNow)
		return nil, false
	}
	return &fresh, true
}

func (s *Service) createDueRun(ctx context.Context, job, fresh *Job, jobNow time.Time, version uint64) (*Run, bool) {
	scheduledFor := jobNow
	if job.NextFireAt != nil {
		scheduledFor = job.NextFireAt.UTC()
	}
	run := Run{
		TenantID:      job.TenantID,
		JobID:         job.ID,
		TriggerSource: TriggerCron,
		FireInstance:  "cron:" + scheduledFor.Format(time.RFC3339Nano),
		ScheduledFor:  utcTimePtr(scheduledFor),
		Status:        StatusRunning,
		HostCount:     len(decodeUint64s(fresh.HostIDs)),
		StartedAt:     jobNow,
	}
	if err := s.db.WithContext(ctx).Create(&run).Error; err != nil {
		s.releaseLease(ctx, job.ID, version, jobNow)
		return nil, false
	}
	return &run, true
}

func (s *Service) processDueJob(ctx context.Context, job *Job) bool {
	jobNow := s.now()
	version, claimed, err := s.claimLease(ctx, job.ID, jobNow)
	if err != nil || !claimed {
		return false
	}
	fresh, ok := s.advanceDueJob(ctx, job, jobNow, version)
	if !ok {
		return false
	}
	run, ok := s.createDueRun(ctx, job, fresh, jobNow, version)
	if !ok {
		return false
	}
	_ = s.executeLeased(ctx, fresh, run, version, nil)
	s.releaseLease(ctx, job.ID, version, jobNow)
	return true
}

func (s *Service) ProcessDue(ctx context.Context) (int, error) {
	if s == nil || s.db == nil || s.scripts == nil {
		return 0, errors.New(keyRequestFailed)
	}
	if ctx == nil {
		ctx = context.Background()
	}
	now := s.now()
	var jobs []Job
	if err := s.db.WithContext(ctx).
		Where("enabled = ? AND next_fire_at IS NOT NULL AND next_fire_at <= ?", true, now.UTC()).
		Order("next_fire_at ASC, id ASC").Limit(50).Find(&jobs).Error; err != nil {
		return 0, err
	}
	processed := 0
	for i := range jobs {
		if ctx.Err() != nil {
			break
		}
		if s.processDueJob(ctx, &jobs[i]) {
			processed++
		}
	}
	return processed, nil
}

// RunNow executes one tenant job immediately under the same lease and
// single-flight rules as automatic triggers. Execution-level failures are
// recorded in the returned run metadata rather than returned as request errors.
func (s *Service) RunNow(ctx context.Context, tenantID, userID, id uint64, dataScope *common.DataScopeReq) (*RunResponse, error) {
	job, err := s.getJob(ctx, tenantID, id)
	if err != nil {
		return nil, err
	}
	if ctx == nil {
		ctx = context.Background()
	}
	now := s.now()
	version, claimed, err := s.claimLease(ctx, job.ID, now)
	if err != nil {
		return nil, err
	}
	if !claimed {
		return nil, errors.New(keyBusy)
	}
	sequence := atomic.AddUint64(&manualSequence, 1)
	fireInstance := fmt.Sprintf("manual:%d:%d:%d", userID, now.UnixNano(), sequence)
	run := Run{
		TenantID:      job.TenantID,
		JobID:         job.ID,
		TriggerSource: TriggerManual,
		FireInstance:  fireInstance,
		Status:        StatusRunning,
		HostCount:     len(decodeUint64s(job.HostIDs)),
		OperatorID:    userID,
		StartedAt:     now,
	}
	if err := s.db.WithContext(ctx).Create(&run).Error; err != nil {
		s.releaseLease(ctx, job.ID, version, now)
		return nil, err
	}
	if err := s.executeLeased(ctx, job, &run, version, dataScope); err != nil {
		s.releaseLease(ctx, job.ID, version, now)
		return nil, err
	}
	s.releaseLease(ctx, job.ID, version, now)
	return runResponse(&run), nil
}

// RunLoop runs ProcessDue immediately and then on each interval until ctx is
// canceled. It is safe to start in every process; leases decide execution.
func (s *Service) RunLoop(ctx context.Context, interval time.Duration) {
	if s == nil {
		return
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if interval <= 0 {
		interval = s.tickInterval
	}
	if interval <= 0 {
		interval = DefaultTickInterval
	}
	_, _ = s.ProcessDue(ctx)
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			_, _ = s.ProcessDue(ctx)
		}
	}
}
