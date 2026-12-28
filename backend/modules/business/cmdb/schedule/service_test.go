package schedule

import (
	"context"
	"errors"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/script"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

type testClock struct {
	mu  sync.Mutex
	now time.Time
}

func (c *testClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *testClock) Set(value time.Time) {
	c.mu.Lock()
	c.now = value
	c.mu.Unlock()
}

func (c *testClock) Add(delta time.Duration) {
	c.mu.Lock()
	c.now = c.now.Add(delta)
	c.mu.Unlock()
}

type scheduleRunCall struct {
	TenantID  uint64
	UserID    uint64
	HostID    uint64
	ScriptID  uint64
	Params    map[string]interface{}
	DataScope *common.DataScopeReq
}

type scheduleFakeScripts struct {
	mu          sync.Mutex
	scripts     map[uint64]*script.Response
	owner       map[uint64]uint64
	commandFunc func(ctx context.Context, tenantID, userID, hostID, scriptID uint64, values map[string]interface{}, dataScope *common.DataScopeReq) (*script.CommandRunResponse, error)
	inspectFunc func(ctx context.Context, tenantID, userID, hostID, scriptID uint64, values map[string]interface{}, dataScope *common.DataScopeReq) (*inspection.RunResponse, error)
	command     []scheduleRunCall
	inspection  []scheduleRunCall
	recordSeq   uint64
}

func (f *scheduleFakeScripts) Get(_ context.Context, tenantID, id uint64) (*script.Response, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	row, ok := f.scripts[id]
	if !ok {
		return nil, errors.New(script.KeyNotFound)
	}
	if owner := f.owner[id]; owner != 0 && owner != tenantID {
		return nil, errors.New(script.KeyNotFound)
	}
	copied := *row
	return &copied, nil
}

func copyParams(values map[string]interface{}) map[string]interface{} {
	if values == nil {
		return nil
	}
	out := make(map[string]interface{}, len(values))
	for k, v := range values {
		out[k] = v
	}
	return out
}

func (f *scheduleFakeScripts) RunCommand(ctx context.Context, tenantID, userID, hostID, scriptID uint64, values map[string]interface{}, dataScope *common.DataScopeReq) (*script.CommandRunResponse, error) {
	f.mu.Lock()
	f.command = append(f.command, scheduleRunCall{
		TenantID: tenantID, UserID: userID, HostID: hostID, ScriptID: scriptID,
		Params: copyParams(values), DataScope: dataScope,
	})
	fn := f.commandFunc
	f.mu.Unlock()
	if fn != nil {
		return fn(ctx, tenantID, userID, hostID, scriptID, values, dataScope)
	}
	id := atomic.AddUint64(&f.recordSeq, 1)
	return &script.CommandRunResponse{
		ScriptID: scriptID, ID: id, HostID: hostID, Result: remoteaccess.ResultSuccess,
		ExitCode: 0, Stdout: "RAW-SECRET-OUTPUT", Stderr: "RAW-SECRET-ERR", OutputBytes: 17,
		DurationMs: 5, OccurredAt: "2026-12-21T10:00:00Z",
	}, nil
}

func (f *scheduleFakeScripts) RunInspection(ctx context.Context, tenantID, userID, hostID, scriptID uint64, values map[string]interface{}, dataScope *common.DataScopeReq) (*inspection.RunResponse, error) {
	f.mu.Lock()
	f.inspection = append(f.inspection, scheduleRunCall{
		TenantID: tenantID, UserID: userID, HostID: hostID, ScriptID: scriptID,
		Params: copyParams(values), DataScope: dataScope,
	})
	fn := f.inspectFunc
	f.mu.Unlock()
	if fn != nil {
		return fn(ctx, tenantID, userID, hostID, scriptID, values, dataScope)
	}
	id := atomic.AddUint64(&f.recordSeq, 1)
	return &inspection.RunResponse{
		ID: id, HostID: hostID, Profile: "dsl:probe", Result: remoteaccess.ResultSuccess,
		OverallStatus: inspection.CheckStatusPass, CheckCount: 2, PassCount: 2, DurationMs: 7,
	}, nil
}

func (f *scheduleFakeScripts) calls() (int, int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.command), len(f.inspection)
}

type scheduleFakeHosts struct {
	mu        sync.Mutex
	hosts     map[uint64]host.RemoteTarget
	calls     []uint64
	lastScope *common.DataScopeReq
}

func (f *scheduleFakeHosts) ResolveRemoteTarget(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*host.RemoteTarget, error) {
	f.mu.Lock()
	f.calls = append(f.calls, id)
	f.lastScope = dataScope
	target, ok := f.hosts[id]
	f.mu.Unlock()
	if !ok {
		return nil, errors.New("business.cmdb.host.notFound")
	}
	if tenantCtx := tenantcontext.From(ctx); tenantCtx != nil && target.TenantID != tenantCtx.TenantID {
		return nil, errors.New("business.cmdb.host.notFound")
	}
	copied := target
	return &copied, nil
}

func tenantCtx(tenantID uint64) context.Context {
	mode := tenant.ModeMulti
	if tenantID == 0 {
		mode = tenant.ModeCompat
	}
	return tenantcontext.With(context.Background(), &tenant.Context{
		TenantID: tenantID, Mode: mode, ResolvedBy: tenant.ResolvedBySubject,
	})
}

