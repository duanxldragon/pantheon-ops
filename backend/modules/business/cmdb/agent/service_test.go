package agent

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	cmdbgroup "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/group"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"gorm.io/gorm"
)

func setupAgentTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&Agent{}, &host.Host{}, &host.CollectionRun{}, &cmdbgroup.Group{}); err != nil {
		t.Fatalf("migrate agent test tables: %v", err)
	}
	return db
}

func testTenantContext(tenantID uint64) *tenant.Context {
	return &tenant.Context{TenantID: tenantID, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedBySubject}
}

func createTestHost(t *testing.T, db *gorm.DB, tenantID uint64, hostname, ip string) *host.HostResponse {
	t.Helper()
	service := host.NewHostService(db).WithTenantContext(testTenantContext(tenantID))
	created, err := service.Create(host.CreateHostRequest{
		Hostname: hostname,
		IP:       ip,
		OS:       "linux",
		SSHPort:  22,
		Owner:    "owner-keep",
		Remark:   "remark-keep",
		Labels:   []host.LabelEntry{{Key: "env", Val: "prod"}},
	}, "1")
	if err != nil {
		t.Fatalf("create host %s: %v", hostname, err)
	}
	return created
}

func createAndVerifyAgentRecord(t *testing.T, db *gorm.DB, service *Service, ctx context.Context, hostOne *host.HostResponse) *Response {
	t.Helper()
	created, err := service.Create(ctx, 101, 7, Request{Name: " agent-one ", HostID: hostOne.ID}, nil)
	if err != nil {
		t.Fatalf("create agent: %v", err)
	}
	if created.ID == 0 || created.Name != "agent-one" || created.HostName != "agent-host-one" ||
		created.Status != StatusActive || created.ReportCount != 0 {
		t.Fatalf("unexpected created agent: %+v", created)
	}
	if !strings.HasPrefix(created.Token, agentTokenPrefix) || len(created.Token) < 50 {
		t.Fatalf("unexpected one-time token format")
	}
	if !strings.Contains(created.TokenHint, "...") || strings.Contains(created.TokenHint, created.Token) {
		t.Fatalf("unexpected token hint: %q", created.TokenHint)
	}
	var stored Agent
	if err := db.First(&stored, created.ID).Error; err != nil {
		t.Fatalf("load stored agent: %v", err)
	}
	if stored.TokenHash != hashAgentToken(created.Token) || strings.Contains(stored.TokenHash, created.Token) {
		t.Fatalf("stored token hash mismatch")
	}
	return created
}

func assertAgentReadIsolation(t *testing.T, service *Service, ctx context.Context, created *Response) {
	t.Helper()
	listed, err := service.List(ctx, 101, ListQuery{Keyword: "agent-host-one"})
	if err != nil || len(listed) != 1 || listed[0].ID != created.ID {
		t.Fatalf("list filtered by host: %v %+v", err, listed)
	}
	if listed[0].Token != "" {
		t.Fatalf("list must not echo token")
	}
	detail, err := service.Get(ctx, 101, created.ID)
	if err != nil || detail.ID != created.ID || detail.Token != "" {
		t.Fatalf("get detail: %v %+v", err, detail)
	}
	if _, err := service.Get(ctx, 202, created.ID); err == nil || err.Error() != keyNotFound {
		t.Fatalf("cross-tenant get error = %v", err)
	}
}

