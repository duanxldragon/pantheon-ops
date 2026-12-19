package host

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func TestBatchUpdateLabelsAppliesPerHostResultsAndScope(t *testing.T) {
	db := setupTestDB(t)
	tenantOne := NewHostService(db).WithTenantContext(multiTenantContext(11))
	tenantTwo := NewHostService(db).WithTenantContext(multiTenantContext(22))
	first, err := tenantOne.Create(CreateHostRequest{
		Hostname: "batch-one", IP: "10.90.0.1", OS: "linux",
		Labels: []LabelEntry{{Key: "env", Val: "dev"}, {Key: "tier", Val: "web"}},
	}, "1")
	if err != nil {
		t.Fatalf("create host one: %v", err)
	}
	second, err := tenantOne.Create(CreateHostRequest{
		Hostname: "batch-two", IP: "10.90.0.2", OS: "linux",
		Labels: []LabelEntry{{Key: "env", Val: "dev"}},
	}, "1")
	if err != nil {
		t.Fatalf("create host two: %v", err)
	}

	result, err := tenantOne.BatchUpdateLabels(BatchLabelRequest{
		HostIDs:    []uint64{first.ID, second.ID, 99999999},
		AddLabels:  []LabelEntry{{Key: "env", Val: "prod"}, {Key: "owner", Val: "ops"}},
		RemoveKeys: []string{"tier"},
	}, "9", nil)
	if err != nil {
		t.Fatalf("batch labels: %v", err)
	}
	if result.SuccessCount != 2 || result.FailedCount != 1 || len(result.Items) != 3 {
		t.Fatalf("unexpected batch result: %+v", result)
	}
	if !result.Items[0].Success || !result.Items[1].Success || result.Items[2].Success ||
		result.Items[2].ErrorKey != "business.cmdb.host.notFound" {
		t.Fatalf("unexpected per-host items: %+v", result.Items)
	}
	row := fetchHostRow(t, db, first.ID)
	var labels []LabelEntry
	if err := json.Unmarshal(row.LabelValues, &labels); err != nil {
		t.Fatalf("decode labels: %v", err)
	}
	labelMap := map[string]string{}
	for _, label := range labels {
		labelMap[label.Key] = label.Val
	}
	if labelMap["env"] != "prod" || labelMap["owner"] != "ops" || labelMap["tier"] != "" {
		t.Fatalf("unexpected merged labels: %+v", labels)
	}
	if row.StateVersion != first.StateVersion+1 {
		t.Fatalf("state version not incremented: %d -> %d", first.StateVersion, row.StateVersion)
	}

	// Another tenant cannot update the host by ID and gets a per-item not-found.
	cross, err := tenantTwo.BatchUpdateLabels(BatchLabelRequest{
		HostIDs: []uint64{first.ID}, AddLabels: []LabelEntry{{Key: "env", Val: "hijack"}},
	}, "9", nil)
	if err != nil {
		t.Fatalf("cross-tenant batch: %v", err)
	}
	if cross.SuccessCount != 0 || cross.FailedCount != 1 || cross.Items[0].ErrorKey != "business.cmdb.host.notFound" {
		t.Fatalf("cross-tenant update must fail closed: %+v", cross)
	}
	if _, err := tenantOne.BatchUpdateLabels(BatchLabelRequest{HostIDs: []uint64{first.ID}, AddLabels: []LabelEntry{{Key: "", Val: "x"}}}, "9", nil); err == nil {
		t.Fatal("invalid add label must be rejected")
	}
}