func newScheduleTestService(t *testing.T) (*Service, *scheduleFakeScripts, *scheduleFakeHosts, *testClock) {
	t.Helper()
	db := testmysql.Open(t)
	scripts := &scheduleFakeScripts{
		scripts: map[uint64]*script.Response{
			1: {
				ID: 1, Key: "uptime", Name: "运行时间", Kind: script.KindCommand, Status: script.StatusActive,
				Builtin: true, TimeoutSeconds: 30, Parameters: []script.ParameterDef{},
			},
			2: {
				ID: 2, Key: "disk-check", Name: "磁盘检查", Kind: script.KindCommand, Status: script.StatusActive,
				TimeoutSeconds: 20, Parameters: []script.ParameterDef{{
					Key: "path", Type: "string", Required: true, Default: "/", Pattern: `^/[A-Za-z0-9/._-]*$`, MaxLength: 100,
				}},
			},
			3: {
				ID: 3, Key: "linux-readiness", Name: "Linux 巡检", Kind: script.KindInspection, Status: script.StatusActive,
				Builtin: true, TimeoutSeconds: 15,
			},
			4: {
				ID: 4, Key: "tenant-inspect", Name: "租户巡检", Kind: script.KindInspection, Status: script.StatusActive,
				TimeoutSeconds: 15,
			},
			5: {
				ID: 5, Key: "disabled-script", Name: "禁用脚本", Kind: script.KindCommand, Status: script.StatusDisabled,
				Builtin: true, TimeoutSeconds: 10,
			},
			6: {
				ID: 6, Key: "tenant-4-script", Name: "其他租户脚本", Kind: script.KindCommand, Status: script.StatusActive,
				TimeoutSeconds: 10,
			},
		},
		owner: map[uint64]uint64{2: 3, 4: 3, 6: 4},
	}
	hosts := &scheduleFakeHosts{hosts: map[uint64]host.RemoteTarget{
		10: {TenantID: 3, HostID: 10, Hostname: "host-10"},
		11: {TenantID: 3, HostID: 11, Hostname: "host-11"},
		12: {TenantID: 4, HostID: 12, Hostname: "host-12"},
		13: {TenantID: 3, HostID: 13, Hostname: "host-13"},
	}}
	svc := NewService(db, scripts, hosts)
	if err := svc.Migrate(); err != nil {
		t.Fatalf("migrate schedule service: %v", err)
	}
	clock := &testClock{now: time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)}
	svc.now = clock.Now
	svc.leaseSeconds = 60
	svc.maxRun = 5 * time.Second
	return svc, scripts, hosts, clock
}

func validScheduleRequest() Request {
	return Request{
		Name:        "daily-uptime",
		Description: "run uptime",
		ScriptID:    1,
		HostIDs:     []uint64{10, 11},
		Params:      map[string]interface{}{},
		CronExpr:    "*/5 * * * *",
		Timezone:    "UTC",
		Enabled:     true,
	}
}

func mustCreateSchedule(t *testing.T, svc *Service, tenantID, userID uint64, req Request) *Response {
	t.Helper()
	resp, err := svc.Create(tenantCtx(tenantID), tenantID, userID, req, nil)
	if err != nil {
		t.Fatalf("create schedule: %v", err)
	}
	return resp
}

func assertScheduleCreateValidationFailures(ctx context.Context, t *testing.T, svc *Service) {
	t.Helper()
	failCases := []struct {
		name string
		edit func(*Request)
		want string
	}{
		{"empty name", func(r *Request) { r.Name = " " }, keyNameRequired},
		{"control name", func(r *Request) { r.Name = "bad\nname" }, keyNameInvalid},
		{"long name", func(r *Request) { r.Name = strings.Repeat("a", 101) }, keyNameTooLong},
		{"long description", func(r *Request) { r.Description = strings.Repeat("b", 501) }, keyDescriptionTooLong},
		{"missing script id", func(r *Request) { r.ScriptID = 0 }, keyScriptRequired},
		{"missing script", func(r *Request) { r.ScriptID = 999 }, script.KeyNotFound},
		{"cross tenant script", func(r *Request) { r.ScriptID = 6 }, script.KeyNotFound},
		{"disabled script", func(r *Request) { r.ScriptID = 5 }, script.KeyDisabled},
		{"unknown param", func(r *Request) { r.ScriptID = 2; r.Params = map[string]interface{}{"unknown": "x"} }, script.KeyParamInvalid},
		{"required param", func(r *Request) {
			r.ScriptID = 2
			// The parameter has a default; clear it by sending an invalid type.
			r.Params = map[string]interface{}{"path": 123}
		}, script.KeyParamType},
		{"params too long", func(r *Request) {
			r.Params = map[string]interface{}{"blob": strings.Repeat("x", maxScheduleParamsBytes+1)}
		}, keyParamsTooLong},
		{"no hosts", func(r *Request) { r.HostIDs = nil }, keyHostsRequired},
		{"too many hosts", func(r *Request) {
			r.HostIDs = make([]uint64, maxScheduleHosts+1)
			for i := range r.HostIDs {
				r.HostIDs[i] = uint64(i + 1)
			}
		}, keyTooManyHosts},
		{"duplicate host", func(r *Request) { r.HostIDs = []uint64{10, 10} }, keyInvalidHost},
		{"zero host", func(r *Request) { r.HostIDs = []uint64{0} }, keyInvalidHost},
		{"missing host", func(r *Request) { r.HostIDs = []uint64{10, 999} }, "business.cmdb.host.notFound"},
		{"cross tenant host", func(r *Request) { r.HostIDs = []uint64{10, 12} }, "business.cmdb.host.notFound"},
		{"invalid cron", func(r *Request) { r.CronExpr = "61 * * * *" }, keyCronInvalid},
		{"macro cron", func(r *Request) { r.CronExpr = "@daily" }, keyCronInvalid},
		{"invalid timezone", func(r *Request) { r.Timezone = "Mars/Olympus" }, keyTimezoneInvalid},
	}
	for _, tc := range failCases {
		t.Run(tc.name, func(t *testing.T) {
			req := validScheduleRequest()
			tc.edit(&req)
			if _, err := svc.Create(ctx, 3, 7, req, nil); err == nil || err.Error() != tc.want {
				t.Fatalf("Create error = %v, want %s", err, tc.want)
			}
		})
	}
	// No failed validation may persist a job.
	var count int64
	if err := svc.db.Model(&Job{}).Count(&count).Error; err != nil || count != 0 {
		t.Fatalf("jobs persisted after validation failures = %d, err=%v", count, err)
	}
}

func TestScheduleCreateValidationAndIsolation(t *testing.T) {
	svc, _, hosts, _ := newScheduleTestService(t)
	ctx := tenantCtx(3)
	assertScheduleCreateValidationFailures(ctx, t, svc)
	assertScheduleCreateOversizedParams(ctx, t, svc)
	created := mustCreateSchedule(t, svc, 3, 7, validScheduleRequest())
	assertScheduleCreatedSnapshot(t, svc, created)
	assertScheduleTenantIsolation(ctx, t, svc, created)
	assertScheduleCreateForwardsDataScope(ctx, t, svc, hosts)
}

func assertScheduleCreateOversizedParams(ctx context.Context, t *testing.T, svc *Service) {
	t.Helper()
	// Params oversized with a declared string parameter and valid schema.
	oversize := validScheduleRequest()
	oversize.ScriptID = 2
	oversize.Params = map[string]interface{}{"path": "/" + strings.Repeat("x", maxScheduleParamsBytes)}
	if _, err := svc.Create(ctx, 3, 7, oversize, nil); err == nil || err.Error() != keyParamsTooLong {
		t.Fatalf("oversized params error = %v, want paramsTooLong", err)
	}
}