func assertAgentCreateValidation(t *testing.T, service *Service, ctx context.Context, hostOne, hostTwo, otherTenantHost *host.HostResponse) {
	t.Helper()
	for name, tc := range map[string]struct {
		req   Request
		scope *common.DataScopeReq
		want  string
	}{
		"empty-name":        {Request{Name: " ", HostID: hostTwo.ID}, nil, keyNameRequired},
		"control-name":      {Request{Name: "bad\nname", HostID: hostTwo.ID}, nil, keyNameInvalid},
		"too-long-name":     {Request{Name: strings.Repeat("a", 101), HostID: hostTwo.ID}, nil, keyNameTooLong},
		"missing-host":      {Request{Name: "agent-x", HostID: 99999999}, nil, keyHostNotFound},
		"cross-tenant":      {Request{Name: "agent-x", HostID: otherTenantHost.ID}, nil, keyHostNotFound},
		"duplicate-name":    {Request{Name: "agent-one", HostID: hostTwo.ID}, nil, keyNameExists},
		"duplicate-host":    {Request{Name: "agent-two", HostID: hostOne.ID}, nil, keyHostBound},
		"no-host":           {Request{Name: "agent-nohost", HostID: 0}, nil, keyHostRequired},
		"dept-out-of-scope": {Request{Name: "agent-scope", HostID: hostTwo.ID}, &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 12345}, keyHostNotFound},
	} {
		if _, err := service.Create(ctx, 101, 7, tc.req, tc.scope); err == nil || err.Error() != tc.want {
			t.Fatalf("%s error = %v, want %s", name, err, tc.want)
		}
	}
}

func assertAgentRetiredHostRejected(t *testing.T, db *gorm.DB, service *Service, ctx context.Context) {
	t.Helper()
	retired := createTestHost(t, db, 101, "agent-host-retired", "10.70.0.14")
	retiredService := host.NewHostService(db).WithTenantContext(testTenantContext(101))
	if _, err := retiredService.TransitionState(retired.ID, host.HostStateTransitionRequest{
		Action: host.HostTransitionRetire, ExpectedStateVersion: retired.StateVersion,
	}, "1", nil); err != nil {
		t.Fatalf("retire host: %v", err)
	}
	if _, err := service.Create(ctx, 101, 7, Request{Name: "agent-retired", HostID: retired.ID}, nil); err == nil || err.Error() != keyHostRetired {
		t.Fatalf("retired host bind error = %v", err)
	}
}

func assertAgentUpdateKeepsToken(t *testing.T, db *gorm.DB, service *Service, ctx context.Context, created *Response, hostTwo *host.HostResponse) {
	t.Helper()
	updated, err := service.Update(ctx, 101, 7, created.ID, Request{Name: "agent-renamed", HostID: hostTwo.ID}, nil)
	if err != nil || updated.Name != "agent-renamed" || updated.HostID != hostTwo.ID || updated.Token != "" {
		t.Fatalf("update agent: %v %+v", err, updated)
	}
	var stillSame Agent
	db.First(&stillSame, created.ID)
	if stillSame.TokenHash != hashAgentToken(created.Token) {
		t.Fatalf("update must not rotate token")
	}
}

func assertAgentStateAndDeleteIsolation(t *testing.T, service *Service, ctx context.Context, created *Response) {
	t.Helper()
	if _, err := service.SetState(ctx, 101, 7, created.ID, "paused"); err == nil || err.Error() != keyStatusInvalid {
		t.Fatalf("invalid state error = %v", err)
	}
	if _, err := service.SetState(ctx, 202, 7, created.ID, StatusDisabled); err == nil || err.Error() != keyNotFound {
		t.Fatalf("cross-tenant state error = %v", err)
	}
	if _, err := service.SetState(ctx, 101, 7, created.ID, StatusDisabled); err != nil {
		t.Fatalf("disable agent: %v", err)
	}
	if _, err := service.SetState(ctx, 101, 7, created.ID, StatusActive); err != nil {
		t.Fatalf("enable agent: %v", err)
	}
	if err := service.Delete(ctx, 202, created.ID); err == nil || err.Error() != keyNotFound {
		t.Fatalf("cross-tenant delete error = %v", err)
	}
	if err := service.Delete(ctx, 101, created.ID); err != nil {
		t.Fatalf("delete agent: %v", err)
	}
	if _, err := service.Get(ctx, 101, created.ID); err == nil || err.Error() != keyNotFound {
		t.Fatalf("deleted get error = %v", err)
	}
}