func TestBatchUpdateLabelsEnforcesDataScopeAndStateVersionCAS(t *testing.T) {
	db := setupTestDB(t)
	service := NewHostService(db).WithTenantContext(multiTenantContext(11))
	scopeDept10 := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 10}
	inScope, err := service.Create(CreateHostRequest{Hostname: "batch-scope-10", IP: "10.90.0.11", OS: "linux", DeptID: 10}, "1")
	if err != nil {
		t.Fatalf("create in-scope host: %v", err)
	}
	outOfScope, err := service.Create(CreateHostRequest{Hostname: "batch-scope-20", IP: "10.90.0.12", OS: "linux", DeptID: 20}, "1")
	if err != nil {
		t.Fatalf("create out-of-scope host: %v", err)
	}

	scopedResult, err := service.BatchUpdateLabels(BatchLabelRequest{
		HostIDs:   []uint64{inScope.ID, outOfScope.ID},
		AddLabels: []LabelEntry{{Key: "env", Val: "scope"}},
	}, "9", scopeDept10)
	if err != nil {
		t.Fatalf("scoped batch labels: %v", err)
	}
	if scopedResult.SuccessCount != 1 || scopedResult.FailedCount != 1 ||
		!scopedResult.Items[0].Success || scopedResult.Items[1].ErrorKey != "business.cmdb.host.notFound" {
		t.Fatalf("unexpected scoped batch result: %+v", scopedResult)
	}

	stale := fetchHostRow(t, db, inScope.ID)
	if err := db.Model(&Host{}).Where("id = ?", stale.ID).
		UpdateColumn("state_version", gorm.Expr("state_version + 1")).Error; err != nil {
		t.Fatalf("bump state version: %v", err)
	}
	updated, err := service.applyBatchLabels(&stale, []LabelEntry{{Key: "env", Val: "stale"}}, nil, "9", scopeDept10)
	if err != nil {
		t.Fatalf("apply stale batch labels: %v", err)
	}
	if updated {
		t.Fatal("stale state version must not overwrite labels")
	}
	row := fetchHostRow(t, db, inScope.ID)
	if !strings.Contains(string(row.LabelValues), `"scope"`) || strings.Contains(string(row.LabelValues), `"stale"`) {
		t.Fatalf("stale update changed labels: %s", string(row.LabelValues))
	}
}

func TestCollectionRunsRecordFailureAndStayTenantScoped(t *testing.T) {
	db := setupTestDB(t)
	tenantOne := NewHostService(db).WithTenantContext(multiTenantContext(11))
	tenantTwo := NewHostService(db).WithTenantContext(multiTenantContext(22))
	created, err := tenantOne.Create(CreateHostRequest{Hostname: "collect-run-host", IP: "10.90.0.10", OS: "linux"}, "1")
	if err != nil {
		t.Fatalf("create host: %v", err)
	}
	if runs, err := tenantOne.ListCollectionRuns(created.ID, 5, nil); err != nil || len(runs) != 0 {
		t.Fatalf("expected no runs before collection, got %+v err=%v", runs, err)
	}
	if _, err := tenantOne.Collect(created.ID, CollectRequest{}, nil, "7"); err == nil || err.Error() != "business.cmdb.collect.sshHostKeyRequired" {
		t.Fatalf("expected ssh_host_key_required, got %v", err)
	}
	runs, err := tenantOne.ListCollectionRuns(created.ID, 5, nil)
	if err != nil {
		t.Fatalf("list collection runs: %v", err)
	}
	if len(runs) != 1 || runs[0].Status != HostCollectionStatusFailed || runs[0].ErrorKey != "business.cmdb.collect.sshHostKeyRequired" || runs[0].Actor != "7" {
		t.Fatalf("unexpected collection run: %+v", runs)
	}
	if _, err := tenantTwo.ListCollectionRuns(created.ID, 5, nil); err == nil || err.Error() != "business.cmdb.host.notFound" {
		t.Fatalf("cross-tenant collection runs must be hidden, got %v", err)
	}
	host := fetchHostRow(t, db, created.ID)
	tenantOne.recordCollectionRun(&host, HostCollectionStatusSuccess, "", 25, "7", true)
	runs, err = tenantOne.ListCollectionRuns(created.ID, 5, nil)
	if err != nil || len(runs) != 2 || runs[0].Status != HostCollectionStatusSuccess || !runs[0].TrustedNewHostKey {
		t.Fatalf("expected latest success run, got %+v err=%v", runs, err)
	}
}

func TestCollectHandlerRejectsTrustFlagOutsideTrustKeyRoute(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	NewHostHandler(nil).RegisterRoutes(router.Group("/api/v1/business/cmdb"))
	req := httptest.NewRequest(http.MethodPost, "/api/v1/business/cmdb/hosts/7/collect", strings.NewReader(`{"trustNewHostKey":true}`))
	req.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, req)
	if recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), "business.cmdb.collect.trustHostKeyPermissionRequired") {
		t.Fatalf("unexpected response: %d %s", recorder.Code, recorder.Body.String())
	}
}

func TestFailHostErrorPreservesCanonicalKey(t *testing.T) {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	failHostError(c, errors.New("business.cmdb.host.notFound"), "request.failed")
	if !strings.Contains(recorder.Body.String(), "business.cmdb.host.notFound") {
		t.Fatalf("canonical error key was replaced by fallback: %s", recorder.Body.String())
	}
}