func assertScheduleCreatedSnapshot(t *testing.T, svc *Service, created *Response) {
	t.Helper()
	if created.ID == 0 || !created.Enabled || created.NextFireAt == nil || *created.NextFireAt != "2026-12-21T10:05:00Z" {
		t.Fatalf("unexpected created job: %+v", created)
	}
	if created.ScriptKey != "uptime" || created.ScriptName != "运行时间" || created.ScriptKind != script.KindCommand || !created.ScriptBuiltin {
		t.Fatalf("script snapshot mismatch: %+v", created)
	}
	var leaseCount int64
	if err := svc.db.Model(&Lease{}).Where("job_id = ?", created.ID).Count(&leaseCount).Error; err != nil || leaseCount != 1 {
		t.Fatalf("lease row count = %d err=%v", leaseCount, err)
	}
}

func assertScheduleTenantIsolation(ctx context.Context, t *testing.T, svc *Service, created *Response) {
	t.Helper()
	// Duplicate name in the same tenant is rejected.
	if _, err := svc.Create(ctx, 3, 8, validScheduleRequest(), nil); err == nil || err.Error() != keyNameExists {
		t.Fatalf("duplicate name error = %v, want nameExists", err)
	}
	// Same name in another tenant is allowed; hosts/scripts are tenant-scoped.
	otherReq := validScheduleRequest()
	otherReq.HostIDs = []uint64{12}
	otherReq.ScriptID = 6
	other := mustCreateSchedule(t, svc, 4, 9, otherReq)
	if other.ID == 0 || other.Name != created.Name {
		t.Fatalf("unexpected other-tenant job: %+v", other)
	}
	list, err := svc.List(ctx, 3, ListQuery{Keyword: "daily", Enabled: "true", ScriptKind: "command"})
	if err != nil || len(list) != 1 || list[0].ID != created.ID {
		t.Fatalf("tenant 3 list = %+v, err=%v", list, err)
	}
	if list, err := svc.List(ctx, 4, ListQuery{}); err != nil || len(list) != 1 || list[0].ID != other.ID {
		t.Fatalf("tenant 4 list = %+v, err=%v", list, err)
	}
	if list, err := svc.List(ctx, 3, ListQuery{ScriptKind: "inspection"}); err != nil || len(list) != 0 {
		t.Fatalf("kind filter list = %+v, err=%v", list, err)
	}
}

func assertScheduleCreateForwardsDataScope(ctx context.Context, t *testing.T, svc *Service, hosts *scheduleFakeHosts) {
	t.Helper()
	// DataScope pointer is forwarded when validating hosts.
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 55}
	scopedReq := validScheduleRequest()
	scopedReq.Name = "scoped-job"
	if _, err := svc.Create(ctx, 3, 7, scopedReq, scope); err != nil {
		t.Fatalf("create scoped job: %v", err)
	}
	hosts.mu.Lock()
	gotScope := hosts.lastScope
	hosts.mu.Unlock()
	if gotScope != scope {
		t.Fatal("host authorization did not receive caller DataScope")
	}
}

func assertScheduleToggleCursorRules(ctx context.Context, t *testing.T, svc *Service, jobID uint64, clock *testClock) {
	t.Helper()
	// Disabling clears the cursor; enabling recomputes it.
	disabled, err := svc.SetEnabled(ctx, 3, 9, jobID, false)
	if err != nil {
		t.Fatalf("disable job: %v", err)
	}
	if disabled.Enabled || disabled.NextFireAt != nil || disabled.UpdatedBy != "9" {
		t.Fatalf("unexpected disabled job: %+v", disabled)
	}
	disabledAgain, err := svc.SetEnabled(ctx, 3, 10, jobID, false)
	if err != nil || disabledAgain.UpdatedBy != "9" {
		t.Fatalf("idempotent disable = %+v err=%v", disabledAgain, err)
	}
	clock.Set(time.Date(2026, 12, 21, 10, 8, 0, 0, time.UTC))
	enabled, err := svc.SetEnabled(ctx, 3, 9, jobID, true)
	if err != nil {
		t.Fatalf("enable job: %v", err)
	}
	if !enabled.Enabled || enabled.NextFireAt == nil || *enabled.NextFireAt != "2026-12-22T01:00:00Z" {
		t.Fatalf("unexpected enabled job: %+v", enabled)
	}
}

func assertScheduleUpdateConflictsAndTenant(ctx context.Context, t *testing.T, svc *Service, jobID uint64, req Request) {
	t.Helper()
	// Duplicate name on update is rejected without changing the row.
	dup := validScheduleRequest()
	dup.Name = "daily-uptime"
	if _, err := svc.Create(ctx, 3, 7, dup, nil); err != nil {
		t.Fatalf("create duplicate-name peer: %v", err)
	}
	renameConflict := validScheduleRequest()
	renameConflict.Name = "daily-uptime"
	if _, err := svc.Update(ctx, 3, 8, jobID, renameConflict, nil); err == nil || err.Error() != keyNameExists {
		t.Fatalf("update duplicate name error = %v, want nameExists", err)
	}
	// Disabled job update keeps NextFireAt nil.
	offReq := validScheduleRequest()
	offReq.Name = "disabled-job"
	offReq.Enabled = false
	off, err := svc.Create(ctx, 3, 7, offReq, nil)
	if err != nil || off.Enabled || off.NextFireAt != nil {
		t.Fatalf("create disabled job = %+v err=%v", off, err)
	}
	// Updating a job in another tenant is not found.
	if _, err := svc.Update(ctx, 4, 9, jobID, req, nil); err == nil || err.Error() != keyNotFound {
		t.Fatalf("cross-tenant update error = %v, want notFound", err)
	}
}

func TestScheduleUpdateCursorAndStateTransitions(t *testing.T) {
	svc, _, _, clock := newScheduleTestService(t)
	ctx := tenantCtx(3)
	job := mustCreateSchedule(t, svc, 3, 7, validScheduleRequest())

	// Change only the name: the existing next_fire_at cursor is preserved.
	clock.Add(2 * time.Minute)
	req := validScheduleRequest()
	req.Name = "renamed-job"
	updated, err := svc.Update(ctx, 3, 8, job.ID, req, nil)
	if err != nil {
		t.Fatalf("update name: %v", err)
	}
	if updated.Name != "renamed-job" || updated.UpdatedBy != "8" || updated.CreatedBy != "7" ||
		updated.NextFireAt == nil || *updated.NextFireAt != "2026-12-21T10:05:00Z" {
		t.Fatalf("unexpected update result: %+v", updated)
	}

	// Changing cron recomputes next_fire_at relative to now.
	clock.Set(time.Date(2026, 12, 21, 10, 7, 0, 0, time.UTC))
	req.CronExpr = "0 9 * * *"
	req.Timezone = "Asia/Shanghai"
	updated, err = svc.Update(ctx, 3, 8, job.ID, req, nil)
	if err != nil {
		t.Fatalf("update cron: %v", err)
	}
	if updated.CronExpr != "0 9 * * *" || updated.Timezone != "Asia/Shanghai" || updated.NextFireAt == nil ||
		*updated.NextFireAt != "2026-12-22T01:00:00Z" {
		t.Fatalf("unexpected cron update: %+v", updated)
	}

	assertScheduleToggleCursorRules(ctx, t, svc, job.ID, clock)
	assertScheduleUpdateConflictsAndTenant(ctx, t, svc, job.ID, req)
}

