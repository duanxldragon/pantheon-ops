package inspection

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

type customEventSink struct {
	mu     sync.Mutex
	events []remoteaccess.Event
}

func (s *customEventSink) Record(_ context.Context, event remoteaccess.Event) {
	s.mu.Lock()
	s.events = append(s.events, event)
	s.mu.Unlock()
}

func (s *customEventSink) snapshot() []remoteaccess.Event {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]remoteaccess.Event(nil), s.events...)
}

func TestRunCustomEmitsInspectionExecuteAuditKind(t *testing.T) {
	db := testmysql.Open(t)
	resolver := &fakeInspectionHostResolver{target: &host.RemoteTarget{
		HostID: 5, TenantID: 33, Hostname: "host-a", Address: "127.0.0.1:22",
		HostKeyFingerprint: "SHA256:trusted", BusinessScopeID: 9, CredentialRefID: 0, OS: "linux",
	}}
	sink := &customEventSink{}
	provider := remoteaccess.NewCommandProvider(nil, sink, remoteaccess.DefaultLimits())
	service := NewService(db, resolver, provider, remoteaccess.DefaultLimits())
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate inspection service: %v", err)
	}
	_, err := service.RunCustom(context.Background(), 33, 7, 5, CustomInspectionRequest{
		Profile: "dsl:audit-kind", TimeoutSeconds: 5,
		Checks: []CustomCheckSpec{{ID: "kernel", Command: "uname -s", ExpectExitCode: 0}},
	}, nil)
	if !errors.Is(err, remoteaccess.ErrCredentialRequired) {
		t.Fatalf("expected credential required, got %v", err)
	}
	events := sink.snapshot()
	if len(events) == 0 {
		t.Fatal("expected a metadata-only remote event for the DSL check")
	}
	for _, event := range events {
		if event.Kind != "inspection.execute" || event.Operation != "inspection.execute" {
			t.Fatalf("expected inspection.execute event kind/operation, got %+v", event)
		}
	}
}

func TestRunCustomEvaluatesChecksAndPersistsFixedSummariesOnly(t *testing.T) {
	db := testmysql.Open(t)
	resolver := &fakeInspectionHostResolver{target: &host.RemoteTarget{
		HostID: 5, TenantID: 33, Hostname: "host-a", Address: "127.0.0.1:22",
		HostKeyFingerprint: "SHA256:trusted", BusinessScopeID: 9, CredentialRefID: 11, OS: "linux",
	}}
	provider := &customProvider{
		results: map[string]remoteaccess.CommandResult{
			"uname -s":       {ExitCode: 0, Stdout: "Linux"},
			"echo expected":  {ExitCode: 0, Stdout: "expected output-secret"},
			"exit-3":         {ExitCode: 3},
			"missing-output": {ExitCode: 0, Stdout: "other-secret"},
			"warn-output":    {ExitCode: 0, Stdout: "not-here sensitive output-text"},
		},
	}
	service := NewService(db, resolver, provider, remoteaccess.DefaultLimits())
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate inspection service: %v", err)
	}
	req := CustomInspectionRequest{
		Profile: "dsl:probe", TimeoutSeconds: 12,
		Checks: []CustomCheckSpec{
			{ID: "kernel", Command: "uname -s", ExpectExitCode: 0},
			{ID: "contains", Command: "echo expected", ExpectExitCode: 0, ExpectContains: "expected"},
			{ID: "nonzero", Command: "exit-3", ExpectExitCode: 2},
			{ID: "missing", Command: "missing-output", ExpectExitCode: 0, ExpectContains: "absent"},
			{ID: "warn", Command: "warn-output", ExpectExitCode: 0, ExpectContains: "absent", WarnOnly: true},
		},
	}
	resp, err := service.RunCustom(context.Background(), 33, 7, 5, req, nil)
	if err != nil {
		t.Fatalf("run custom inspection: %v", err)
	}
	if resp.ID == 0 || resp.Profile != "dsl:probe" || resp.Result != remoteaccess.ResultSuccess || resp.OverallStatus != CheckStatusFail {
		t.Fatalf("unexpected custom response: %+v", resp)
	}
	if resp.CheckCount != 5 || resp.PassCount != 2 || resp.WarnCount != 1 || resp.FailCount != 2 || len(resp.Checks) != 5 {
		t.Fatalf("unexpected custom counts: %+v", resp)
	}
	wantStatuses := []string{CheckStatusPass, CheckStatusPass, CheckStatusFail, CheckStatusFail, CheckStatusWarn}
	for i, want := range wantStatuses {
		if resp.Checks[i].Status != want {
			t.Fatalf("check %d status = %s, want %s (%+v)", i, resp.Checks[i].Status, want, resp.Checks[i])
		}
	}
	var row Run
	if err := service.db.First(&row, resp.ID).Error; err != nil {
		t.Fatalf("load custom run row: %v", err)
	}
	if row.Profile != "dsl:probe" || row.Actor != "7" || row.Result != remoteaccess.ResultSuccess || row.CheckCount != 5 || row.FailCount != 2 {
		t.Fatalf("unexpected custom run row: %+v", row)
	}
	stored := string(row.Checks) + " " + row.ErrorKey
	for _, raw := range []string{"output-secret", "other-secret", "sensitive output-text", "echo expected", "warn-output"} {
		if strings.Contains(stored, raw) {
			t.Fatalf("persisted inspection snapshot leaked raw output/command %q: %s", raw, stored)
		}
	}
	if provider.calls != 5 {
		t.Fatalf("provider calls = %d, want 5", provider.calls)
	}
	if provider.lastReq.Timeout <= 0 || provider.lastReq.AuditOperation != "inspection.execute" {
		t.Fatalf("unexpected provider request: %+v", provider.lastReq)
	}
}

