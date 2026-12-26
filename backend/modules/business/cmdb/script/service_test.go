package script

import (
	"context"
	"errors"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	mysqlDriver "github.com/go-sql-driver/mysql"
)

type fakeCommandExecutor struct {
	calls   int
	lastReq command.ExecuteRequest
	lastTen uint64
	lastUsr uint64
	lastHst uint64
	resp    *command.ExecuteResponse
	err     error
}

func (f *fakeCommandExecutor) Execute(_ context.Context, tenantID, userID, hostID uint64, req command.ExecuteRequest, _ *common.DataScopeReq) (*command.ExecuteResponse, error) {
	f.calls++
	f.lastTen, f.lastUsr, f.lastHst, f.lastReq = tenantID, userID, hostID, req
	if f.err != nil {
		return nil, f.err
	}
	if f.resp != nil {
		return f.resp, nil
	}
	return &command.ExecuteResponse{
		ID: 11, HostID: hostID, Result: "success", ExitCode: 0,
		Stdout: "ok", Stderr: "", OutputBytes: 2, DurationMs: 7, OccurredAt: "2026-12-21T00:00:00Z",
	}, nil
}

type fakeInspectionExecutor struct {
	calls   int
	lastReq inspection.CustomInspectionRequest
	lastHst uint64
	resp    *inspection.RunResponse
	err     error
}

func (f *fakeInspectionExecutor) RunCustom(_ context.Context, _, _, hostID uint64, req inspection.CustomInspectionRequest, _ *common.DataScopeReq) (*inspection.RunResponse, error) {
	f.calls++
	f.lastHst, f.lastReq = hostID, req
	if f.err != nil {
		return nil, f.err
	}
	if f.resp != nil {
		return f.resp, nil
	}
	return &inspection.RunResponse{
		ID: 21, HostID: hostID, Profile: req.Profile, Result: "success", OverallStatus: "pass",
		CheckCount: len(req.Checks), PassCount: len(req.Checks), DurationMs: 12,
		OccurredAt: "2026-12-21T00:00:00Z", Checks: []inspection.CheckResult{{ID: req.Checks[0].ID, Status: "pass", Summary: "exit 0"}},
	}, nil
}

func newTestService(t *testing.T) (*Service, *fakeCommandExecutor, *fakeInspectionExecutor) {
	t.Helper()
	db := testmysql.Open(t)
	commands := &fakeCommandExecutor{}
	inspections := &fakeInspectionExecutor{}
	service := NewService(db, commands, inspections)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate scripts: %v", err)
	}
	if err := SeedBuiltins(db); err != nil {
		t.Fatalf("seed builtin scripts: %v", err)
	}
	return service, commands, inspections
}

func TestBuiltinsSeedReadOnlyAndVisibleToEveryTenant(t *testing.T) {
	service, _, _ := newTestService(t)
	if err := SeedBuiltins(service.db); err != nil {
		t.Fatalf("second seed must be idempotent: %v", err)
	}
	tenantA, err := service.List(context.Background(), 101, ListQuery{})
	if err != nil {
		t.Fatalf("list builtins: %v", err)
	}
	if len(tenantA) < 4 {
		t.Fatalf("expected builtin scripts, got %+v", tenantA)
	}
	builtinCount := 0
	for _, item := range tenantA {
		if item.Builtin {
			builtinCount++
		}
	}
	if builtinCount < 4 {
		t.Fatalf("expected at least 4 builtin scripts, got %d", builtinCount)
	}
	cmdBuiltin := tenantA[0]
	if _, err := service.Update(context.Background(), 101, 7, cmdBuiltin.ID, Request{
		Key: "edited", Name: "Edited", Kind: KindCommand, Body: "id",
	}); err == nil || err.Error() != KeyBuiltinReadonly {
		t.Fatalf("update builtin error = %v", err)
	}
	if err := service.Delete(context.Background(), 101, cmdBuiltin.ID); err == nil || err.Error() != KeyBuiltinReadonly {
		t.Fatalf("delete builtin error = %v", err)
	}
	tenantB, err := service.List(context.Background(), 202, ListQuery{})
	if err != nil || len(tenantB) != len(tenantA) {
		t.Fatalf("builtins should be visible to another tenant: %v len=%d/%d", err, len(tenantB), len(tenantA))
	}
}