func verifyScheduleRunMetadata(t *testing.T, svc *Service, scripts *scheduleFakeScripts, job *Response, scope *common.DataScopeReq, run *RunResponse) {
	t.Helper()
	var stored Run
	if err := svc.db.Where("id = ?", run.ID).First(&stored).Error; err != nil {
		t.Fatalf("load stored run: %v", err)
	}
	serialized := string(stored.HostResults)
	if strings.Contains(serialized, "RAW-SECRET") || strings.Contains(serialized, "Stdout") || strings.Contains(serialized, "stderr") {
		t.Fatalf("raw output leaked into run history: %s", serialized)
	}
	var refreshed Job
	if err := svc.db.Where("id = ?", job.ID).First(&refreshed).Error; err != nil {
		t.Fatalf("load refreshed job: %v", err)
	}
	if refreshed.LastRunID != run.ID || refreshed.LastRunStatus != StatusSuccess || refreshed.LastErrorKey != "" || refreshed.LastRunAt == nil {
		t.Fatalf("job last-run summary not updated: %+v", refreshed)
	}
	// Lease was released and manual attribution/params reached the script runner.
	var lease Lease
	if err := svc.db.Where("job_id = ?", job.ID).First(&lease).Error; err != nil || lease.Holder != "" {
		t.Fatalf("lease not released: %+v err=%v", lease, err)
	}
	scripts.mu.Lock()
	if len(scripts.command) != 2 || scripts.command[0].UserID != 7 || scripts.command[0].TenantID != 3 || scripts.command[0].DataScope != scope {
		t.Fatalf("unexpected script calls: %+v", scripts.command)
	}
	scripts.mu.Unlock()
}

func assertSchedulePartialAndFailedRuns(ctx context.Context, t *testing.T, svc *Service, scripts *scheduleFakeScripts, jobID uint64) {
	t.Helper()
	// One host succeeds and one fails -> partial metadata.
	scripts.mu.Lock()
	scripts.commandFunc = func(_ context.Context, _, _, hostID, _ uint64, _ map[string]interface{}, _ *common.DataScopeReq) (*script.CommandRunResponse, error) {
		if hostID == 11 {
			return nil, remoteaccess.ErrNetworkFailed
		}
		return &script.CommandRunResponse{ID: 77, HostID: hostID, Result: remoteaccess.ResultSuccess, ExitCode: 0, Stdout: "RAW-SECRET-OUTPUT", OutputBytes: 4, DurationMs: 3}, nil
	}
	scripts.mu.Unlock()
	partial, err := svc.RunNow(ctx, 3, 7, jobID, nil)
	if err != nil {
		t.Fatalf("partial run: %v", err)
	}
	if partial.Status != StatusPartial || partial.SuccessCount != 1 || partial.FailedCount != 1 ||
		partial.HostResults[1].Result != remoteaccess.ResultFailed || partial.HostResults[1].ErrorKey != remoteaccess.KeyNetworkFailed {
		t.Fatalf("unexpected partial run: %+v", partial)
	}
	// All hosts fail -> failed.
	scripts.mu.Lock()
	scripts.commandFunc = func(_ context.Context, _, _, _, _ uint64, _ map[string]interface{}, _ *common.DataScopeReq) (*script.CommandRunResponse, error) {
		return nil, remoteaccess.ErrCommandInvalid
	}
	scripts.mu.Unlock()
	failed, err := svc.RunNow(ctx, 3, 7, jobID, nil)
	if err != nil {
		t.Fatalf("failed run: %v", err)
	}
	if failed.Status != StatusFailed || failed.SuccessCount != 0 || failed.FailedCount != 2 || failed.ErrorKey != remoteaccess.KeyCommandInvalid {
		t.Fatalf("unexpected failed run: %+v", failed)
	}
	// Config-level failure (script disabled after job creation) records a
	// failed run and does not call the executor.
	scripts.mu.Lock()
	scripts.commandFunc = nil
	scripts.scripts[1].Status = script.StatusDisabled
	scripts.mu.Unlock()
	before, _ := scripts.calls()
	configFailed, err := svc.RunNow(ctx, 3, 7, jobID, nil)
	if err != nil {
		t.Fatalf("config failure run: %v", err)
	}
	after, _ := scripts.calls()
	if configFailed.Status != StatusFailed || configFailed.ErrorKey != script.KeyDisabled || configFailed.FailedCount != 2 || after != before {
		t.Fatalf("unexpected config failure run: %+v calls before=%d after=%d", configFailed, before, after)
	}
}

func assertScheduleBusyLease(ctx context.Context, t *testing.T, svc *Service, scripts *scheduleFakeScripts, jobID uint64) {
	t.Helper()
	// A held lease makes run-now busy.
	scripts.mu.Lock()
	scripts.scripts[1].Status = script.StatusActive
	scripts.mu.Unlock()
	if _, _, err := svc.claimLease(ctx, jobID, svc.now()); err != nil {
		t.Fatalf("claim lease for busy check: %v", err)
	}
	if _, err := svc.RunNow(ctx, 3, 7, jobID, nil); err == nil || err.Error() != keyBusy {
		t.Fatalf("busy run-now error = %v, want busy", err)
	}
	var lease Lease
	if err := svc.db.Where("job_id = ?", jobID).First(&lease).Error; err != nil {
		t.Fatal(err)
	}
	svc.releaseLease(ctx, jobID, lease.LeaseVersion, svc.now())
}