type customProvider struct {
	results map[string]remoteaccess.CommandResult
	calls   int
	lastReq remoteaccess.CommandRequest
	err     error
}

func (p *customProvider) Run(_ context.Context, _ remoteaccess.Target, _ string, req remoteaccess.CommandRequest) (remoteaccess.CommandResult, error) {
	p.calls++
	p.lastReq = req
	if p.err != nil {
		return remoteaccess.CommandResult{}, p.err
	}
	return p.results[req.Command], nil
}

func TestRunCustomRejectsInvalidRequestsAndProviderFailures(t *testing.T) {
	db := testmysql.Open(t)
	resolver := &fakeInspectionHostResolver{target: &host.RemoteTarget{
		HostID: 5, TenantID: 33, Hostname: "host-a", Address: "127.0.0.1:22",
		HostKeyFingerprint: "SHA256:trusted", BusinessScopeID: 9, CredentialRefID: 11, OS: "linux",
	}}
	provider := &customProvider{results: map[string]remoteaccess.CommandResult{"true": {ExitCode: 0}}}
	service := NewService(db, resolver, provider, remoteaccess.DefaultLimits())
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	if _, err := service.RunCustom(context.Background(), 33, 7, 5, CustomInspectionRequest{}, nil); !errors.Is(err, ErrInvalidCustom) {
		t.Fatalf("empty request error = %v", err)
	}
	if provider.calls != 0 {
		t.Fatalf("invalid request must not call provider, calls=%d", provider.calls)
	}
	badRequests := []CustomInspectionRequest{
		{Profile: "dsl:x", TimeoutSeconds: 5, Checks: nil},
		{Profile: "dsl:x", TimeoutSeconds: 5, Checks: []CustomCheckSpec{{ID: "Bad ID", Command: "true"}}},
		{Profile: "dsl:x", TimeoutSeconds: 5, Checks: []CustomCheckSpec{{ID: "a", Command: ""}}},
		{Profile: "dsl:x", TimeoutSeconds: 5, Checks: []CustomCheckSpec{{ID: "a", Command: "true", ExpectExitCode: 256}}},
		{Profile: "dsl:x", TimeoutSeconds: 5, Checks: []CustomCheckSpec{{ID: "a", Command: "true", ExpectContains: strings.Repeat("x", 257)}}},
		{Profile: "dsl:x", TimeoutSeconds: 5, Checks: []CustomCheckSpec{{ID: "a", Command: "true"}, {ID: "a", Command: "true"}}},
		{Profile: "dsl:x", TimeoutSeconds: 61, Checks: []CustomCheckSpec{{ID: "a", Command: "true"}}},
	}
	for i, req := range badRequests {
		if _, err := service.RunCustom(context.Background(), 33, 7, 5, req, nil); !errors.Is(err, ErrInvalidCustom) {
			t.Fatalf("bad request %d error = %v, want invalid custom", i, err)
		}
	}
	valid := CustomInspectionRequest{Profile: "dsl:x", TimeoutSeconds: 5, Checks: []CustomCheckSpec{{ID: "a", Command: "true"}}}
	provider.err = remoteaccess.ErrTimeout
	if _, err := service.RunCustom(context.Background(), 33, 7, 5, valid, nil); !errors.Is(err, remoteaccess.ErrTimeout) {
		t.Fatalf("provider timeout error = %v", err)
	}
	var rows []Run
	if err := service.db.Order("id asc").Find(&rows).Error; err != nil || len(rows) != 1 || rows[0].Result != remoteaccess.ResultTimeout || rows[0].ErrorKey != remoteaccess.KeyTimeout {
		t.Fatalf("unexpected timeout run rows: %v %+v", err, rows)
	}
	provider.err = nil
	provider.results["true"] = remoteaccess.CommandResult{Truncated: true, Stdout: "partial"}
	if _, err := service.RunCustom(context.Background(), 33, 7, 5, valid, nil); !errors.Is(err, ErrOutputTruncated) {
		t.Fatalf("truncated error = %v", err)
	}
	resolver.target.OS = "windows"
	if _, err := service.RunCustom(context.Background(), 33, 7, 5, valid, nil); !errors.Is(err, ErrUnsupportedOS) {
		t.Fatalf("windows custom inspection error = %v", err)
	}
}