func assertScriptTenantIsolation(t *testing.T, service *Service, created *Response) {
	t.Helper()
	if _, err := service.Get(context.Background(), 202, created.ID); err == nil || err.Error() != KeyNotFound {
		t.Fatalf("cross-tenant get error = %v", err)
	}
	if _, err := service.Update(context.Background(), 202, 9, created.ID, Request{Key: "check-disk", Name: "Hijack", Kind: KindCommand, Body: "id"}); err == nil || err.Error() != KeyNotFound {
		t.Fatalf("cross-tenant update error = %v", err)
	}
	if err := service.Delete(context.Background(), 202, created.ID); err == nil || err.Error() != KeyNotFound {
		t.Fatalf("cross-tenant delete error = %v", err)
	}
	otherList, err := service.List(context.Background(), 202, ListQuery{Keyword: "check-disk"})
	if err != nil || len(otherList) != 0 {
		t.Fatalf("cross-tenant list leaked: %v %+v", err, otherList)
	}
	filtered, err := service.List(context.Background(), 101, ListQuery{Keyword: "check-disk", Kind: KindCommand, Status: StatusActive})
	if err != nil || len(filtered) != 1 || filtered[0].ID != created.ID {
		t.Fatalf("filtered list = %v %+v", err, filtered)
	}
}

func assertScriptUpdateAndDelete(t *testing.T, service *Service, created *Response) {
	t.Helper()
	updated, err := service.Update(context.Background(), 101, 8, created.ID, Request{
		Key: "check-disk", Name: "Check Disk v2", Kind: KindCommand, Body: "df -k -- {{path}}",
		Parameters: []ParameterDef{{Key: "path", Type: "string", Required: true, Default: "/", Pattern: `^/[A-Za-z0-9._/-]*$`, MaxLength: 100}},
		Status:     StatusDisabled, TimeoutSeconds: 20,
	})
	if err != nil {
		t.Fatalf("update script: %v", err)
	}
	if updated.Version != 2 || updated.Name != "Check Disk v2" || updated.Status != StatusDisabled || updated.UpdatedBy != "8" || updated.TimeoutSeconds != 20 {
		t.Fatalf("unexpected updated script: %+v", updated)
	}
	if err := service.Delete(context.Background(), 101, created.ID); err != nil {
		t.Fatalf("delete own script: %v", err)
	}
	if _, err := service.Get(context.Background(), 101, created.ID); err == nil || err.Error() != KeyNotFound {
		t.Fatalf("deleted script lookup error = %v", err)
	}
}

func TestScriptCRUDTenantIsolationAndValidation(t *testing.T) {
	service, _, _ := newTestService(t)
	created, err := service.Create(context.Background(), 101, 7, Request{
		Key: "check-disk", Name: "Check Disk", Description: "df check", Kind: KindCommand,
		Body:       "df -h -- {{path}}",
		Parameters: []ParameterDef{{Key: "path", Type: "string", Required: true, Default: "/", Pattern: `^/[A-Za-z0-9._/-]*$`, MaxLength: 100}},
	})
	if err != nil {
		t.Fatalf("create script: %v", err)
	}
	if created.ID == 0 || created.Builtin || created.Version != 1 || created.TimeoutSeconds != defaultCommandTimeout || created.Status != StatusActive || created.CreatedBy != "7" {
		t.Fatalf("unexpected created script: %+v", created)
	}
	if _, err := service.Create(context.Background(), 101, 7, Request{Key: "check-disk", Name: "dup", Kind: KindCommand, Body: "id"}); err == nil || err.Error() != KeyKeyExists {
		t.Fatalf("duplicate key error = %v", err)
	}
	if _, err := service.Create(context.Background(), 101, 7, Request{Key: "uptime", Name: "shadow builtin", Kind: KindCommand, Body: "id"}); err == nil || err.Error() != KeyKeyExists {
		t.Fatalf("builtin shadow error = %v", err)
	}
	if _, err := service.Create(context.Background(), 101, 7, Request{Key: "bad", Name: "Bad", Kind: KindCommand, Body: "echo {{missing}}"}); err == nil || err.Error() != KeyBodyInvalid {
		t.Fatalf("undeclared placeholder error = %v", err)
	}
	assertScriptTenantIsolation(t, service, created)
	assertScriptUpdateAndDelete(t, service, created)
}

func TestServiceUpdateRejectsKeyKindChangesAndClassifiesDuplicates(t *testing.T) {
	service, _, _ := newTestService(t)
	created, err := service.Create(context.Background(), 101, 7, Request{
		Key: "lock-key", Name: "Lock", Kind: KindCommand, Body: "id",
	})
	if err != nil {
		t.Fatalf("create script: %v", err)
	}
	if _, err := service.Update(context.Background(), 101, 7, created.ID, Request{
		Key: "other-key", Name: "Lock", Kind: KindCommand, Body: "id",
	}); err == nil || err.Error() != KeyKeyImmutable {
		t.Fatalf("key change error = %v, want %s", err, KeyKeyImmutable)
	}
	if _, err := service.Update(context.Background(), 101, 7, created.ID, Request{
		Key: "lock-key", Name: "Lock", Kind: KindInspection,
		Checks: []CheckDef{{ID: "kernel", Command: "uname -s"}},
	}); err == nil || err.Error() != KeyKindImmutable {
		t.Fatalf("kind change error = %v, want %s", err, KeyKindImmutable)
	}
	if !isDuplicateKeyError(&mysqlDriver.MySQLError{Number: 1062}) {
		t.Fatal("mysql 1062 must be classified as duplicate key")
	}
	if isDuplicateKeyError(errors.New("other")) {
		t.Fatal("non-mysql error must not be classified as duplicate key")
	}
}