func TestScheduleRunNowMetadataOnlyAndOutcomes(t *testing.T) {
	svc, scripts, _, _ := newScheduleTestService(t)
	ctx := tenantCtx(3)
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 9}
	job := mustCreateSchedule(t, svc, 3, 7, validScheduleRequest())

	run, err := svc.RunNow(ctx, 3, 7, job.ID, scope)
	if err != nil {
		t.Fatalf("run now: %v", err)
	}
	if run.Status != StatusSuccess || run.TriggerSource != TriggerManual || run.HostCount != 2 || run.SuccessCount != 2 || run.FailedCount != 0 || len(run.HostResults) != 2 {
		t.Fatalf("unexpected successful run: %+v", run)
	}
	if run.HostResults[0].HostID != 10 || run.HostResults[1].HostID != 11 ||
		run.HostResults[0].Result != remoteaccess.ResultSuccess || run.HostResults[0].RecordID == 0 {
		t.Fatalf("unexpected host results: %+v", run.HostResults)
	}
	verifyScheduleRunMetadata(t, svc, scripts, job, scope, run)
	assertSchedulePartialAndFailedRuns(ctx, t, svc, scripts, job.ID)
	assertScheduleBusyLease(ctx, t, svc, scripts, job.ID)

	// Inspection script returns fixed summary counts only.
	inspectReq := validScheduleRequest()
	inspectReq.Name = "tenant-inspection"
	inspectReq.ScriptID = 4
	inspectionJob := mustCreateSchedule(t, svc, 3, 7, inspectReq)
	inspRun, err := svc.RunNow(ctx, 3, 7, inspectionJob.ID, nil)
	if err != nil {
		t.Fatalf("inspection run: %v", err)
	}
	item := inspRun.HostResults[0]
	if inspRun.Status != StatusSuccess || item.Result != remoteaccess.ResultSuccess || item.InspectionOverallState != inspection.CheckStatusPass || item.CheckCount != 2 || item.PassCount != 2 {
		t.Fatalf("unexpected inspection run metadata: %+v", inspRun)
	}
}

func verifyScheduleLeaseClaimRenewAndFencing(ctx context.Context, t *testing.T, svcA, svcB *Service, jobID uint64, clock *testClock) {
	t.Helper()
	now := clock.Now()
	versionA, claimed, err := svcA.claimLease(ctx, jobID, now)
	if err != nil || !claimed || versionA == 0 {
		t.Fatalf("claim A = %d %v %v", versionA, claimed, err)
	}
	if _, claimedB, err := svcB.claimLease(ctx, jobID, now); err != nil || claimedB {
		t.Fatalf("claim B while held = %v %v, want false", claimedB, err)
	}
	clock.Add(20 * time.Second)
	if ok, err := svcA.renewLease(ctx, jobID, versionA, clock.Now()); err != nil || !ok {
		t.Fatalf("renew A = %v %v, want true", ok, err)
	}
	clock.Add(65 * time.Second) // A's renewed lease expires at t+80s, now t+85s
	versionB, claimedB, err := svcB.claimLease(ctx, jobID, clock.Now())
	if err != nil || !claimedB || versionB <= versionA {
		t.Fatalf("expired lease takeover = %d %v %v", versionB, claimedB, err)
	}
	if ok, _ := svcA.renewLease(ctx, jobID, versionA, clock.Now()); ok {
		t.Fatal("stale holder renewed after fencing takeover")
	}
	// Stale holder release must not free B's lease.
	svcA.releaseLease(ctx, jobID, versionA, clock.Now())
	var lease Lease
	if err := svcA.db.Where("job_id = ?", jobID).First(&lease).Error; err != nil || lease.Holder != "instance-b" || lease.LeaseVersion != versionB {
		t.Fatalf("stale release disturbed holder B: %+v err=%v", lease, err)
	}
	if ok, err := svcB.renewLease(ctx, jobID, versionB, clock.Now()); err != nil || !ok {
		t.Fatalf("renew B = %v %v", ok, err)
	}
	svcB.releaseLease(ctx, jobID, versionB, clock.Now())
	if err := svcA.db.Where("job_id = ?", jobID).First(&lease).Error; err != nil || lease.Holder != "" {
		t.Fatalf("lease B not released: %+v err=%v", lease, err)
	}
}

func verifyScheduleOrphanRunReconciliation(ctx context.Context, t *testing.T, svcA *Service, jobID uint64, now time.Time) {
	t.Helper()
	// A running row left behind when a new lease is claimed is reconciled as
	// failed/leaseLost instead of staying stuck.
	orphan := Run{
		TenantID: 3, JobID: jobID, TriggerSource: TriggerCron, FireInstance: "crafted-orphan",
		Status: StatusRunning, HostCount: 1, StartedAt: now,
	}
	if err := svcA.db.Create(&orphan).Error; err != nil {
		t.Fatalf("create orphan run: %v", err)
	}
	if _, claimed, err := svcA.claimLease(ctx, jobID, svcA.now()); err != nil || !claimed {
		t.Fatalf("reclaim lease: %v %v", claimed, err)
	}
	var reconciled Run
	if err := svcA.db.Where("id = ?", orphan.ID).First(&reconciled).Error; err != nil {
		t.Fatal(err)
	}
	if reconciled.Status != StatusFailed || reconciled.ErrorKey != keyLeaseLost || reconciled.FinishedAt == nil {
		t.Fatalf("orphan run not reconciled: %+v", reconciled)
	}
	var orphanJob Job
	if err := svcA.db.Where("id = ?", jobID).First(&orphanJob).Error; err != nil {
		t.Fatal(err)
	}
	if orphanJob.LastRunID != orphan.ID || orphanJob.LastRunStatus != StatusFailed || orphanJob.LastErrorKey != keyLeaseLost {
		t.Fatalf("orphan reconciliation did not update job summary: %+v", orphanJob)
	}
}

func TestScheduleLeaseSingleFlightRenewalAndFencing(t *testing.T) {
	svcA, scripts, hosts, clock := newScheduleTestService(t)
	svcB := NewService(svcA.db, scripts, hosts)
	svcB.now = clock.Now
	svcB.leaseSeconds = 60
	svcB.instanceID = "instance-b"
	ctx := tenantCtx(3)
	job := mustCreateSchedule(t, svcA, 3, 7, validScheduleRequest())
	now := clock.Now()
	verifyScheduleLeaseClaimRenewAndFencing(ctx, t, svcA, svcB, job.ID, clock)
	verifyScheduleOrphanRunReconciliation(ctx, t, svcA, job.ID, now)
}