func TestAgentLifecycleTokenHandlingAndIsolation(t *testing.T) {
	db := setupAgentTestDB(t)
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ctx := context.Background()
	hostOne := createTestHost(t, db, 101, "agent-host-one", "10.70.0.11")
	hostTwo := createTestHost(t, db, 101, "agent-host-two", "10.70.0.12")
	otherTenantHost := createTestHost(t, db, 202, "agent-host-other", "10.70.0.13")

	created := createAndVerifyAgentRecord(t, db, service, ctx, hostOne)
	assertAgentReadIsolation(t, service, ctx, created)
	assertAgentCreateValidation(t, service, ctx, hostOne, hostTwo, otherTenantHost)
	assertAgentRetiredHostRejected(t, db, service, ctx)
	assertAgentUpdateKeepsToken(t, db, service, ctx, created, hostTwo)
	assertAgentStateAndDeleteIsolation(t, service, ctx, created)
}

func verifyAgentInitialReport(t *testing.T, service *Service, db *gorm.DB, ctx context.Context, hostRow *host.HostResponse, created *Response, valid ReportPayload) *host.HostResponse {
	t.Helper()
	token := created.Token
	var capturedTenant uint64
	ack, err := service.Report(ctx, token, valid, func(tenantID uint64) { capturedTenant = tenantID })
	if err != nil {
		t.Fatalf("report: %v", err)
	}
	if capturedTenant != 101 || ack.AgentID != created.ID || ack.ReportCount != 1 ||
		ack.ConnectivityState != host.HostConnectivityReachable || ack.HostStatus != "pending" {
		t.Fatalf("unexpected report ack: %+v tenant=%d", ack, capturedTenant)
	}
	hostAfter, err := host.NewHostService(db).WithTenantContext(testTenantContext(101)).GetByID(hostRow.ID, nil)
	if err != nil {
		t.Fatalf("get host after report: %v", err)
	}
	if hostAfter.OS != "linux" || hostAfter.OSVersion != "Ubuntu 24.04 Agent" || hostAfter.CPUCores != 6 ||
		hostAfter.MemoryGB != 12 || hostAfter.DiskGB != 120 || hostAfter.Owner != "owner-keep" ||
		hostAfter.Remark != "remark-keep" || hostAfter.SSHHostFingerprint != hostRow.SSHHostFingerprint ||
		len(hostAfter.InstalledComponents) != 1 || hostAfter.InstalledComponents[0].Name != "nginx" ||
		hostAfter.UpdatedBy != "agent:"+strconvUint(created.ID) {
		t.Fatalf("unexpected host after report: %+v", hostAfter)
	}
	detail, err := service.Get(ctx, 101, created.ID)
	if err != nil || detail.ReportCount != 1 || detail.LastAgentVersion != "accept-agent-1.0" || detail.LastReportAt == nil {
		t.Fatalf("agent report metadata: %v %+v", err, detail)
	}
	return hostAfter
}

func assertAgentReportRejectsBadTokensAndPayloads(t *testing.T, service *Service, db *gorm.DB, ctx context.Context, token string, valid ReportPayload, hostRow *host.HostResponse, hostAfter *host.HostResponse) {
	t.Helper()
	for name, badToken := range map[string]string{"missing": " ", "unknown": "pantheon_ca_not-a-token"} {
		if _, err := service.Report(ctx, badToken, valid, nil); err == nil || err.Error() != keyUnauthorized {
			t.Fatalf("%s token error = %v", name, err)
		}
	}
	hostBefore := *hostAfter
	tooMany := make([]ComponentReport, 101)
	for i := range tooMany {
		tooMany[i] = ComponentReport{Name: "c" + strconvUint(uint64(i)), Version: "1"}
	}
	for name, bad := range map[string]ReportPayload{
		"empty-os":             {AgentVersion: "a", OS: " ", CPUCores: 1},
		"negative-cpu":         {OS: "linux", CPUCores: -1},
		"negative-memory":      {OS: "linux", MemoryGB: -1},
		"too-many-components":  {OS: "linux", InstalledComponents: tooMany},
		"duplicate-components": {OS: "linux", InstalledComponents: []ComponentReport{{Name: "Dup", Version: "1"}, {Name: "dup", Version: "2"}}},
		"long-agent-version":   {OS: "linux", AgentVersion: strings.Repeat("v", 65)},
		"control-hostname":     {OS: "linux", Hostname: "bad\nname"},
	} {
		if _, err := service.Report(ctx, token, bad, nil); err == nil || err.Error() != keyReportInvalid {
			t.Fatalf("%s error = %v", name, err)
		}
	}
	hostUnchanged, _ := host.NewHostService(db).WithTenantContext(testTenantContext(101)).GetByID(hostRow.ID, nil)
	if hostUnchanged.StateVersion != hostBefore.StateVersion || hostUnchanged.OSVersion != hostBefore.OSVersion {
		t.Fatalf("invalid report mutated host: before=%+v after=%+v", hostBefore, hostUnchanged)
	}
}