func TestCompatPlatformScriptsRemainMutableAndIsolatedFromTenants(t *testing.T) {
	service, _, _ := newTestService(t)
	created, err := service.Create(context.Background(), 0, 7, Request{
		Key: "compat-cmd", Name: "Compat command", Kind: KindCommand, Body: "uptime",
	})
	if err != nil {
		t.Fatalf("create compat script: %v", err)
	}
	if created.Builtin || created.CreatedBy != "7" {
		t.Fatalf("compat script must not be builtin: %+v", created)
	}
	updated, err := service.Update(context.Background(), 0, 8, created.ID, Request{
		Key: "compat-cmd", Name: "Compat command v2", Kind: KindCommand, Body: "uptime",
	})
	if err != nil || updated.Version != 2 || updated.Name != "Compat command v2" {
		t.Fatalf("update compat script: %v %+v", err, updated)
	}
	if _, err := service.Get(context.Background(), 101, created.ID); err == nil || err.Error() != KeyNotFound {
		t.Fatalf("tenant must not see compat script: %v", err)
	}
	tenantList, err := service.List(context.Background(), 101, ListQuery{Keyword: "compat-cmd"})
	if err != nil || len(tenantList) != 0 {
		t.Fatalf("tenant list leaked compat script: %v %+v", err, tenantList)
	}
	platformList, err := service.List(context.Background(), 0, ListQuery{Keyword: "compat-cmd"})
	if err != nil || len(platformList) != 1 || platformList[0].ID != created.ID {
		t.Fatalf("platform list missing compat script: %v %+v", err, platformList)
	}
	if err := service.Delete(context.Background(), 0, created.ID); err != nil {
		t.Fatalf("delete compat script: %v", err)
	}
}

func assertRunCommandValidationErrors(t *testing.T, service *Service, commands *fakeCommandExecutor, created *Response) {
	t.Helper()
	if _, err := service.RunCommand(context.Background(), 202, 7, 5, created.ID, map[string]interface{}{"path": "/"}, nil); err == nil || err.Error() != KeyNotFound {
		t.Fatalf("cross-tenant run command error = %v", err)
	}
	if _, err := service.RunCommand(context.Background(), 101, 7, 5, created.ID, map[string]interface{}{}, nil); err == nil || err.Error() != KeyParamRequired {
		t.Fatalf("missing param run error = %v", err)
	}
	if _, err := service.RunCommand(context.Background(), 101, 7, 5, created.ID, map[string]interface{}{"path": "/", "extra": "x"}, nil); err == nil || err.Error() != KeyParamInvalid {
		t.Fatalf("unknown param run error = %v", err)
	}
	commands.err = errors.New("remote failure detail")
	if _, err := service.RunCommand(context.Background(), 101, 7, 5, created.ID, map[string]interface{}{"path": "/"}, nil); err == nil || err.Error() != "remote failure detail" {
		t.Fatalf("delegated error = %v", err)
	}
	commands.err = nil
}

func assertRunCommandDisabledRejected(t *testing.T, service *Service, created *Response) {
	t.Helper()
	if _, err := service.Update(context.Background(), 101, 7, created.ID, Request{
		Key: "echo-path", Name: "Echo Path", Kind: KindCommand, Body: "echo {{path}}",
		Parameters: []ParameterDef{{Key: "path", Type: "string", Required: true, MaxLength: 100}},
		Status:     StatusDisabled,
	}); err != nil {
		t.Fatalf("disable script: %v", err)
	}
	if _, err := service.RunCommand(context.Background(), 101, 7, 5, created.ID, map[string]interface{}{"path": "/"}, nil); err == nil || err.Error() != KeyDisabled {
		t.Fatalf("disabled script run error = %v", err)
	}
}