func TestScheduleFinalizeFencingDoesNotOverwriteTakeover(t *testing.T) {
	svcA, scripts, hosts, clock := newScheduleTestService(t)
	svcB := NewService(svcA.db, scripts, hosts)
	svcB.now = clock.Now
	svcB.leaseSeconds = 60
	svcB.instanceID = "instance-b-fence"
	ctx := tenantCtx(3)
	job := mustCreateSchedule(t, svcA, 3, 7, validScheduleRequest())

	versionA, claimed, err := svcA.claimLease(ctx, job.ID, clock.Now())
	if err != nil || !claimed {
		t.Fatalf("claim A = %v %v", claimed, err)
	}
	started := clock.Now()
	stale := Run{
		TenantID: 3, JobID: job.ID, TriggerSource: TriggerCron, FireInstance: "stale-exec",
		Status: StatusRunning, HostCount: 1, StartedAt: started,
	}
	if err := svcA.db.Create(&stale).Error; err != nil {
		t.Fatal(err)
	}
	clock.Add(2 * time.Minute)
	if _, claimedB, err := svcB.claimLease(ctx, job.ID, clock.Now()); err != nil || !claimedB {
		t.Fatalf("takeover B = %v %v", claimedB, err)
	}
	// A stale executor still thinks it completed successfully before its next
	// renewal tick observes the lost lease. Fencing must reject its write.
	jobRow, err := svcA.getJob(ctx, 3, job.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := svcA.finalizeRun(ctx, finalizeRunInput{
		job: jobRow, run: &stale, leaseVersion: versionA, leaseLost: false,
		status: StatusSuccess, errorKey: "", results: []HostResult{{
			HostID: 10, Result: remoteaccess.ResultSuccess, DurationMs: 5,
		}}, finishedAt: clock.Now(),
	}); err != nil {
		t.Fatalf("stale finalize returned error: %v", err)
	}
	var stored Run
	if err := svcA.db.Where("id = ?", stale.ID).First(&stored).Error; err != nil {
		t.Fatal(err)
	}
	if stored.Status != StatusFailed || stored.ErrorKey != keyLeaseLost {
		t.Fatalf("stale finalize overwrote takeover run: %+v", stored)
	}
	if stale.Status != StatusFailed || stale.ErrorKey != keyLeaseLost {
		t.Fatalf("stale in-memory run not fenced: %+v", stale)
	}
	var storedJob Job
	if err := svcA.db.Where("id = ?", job.ID).First(&storedJob).Error; err != nil {
		t.Fatal(err)
	}
	if storedJob.LastRunStatus != StatusFailed || storedJob.LastErrorKey != keyLeaseLost {
		t.Fatalf("stale finalize overwrote job summary: %+v", storedJob)
	}
}

func TestScheduleConcurrentProcessDueSingleExecution(t *testing.T) {
	svcA, scripts, hosts, clock := newScheduleTestService(t)
	svcB := NewService(svcA.db, scripts, hosts)
	svcB.now = clock.Now
	svcB.leaseSeconds = 60
	svcB.instanceID = "instance-process-b"
	job := mustCreateSchedule(t, svcA, 3, 7, validScheduleRequest())
	clock.Set(time.Date(2026, 12, 21, 10, 5, 1, 0, time.UTC))

	var wg sync.WaitGroup
	counts := make([]int, 2)
	errs := make([]error, 2)
	start := make(chan struct{})
	for i, svc := range []*Service{svcA, svcB} {
		wg.Add(1)
		go func(index int, service *Service) {
			defer wg.Done()
			<-start
			counts[index], errs[index] = service.ProcessDue(tenantCtx(3))
		}(i, svc)
	}
	close(start)
	wg.Wait()
	if errs[0] != nil || errs[1] != nil {
		t.Fatalf("concurrent ProcessDue errors: %v %v", errs[0], errs[1])
	}
	if counts[0]+counts[1] != 1 {
		t.Fatalf("concurrent ProcessDue processed = %d + %d, want 1", counts[0], counts[1])
	}
	var runCount int64
	if err := svcA.db.Model(&Run{}).Where("job_id = ?", job.ID).Count(&runCount).Error; err != nil || runCount != 1 {
		t.Fatalf("concurrent ProcessDue runs = %d err=%v, want 1", runCount, err)
	}
}

func TestScheduleRunNowTimeoutAndCancelOutcomes(t *testing.T) {
	svc, scripts, _, _ := newScheduleTestService(t)
	ctx := tenantCtx(3)
	job := mustCreateSchedule(t, svc, 3, 7, validScheduleRequest())

	scripts.mu.Lock()
	scripts.commandFunc = func(runCtx context.Context, _, _, _, _ uint64, _ map[string]interface{}, _ *common.DataScopeReq) (*script.CommandRunResponse, error) {
		<-runCtx.Done()
		return nil, runCtx.Err()
	}
	scripts.mu.Unlock()
	svc.maxRun = 60 * time.Millisecond
	timeoutRun, err := svc.RunNow(ctx, 3, 7, job.ID, nil)
	if err != nil {
		t.Fatalf("timeout run-now returned request error: %v", err)
	}
	if timeoutRun.Status != StatusTimeout || timeoutRun.ErrorKey != remoteaccess.KeyTimeout {
		t.Fatalf("timeout run = %+v, want timeout/keyTimeout", timeoutRun)
	}

	svc.maxRun = 5 * time.Second
	parent, cancel := context.WithCancel(ctx)
	defer cancel()
	started := make(chan struct{}, 1)
	scripts.mu.Lock()
	scripts.commandFunc = func(runCtx context.Context, _, _, hostID, _ uint64, _ map[string]interface{}, _ *common.DataScopeReq) (*script.CommandRunResponse, error) {
		select {
		case started <- struct{}{}:
		default:
		}
		<-runCtx.Done()
		return nil, runCtx.Err()
	}
	scripts.mu.Unlock()
	done := make(chan *RunResponse, 1)
	errCh := make(chan error, 1)
	go func() {
		run, runErr := svc.RunNow(parent, 3, 7, job.ID, nil)
		if runErr != nil {
			errCh <- runErr
			return
		}
		done <- run
	}()
	select {
	case <-started:
	case <-time.After(2 * time.Second):
		t.Fatal("cancel run-now did not start")
	}
	cancel()
	select {
	case run := <-done:
		if run.Status != StatusCancelled || run.ErrorKey != remoteaccess.KeyCancelled {
			t.Fatalf("cancelled run = %+v, want cancelled/keyCancelled", run)
		}
	case err := <-errCh:
		t.Fatalf("cancel run-now returned error: %v", err)
	case <-time.After(2 * time.Second):
		t.Fatal("cancel run-now did not finish")
	}
}

func TestScheduleLeaseLossCancelsInFlightRun(t *testing.T) {
	svcA, scripts, hosts, clock := newScheduleTestService(t)
	svcA.leaseSeconds = 1
	ctx := tenantCtx(3)
	job := mustCreateSchedule(t, svcA, 3, 7, validScheduleRequest())

	started := make(chan struct{}, 1)
	scripts.mu.Lock()
	scripts.commandFunc = func(runCtx context.Context, _, _, hostID, _ uint64, _ map[string]interface{}, _ *common.DataScopeReq) (*script.CommandRunResponse, error) {
		select {
		case started <- struct{}{}:
		default:
		}
		<-runCtx.Done()
		return nil, runCtx.Err()
	}
	scripts.mu.Unlock()

	done := make(chan *RunResponse, 1)
	errCh := make(chan error, 1)
	go func() {
		run, err := svcA.RunNow(ctx, 3, 7, job.ID, nil)
		if err != nil {
			errCh <- err
			return
		}
		done <- run
	}()
	select {
	case <-started:
	case <-time.After(2 * time.Second):
		t.Fatal("run-now did not start executing")
	}
	// Expire A's lease and let another instance take it over.
	clock.Add(2 * time.Second)
	svcB := NewService(svcA.db, scripts, hosts)
	svcB.now = clock.Now
	svcB.leaseSeconds = 60
	svcB.instanceID = "instance-b-loss"
	if _, claimed, err := svcB.claimLease(ctx, job.ID, clock.Now()); err != nil || !claimed {
		t.Fatalf("takeover lease = %v %v", claimed, err)
	}
	select {
	case run := <-done:
		if run.Status != StatusFailed || run.ErrorKey != keyLeaseLost {
			t.Fatalf("lease-loss run = %+v, want failed/leaseLost", run)
		}
	case err := <-errCh:
		t.Fatalf("run-now returned request error on lease loss: %v", err)
	case <-time.After(3 * time.Second):
		t.Fatal("run-now did not stop after lease loss")
	}
	var lease Lease
	if err := svcA.db.Where("job_id = ?", job.ID).First(&lease).Error; err != nil || lease.Holder != "instance-b-loss" {
		t.Fatalf("lease after lost run = %+v err=%v", lease, err)
	}
}

func assertScheduleDueProcessFirstRun(ctx context.Context, t *testing.T, svc *Service, jobID uint64, clock *testClock) {
	t.Helper()
	if processed, err := svc.ProcessDue(ctx); err != nil || processed != 0 {
		t.Fatalf("not-yet-due ProcessDue = %d %v, want 0", processed, err)
	}
	clock.Set(time.Date(2026, 12, 21, 10, 5, 1, 0, time.UTC))
	processed, err := svc.ProcessDue(ctx)
	if err != nil || processed != 1 {
		t.Fatalf("due ProcessDue = %d %v, want 1", processed, err)
	}
	var stored Job
	if err := svc.db.Where("id = ?", jobID).First(&stored).Error; err != nil {
		t.Fatal(err)
	}
	if stored.NextFireAt == nil || stored.NextFireAt.UTC().Format(time.RFC3339) != "2026-12-21T10:10:00Z" {
		t.Fatalf("next_fire_at after due run = %v", stored.NextFireAt)
	}
	if stored.LastRunStatus != StatusSuccess || stored.LastRunID == 0 {
		t.Fatalf("job summary after due run = %+v", stored)
	}
	var runs []Run
	if err := svc.db.Where("job_id = ?", jobID).Order("id asc").Find(&runs).Error; err != nil || len(runs) != 1 {
		t.Fatalf("runs after due = %+v err=%v", runs, err)
	}
	if runs[0].TriggerSource != TriggerCron || runs[0].ScheduledFor == nil ||
		runs[0].ScheduledFor.UTC().Format(time.RFC3339) != "2026-12-21T10:05:00Z" || runs[0].Status != StatusSuccess {
		t.Fatalf("unexpected cron run: %+v", runs[0])
	}
}

func TestScheduleProcessDueAdvancesCursorAndIsIdempotent(t *testing.T) {
	svc, scripts, _, clock := newScheduleTestService(t)
	ctx := tenantCtx(3)
	job := mustCreateSchedule(t, svc, 3, 7, validScheduleRequest())
	assertScheduleDueProcessFirstRun(ctx, t, svc, job.ID, clock)

	// Missed fires are coalesced: next cursor advances from now, not from the
	// old scheduled point.
	clock.Set(time.Date(2026, 12, 21, 10, 45, 30, 0, time.UTC))
	if processed, err := svc.ProcessDue(ctx); err != nil || processed != 1 {
		t.Fatalf("misfire ProcessDue = %d %v, want 1", processed, err)
	}
	var stored Job
	if err := svc.db.Where("id = ?", job.ID).First(&stored).Error; err != nil {
		t.Fatal(err)
	}
	if stored.NextFireAt.UTC().Format(time.RFC3339) != "2026-12-21T10:50:00Z" {
		t.Fatalf("misfire skip cursor = %v, want 10:50", stored.NextFireAt)
	}
	// Rewind only next_fire_at to the already-executed 10:10 point: the unique
	// (job_id, fire_instance) key must prevent a duplicate execution.
	if err := svc.db.Model(&Job{}).Where("id = ?", job.ID).Update("next_fire_at", time.Date(2026, 12, 21, 10, 10, 0, 0, time.UTC)).Error; err != nil {
		t.Fatal(err)
	}
	before, _ := scripts.calls()
	if processed, err := svc.ProcessDue(ctx); err != nil || processed != 0 {
		t.Fatalf("duplicate ProcessDue = %d %v, want 0", processed, err)
	}
	after, _ := scripts.calls()
	var total int64
	if err := svc.db.Model(&Run{}).Where("job_id = ?", job.ID).Count(&total).Error; err != nil || total != 2 || after != before {
		t.Fatalf("duplicate fire executed: runs=%d before=%d after=%d err=%v", total, before, after, err)
	}
	// Disabled jobs are never picked up.
	if _, err := svc.SetEnabled(ctx, 3, 7, job.ID, false); err != nil {
		t.Fatal(err)
	}
	clock.Set(time.Date(2026, 12, 22, 0, 0, 0, 0, time.UTC))
	if processed, err := svc.ProcessDue(ctx); err != nil || processed != 0 {
		t.Fatalf("disabled ProcessDue = %d %v, want 0", processed, err)
	}
}

func TestScheduleRunLoopExecutesDueJobAndStops(t *testing.T) {
	svc, _, _, clock := newScheduleTestService(t)
	job := mustCreateSchedule(t, svc, 3, 7, validScheduleRequest())
	clock.Set(time.Date(2026, 12, 21, 10, 5, 1, 0, time.UTC))
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		svc.RunLoop(ctx, 10*time.Millisecond)
	}()
	deadline := time.Now().Add(3 * time.Second)
	for {
		var count int64
		if err := svc.db.Model(&Run{}).Where("job_id = ?", job.ID).Count(&count).Error; err == nil && count == 1 {
			break
		}
		if time.Now().After(deadline) {
			cancel()
			t.Fatal("RunLoop did not execute due job")
		}
		time.Sleep(10 * time.Millisecond)
	}
	cancel()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("RunLoop did not stop after cancellation")
	}
}