func assertAgentToggleBlocksReport(t *testing.T, service *Service, ctx context.Context, created *Response, token string, valid ReportPayload) {
	t.Helper()
	if _, err := service.SetState(ctx, 101, 7, created.ID, StatusDisabled); err != nil {
		t.Fatalf("disable: %v", err)
	}
	if _, err := service.Report(ctx, token, valid, nil); err == nil || err.Error() != keyDisabled {
		t.Fatalf("disabled report error = %v", err)
	}
	if _, err := service.SetState(ctx, 101, 7, created.ID, StatusActive); err != nil {
		t.Fatalf("enable: %v", err)
	}
}

func assertAgentRotationAndConcurrentReports(t *testing.T, service *Service, ctx context.Context, created *Response, oldToken string, valid ReportPayload) string {
	t.Helper()
	rotated, err := service.Rotate(ctx, 101, 7, created.ID)
	if err != nil {
		t.Fatalf("rotate: %v", err)
	}
	if rotated.Token == "" || rotated.Token == oldToken || rotated.TokenHint == created.TokenHint {
		t.Fatalf("unexpected rotated token response: %+v", rotated)
	}
	if _, err := service.Report(ctx, oldToken, valid, nil); err == nil || err.Error() != keyUnauthorized {
		t.Fatalf("old token after rotate error = %v", err)
	}
	ackAfterRotate, err := service.Report(ctx, rotated.Token, valid, nil)
	if err != nil || ackAfterRotate.ReportCount != 2 {
		t.Fatalf("new token report: %v %+v", err, ackAfterRotate)
	}
	const concurrent = 6
	var wg sync.WaitGroup
	errs := make(chan error, concurrent)
	for i := 0; i < concurrent; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := service.Report(ctx, rotated.Token, valid, nil); err != nil {
				errs <- err
			}
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatalf("concurrent report error = %v", err)
	}
	finalDetail, err := service.Get(ctx, 101, created.ID)
	if err != nil || finalDetail.ReportCount != 2+concurrent {
		t.Fatalf("report count after concurrency = %v %+v", err, finalDetail)
	}
	return rotated.Token
}

func assertAgentDeleteInvalidatesToken(t *testing.T, service *Service, ctx context.Context, created *Response, token string, valid ReportPayload) {
	t.Helper()
	if err := service.Delete(ctx, 101, created.ID); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if _, err := service.Report(ctx, token, valid, nil); err == nil || err.Error() != keyUnauthorized {
		t.Fatalf("deleted token error = %v", err)
	}
}