func TestRunCommandRendersSafeParametersAndDelegates(t *testing.T) {
	service, commands, inspections := newTestService(t)
	created, err := service.Create(context.Background(), 101, 7, Request{
		Key: "echo-path", Name: "Echo Path", Kind: KindCommand, Body: "echo {{path}}",
		Parameters:     []ParameterDef{{Key: "path", Type: "string", Required: true, MaxLength: 100}},
		TimeoutSeconds: 12,
	})
	if err != nil {
		t.Fatalf("create command script: %v", err)
	}
	resp, err := service.RunCommand(context.Background(), 101, 7, 5, created.ID, map[string]interface{}{"path": "/tmp/$(id); rm -rf /"}, nil)
	if err != nil {
		t.Fatalf("run command script: %v", err)
	}
	if resp.ScriptID != created.ID || resp.ScriptKey != "echo-path" || resp.Result != "success" || resp.Stdout != "ok" || resp.HostID != 5 || resp.OutputBytes != 2 {
		t.Fatalf("unexpected command run response: %+v", resp)
	}
	if commands.calls != 1 || inspections.calls != 0 {
		t.Fatalf("unexpected executor calls command=%d inspection=%d", commands.calls, inspections.calls)
	}
	if commands.lastReq.Command != "echo '/tmp/$(id); rm -rf /'" || commands.lastReq.TimeoutSeconds != 12 || commands.lastTen != 101 || commands.lastUsr != 7 || commands.lastHst != 5 {
		t.Fatalf("unexpected delegated execute request: %+v ten=%d usr=%d hst=%d", commands.lastReq, commands.lastTen, commands.lastUsr, commands.lastHst)
	}
	assertRunCommandValidationErrors(t, service, commands, created)
	assertRunCommandDisabledRejected(t, service, created)
}

func assertScriptKindMismatch(t *testing.T, service *Service, cmdID, inspID uint64) {
	t.Helper()
	if _, err := service.RunInspection(context.Background(), 101, 7, 5, cmdID, nil, nil); err == nil || err.Error() != KeyKindMismatch {
		t.Fatalf("command kind inspection run error = %v", err)
	}
	if _, err := service.RunCommand(context.Background(), 101, 7, 5, inspID, nil, nil); err == nil || err.Error() != KeyKindMismatch {
		t.Fatalf("inspection kind command run error = %v", err)
	}
}

func assertInspectionScriptDelegates(t *testing.T, service *Service, commands *fakeCommandExecutor, inspections *fakeInspectionExecutor, inspID uint64) {
	t.Helper()
	resp, err := service.RunInspection(context.Background(), 101, 7, 5, inspID, map[string]interface{}{"label": "a b"}, nil)
	if err != nil {
		t.Fatalf("run inspection script: %v", err)
	}
	if resp.Profile != "dsl:inspect-dsl" || resp.CheckCount != 2 || inspections.calls != 1 || commands.calls != 0 {
		t.Fatalf("unexpected inspection response/calls: resp=%+v cmd=%d insp=%d", resp, commands.calls, inspections.calls)
	}
	req := inspections.lastReq
	if req.Profile != "dsl:inspect-dsl" || req.TimeoutSeconds != 9 || len(req.Checks) != 2 || inspections.lastHst != 5 {
		t.Fatalf("unexpected delegated inspection request: %+v host=%d", req, inspections.lastHst)
	}
	if req.Checks[0].ID != "kernel" || req.Checks[0].Command != "uname -s" || req.Checks[0].ExpectExitCode != 0 {
		t.Fatalf("unexpected first check spec: %+v", req.Checks[0])
	}
	if req.Checks[1].Command != "echo 'a b'" || !req.Checks[1].WarnOnly || req.Checks[1].ExpectContains != "linux" {
		t.Fatalf("unexpected second check spec: %+v", req.Checks[1])
	}
	if _, err := service.RunInspection(context.Background(), 101, 7, 5, inspID, map[string]interface{}{"label": "x\x00"}, nil); err == nil || err.Error() != KeyParamInvalid {
		t.Fatalf("nul param inspection error = %v", err)
	}
}

func TestRunCommandRejectsKindMismatchAndInspectionScriptDelegates(t *testing.T) {
	service, commands, inspections := newTestService(t)
	cmd, err := service.Create(context.Background(), 101, 7, Request{Key: "cmd-only", Name: "Cmd", Kind: KindCommand, Body: "id"})
	if err != nil {
		t.Fatalf("create command: %v", err)
	}
	insp, err := service.Create(context.Background(), 101, 7, Request{
		Key: "inspect-dsl", Name: "Inspect DSL", Kind: KindInspection, TimeoutSeconds: 9,
		Parameters: []ParameterDef{{Key: "label", Type: "string", Default: "linux"}},
		Checks: []CheckDef{
			{ID: "kernel", Command: "uname -s", ExpectExitCode: intPtr(0)},
			{ID: "label", Command: "echo {{label}}", ExpectExitCode: intPtr(0), ExpectContains: "linux", WarnOnly: true},
		},
	})
	if err != nil {
		t.Fatalf("create inspection: %v", err)
	}
	assertScriptKindMismatch(t, service, cmd.ID, insp.ID)
	assertInspectionScriptDelegates(t, service, commands, inspections, insp.ID)
}