func TestSchedulePruneRetainsLatestRuns(t *testing.T) {
	svc, _, _, _ := newScheduleTestService(t)
	ctx := tenantCtx(3)
	job := mustCreateSchedule(t, svc, 3, 7, validScheduleRequest())
	now := svc.now()
	base := Run{
		TenantID: 3, JobID: job.ID, TriggerSource: TriggerCron, Status: StatusFailed,
		HostCount: 1, SuccessCount: 0, FailedCount: 1, StartedAt: now,
	}
	for i := 0; i < maxRetainedRuns+5; i++ {
		item := base
		item.FireInstance = "seed-" + string(rune('a'+i%26)) + "-" + time.Duration(i).String()
		if err := svc.db.Create(&item).Error; err != nil {
			t.Fatalf("seed run %d: %v", i, err)
		}
	}
	run, err := svc.RunNow(ctx, 3, 7, job.ID, nil)
	if err != nil {
		t.Fatalf("run-now for prune: %v", err)
	}
	var total int64
	if err := svc.db.Model(&Run{}).Where("job_id = ?", job.ID).Count(&total).Error; err != nil || total != maxRetainedRuns {
		t.Fatalf("retained runs = %d err=%v, want %d", total, err, maxRetainedRuns)
	}
	var newest Run
	if err := svc.db.Where("job_id = ?", job.ID).Order("id desc").First(&newest).Error; err != nil || newest.ID != run.ID {
		t.Fatalf("latest run pruned: newest=%d want=%d err=%v", newest.ID, run.ID, err)
	}
}