func TestAgentReportTokenAuthRotationDisableAndBounds(t *testing.T) {
	db := setupAgentTestDB(t)
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ctx := context.Background()
	hostRow := createTestHost(t, db, 101, "agent-report-host", "10.70.0.21")
	created, err := service.Create(ctx, 101, 7, Request{Name: "report-agent", HostID: hostRow.ID}, nil)
	if err != nil {
		t.Fatalf("create agent: %v", err)
	}
	token := created.Token
	valid := ReportPayload{
		AgentVersion: "accept-agent-1.0",
		OS:           "Linux",
		OSVersion:    "Ubuntu 24.04 Agent",
		CPUCores:     6,
		MemoryGB:     12,
		DiskGB:       120,
		InstalledComponents: []ComponentReport{
			{Name: "nginx", Version: "1.25.3"},
		},
	}

	hostAfter := verifyAgentInitialReport(t, service, db, ctx, hostRow, created, valid)
	assertAgentReportRejectsBadTokensAndPayloads(t, service, db, ctx, token, valid, hostRow, hostAfter)
	assertAgentToggleBlocksReport(t, service, ctx, created, token, valid)
	rotatedToken := assertAgentRotationAndConcurrentReports(t, service, ctx, created, token, valid)
	assertAgentDeleteInvalidatesToken(t, service, ctx, created, rotatedToken, valid)
}

func TestAgentReportRejectsRetiredHostWithoutMutating(t *testing.T) {
	db := setupAgentTestDB(t)
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ctx := context.Background()
	hostRow := createTestHost(t, db, 101, "agent-retire-host", "10.70.0.31")
	created, err := service.Create(ctx, 101, 7, Request{Name: "retire-agent", HostID: hostRow.ID}, nil)
	if err != nil {
		t.Fatalf("create agent: %v", err)
	}
	hostService := host.NewHostService(db).WithTenantContext(testTenantContext(101))
	if _, err := hostService.TransitionState(hostRow.ID, host.HostStateTransitionRequest{
		Action: host.HostTransitionRetire, ExpectedStateVersion: hostRow.StateVersion,
	}, "1", nil); err != nil {
		t.Fatalf("retire: %v", err)
	}
	before, _ := hostService.GetByID(hostRow.ID, nil)
	if _, err := service.Report(ctx, created.Token, ReportPayload{
		AgentVersion: "1", OS: "linux", OSVersion: "changed", CPUCores: 99, MemoryGB: 99, DiskGB: 99,
	}, nil); err == nil || err.Error() != keyHostRetired {
		t.Fatalf("retired report error = %v", err)
	}
	after, _ := hostService.GetByID(hostRow.ID, nil)
	if after.StateVersion != before.StateVersion || after.OSVersion == "changed" {
		t.Fatalf("retired report mutated host: before=%+v after=%+v", before, after)
	}
}

func TestAgentReportTxRollsBackHostUpdateOnFailure(t *testing.T) {
	db := setupAgentTestDB(t)
	service := NewService(db)
	if err := service.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ctx := context.Background()
	hostRow := createTestHost(t, db, 101, "agent-tx-host", "10.70.0.41")
	created, err := service.Create(ctx, 101, 7, Request{Name: "tx-agent", HostID: hostRow.ID}, nil)
	if err != nil {
		t.Fatalf("create agent: %v", err)
	}
	hostService := host.NewHostService(db).WithTenantContext(testTenantContext(101))
	before, _ := hostService.GetByID(hostRow.ID, nil)
	sentinel := errors.New("rollback-sentinel")
	err = db.Transaction(func(tx *gorm.DB) error {
		if _, err := host.ApplyAgentReportTx(tx, 101, hostRow.ID, host.AgentReportUpdate{
			OS: "linux", OSVersion: "rolled-back", CPUCores: 64, Actor: "agent:" + strconvUint(created.ID),
			ObservedAt: time.Now().UTC(),
		}); err != nil {
			return err
		}
		return sentinel
	})
	if !errors.Is(err, sentinel) {
		t.Fatalf("transaction error = %v", err)
	}
	after, _ := hostService.GetByID(hostRow.ID, nil)
	if after.StateVersion != before.StateVersion || after.OSVersion == "rolled-back" {
		t.Fatalf("rolled-back report persisted: %+v", after)
	}
}

func strconvUint(v uint64) string {
	return strconv.FormatUint(v, 10)
}