func TestScheduleDeleteCleansLeaseAndRuns(t *testing.T) {
	svc, _, _, _ := newScheduleTestService(t)
	ctx := tenantCtx(3)
	job := mustCreateSchedule(t, svc, 3, 7, validScheduleRequest())
	if _, err := svc.RunNow(ctx, 3, 7, job.ID, nil); err != nil {
		t.Fatal(err)
	}
	if err := svc.Delete(ctx, 4, job.ID); err == nil || err.Error() != keyNotFound {
		t.Fatalf("cross-tenant delete error = %v, want notFound", err)
	}
	if err := svc.Delete(ctx, 3, job.ID); err != nil {
		t.Fatalf("delete job: %v", err)
	}
	for _, model := range []interface{}{&Job{}, &Run{}, &Lease{}} {
		var count int64
		if err := svc.db.Model(model).Count(&count).Error; err != nil || count != 0 {
			t.Fatalf("rows left after delete for %T: %d err=%v", model, count, err)
		}
	}
	if _, err := svc.Get(ctx, 3, job.ID); err == nil || err.Error() != keyNotFound {
		t.Fatalf("deleted job get error = %v", err)
	}
}

func TestScheduleTenantIsolationOnReadsAndRuns(t *testing.T) {
	svc, _, _, _ := newScheduleTestService(t)
	ctx3 := tenantCtx(3)
	ctx4 := tenantCtx(4)
	job := mustCreateSchedule(t, svc, 3, 7, validScheduleRequest())
	if _, err := svc.Get(ctx4, 4, job.ID); err == nil || err.Error() != keyNotFound {
		t.Fatalf("cross-tenant get error = %v", err)
	}
	if runs, err := svc.ListRuns(ctx4, 4, job.ID, 10); err == nil || err.Error() != keyNotFound || len(runs) != 0 {
		t.Fatalf("cross-tenant list runs = %+v err=%v", runs, err)
	}
	if _, err := svc.RunNow(ctx4, 4, 9, job.ID, nil); err == nil || err.Error() != keyNotFound {
		t.Fatalf("cross-tenant run-now error = %v", err)
	}
	if _, err := svc.SetEnabled(ctx4, 4, 9, job.ID, false); err == nil || err.Error() != keyNotFound {
		t.Fatalf("cross-tenant state error = %v", err)
	}
	if _, err := svc.SetEnabled(ctx3, 3, 7, job.ID, false); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.RunNow(ctx3, 3, 7, job.ID, nil); err != nil {
		t.Fatalf("run-now disabled job should still work for troubleshooting: %v", err)
	}
	runs, err := svc.ListRuns(ctx3, 3, job.ID, 10)
	if err != nil || len(runs) != 1 || runs[0].Status != StatusSuccess {
		t.Fatalf("list runs = %+v err=%v", runs, err)
	}
}

func TestSchedulePreviewAndRequestValidation(t *testing.T) {
	svc, _, _, _ := newScheduleTestService(t)
	preview, err := svc.Preview(context.Background(), PreviewRequest{CronExpr: "0 9 * * 1-5", Timezone: "Asia/Shanghai"})
	if err != nil {
		t.Fatalf("preview: %v", err)
	}
	if preview.CronExpr != "0 9 * * 1-5" || preview.Timezone != "Asia/Shanghai" || len(preview.NextFireAt) != 5 {
		t.Fatalf("unexpected preview: %+v", preview)
	}
	if preview.NextFireAt[0] != "2026-12-22T09:00:00+08:00" {
		t.Fatalf("unexpected first preview time: %s", preview.NextFireAt[0])
	}
	if _, err := svc.Preview(context.Background(), PreviewRequest{CronExpr: "bad", Timezone: "UTC"}); err == nil || err.Error() != keyCronInvalid {
		t.Fatalf("invalid preview error = %v", err)
	}
	// Update with invalid cron/timezone must not mutate persisted config.
	job := mustCreateSchedule(t, svc, 3, 7, validScheduleRequest())
	bad := validScheduleRequest()
	bad.CronExpr = "* * *"
	if _, err := svc.Update(tenantCtx(3), 3, 7, job.ID, bad, nil); err == nil || err.Error() != keyCronInvalid {
		t.Fatalf("invalid cron update error = %v", err)
	}
	bad = validScheduleRequest()
	bad.Timezone = "Local"
	if _, err := svc.Update(tenantCtx(3), 3, 7, job.ID, bad, nil); err == nil || err.Error() != keyTimezoneInvalid {
		t.Fatalf("invalid timezone update error = %v", err)
	}
}
