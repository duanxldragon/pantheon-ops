package observability

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/bizscope"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
	"github.com/gin-gonic/gin"
)

// responseCode reads the business code from the envelope; failures answer HTTP
// 200 with a non-zero code, so tests must not assert on the HTTP status alone.
func responseCode(t *testing.T, recorder *httptest.ResponseRecorder) int {
	t.Helper()
	var envelope struct {
		Code int `json:"code"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &envelope); err != nil {
		t.Fatalf("decode response %q: %v", recorder.Body.String(), err)
	}
	return envelope.Code
}

func newTargetRequest(t *testing.T, payload CreateTargetRequest) (*gin.Context, *httptest.ResponseRecorder) {
	t.Helper()
	raw, err := json.Marshal(payload)
	if err != nil {
		t.Fatal(err)
	}
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest("POST", "/targets", bytes.NewReader(raw))
	ctx.Request.Header.Set("Content-Type", "application/json")
	tenant.SetGin(ctx, obsTenant(0))
	ctx.Set(common.DataScopeContextKey, obsAdminScope())
	return ctx, recorder
}

func TestCreateTargetDerivesEndpointFromCMDBHost(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&MonitoringTarget{}, &bizscope.BizScope{}, &host.Host{}); err != nil {
		t.Fatal(err)
	}
	scope := bizscope.BizScope{Name: "payments", Code: "payments", Status: "active", DeptID: 7}
	if err := db.Create(&scope).Error; err != nil {
		t.Fatal(err)
	}
	record := host.Host{
		TenantID: 0, Hostname: "pay-db-01", IP: "10.20.30.40", OS: "linux",
		Status: "active", BusinessScopeID: scope.ID, DeptID: 7,
	}
	if err := db.Create(&record).Error; err != nil {
		t.Fatal(err)
	}

	module := newObservabilityTestModule(db)
	ctx, recorder := newTargetRequest(t, CreateTargetRequest{HostID: record.ID})
	module.CreateTarget(ctx)
	if code := responseCode(t, recorder); code != 200 {
		t.Fatalf("create target code=%d body=%s", code, recorder.Body.String())
	}
	var created MonitoringTarget
	if err := db.First(&created).Error; err != nil {
		t.Fatal(err)
	}
	// Name, scope and scrape endpoint come from the CMDB host, not the client.
	if created.HostID != record.ID || created.TargetName != "pay-db-01" {
		t.Fatalf("unexpected host binding: %+v", created)
	}
	if created.Endpoint != "http://10.20.30.40:9100" || created.MetricsPath != "/metrics" {
		t.Fatalf("unexpected endpoint derivation: %+v", created)
	}
	if created.BusinessScopeID != scope.ID || created.DeptID != 7 {
		t.Fatalf("host scope was not inherited: %+v", created)
	}
	if created.TargetType != TargetTypeHost {
		t.Fatalf("linked target must stay a host target, got %q", created.TargetType)
	}
}

func TestCreateTargetRejectsScopeMismatchAndForeignHost(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&MonitoringTarget{}, &bizscope.BizScope{}, &host.Host{}); err != nil {
		t.Fatal(err)
	}
	scopeA := bizscope.BizScope{Name: "a", Code: "scope-a", Status: "active"}
	scopeB := bizscope.BizScope{Name: "b", Code: "scope-b", Status: "active"}
	if err := db.Create(&scopeA).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&scopeB).Error; err != nil {
		t.Fatal(err)
	}
	record := host.Host{
		TenantID: 0, Hostname: "web-01", IP: "10.0.0.9", OS: "linux",
		Status: "active", BusinessScopeID: scopeA.ID, DeptID: 3,
	}
	if err := db.Create(&record).Error; err != nil {
		t.Fatal(err)
	}
	foreign := host.Host{
		TenantID: 99, Hostname: "foreign", IP: "10.0.0.10", OS: "linux",
		Status: "active", BusinessScopeID: scopeA.ID, DeptID: 3,
	}
	if err := db.Create(&foreign).Error; err != nil {
		t.Fatal(err)
	}

	module := newObservabilityTestModule(db)
	ctx, recorder := newTargetRequest(t, CreateTargetRequest{HostID: record.ID, BusinessScopeID: scopeB.ID})
	module.CreateTarget(ctx)
	if code := responseCode(t, recorder); code != 400 {
		t.Fatalf("scope mismatch must answer 400, got %d body=%s", code, recorder.Body.String())
	}

	ctx, recorder = newTargetRequest(t, CreateTargetRequest{HostID: foreign.ID})
	module.CreateTarget(ctx)
	if code := responseCode(t, recorder); code != 403 {
		t.Fatalf("foreign host must answer 403, got %d body=%s", code, recorder.Body.String())
	}

	var count int64
	if err := db.Model(&MonitoringTarget{}).Count(&count).Error; err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatalf("rejected requests must not persist targets, got %d", count)
	}
}

func TestListTargetsFiltersByHostID(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&MonitoringTarget{}, &bizscope.BizScope{}, &host.Host{}); err != nil {
		t.Fatal(err)
	}
	scope := bizscope.BizScope{Name: "payments", Code: "payments-filter", Status: "active", DeptID: 7}
	if err := db.Create(&scope).Error; err != nil {
		t.Fatal(err)
	}
	hostA := host.Host{
		TenantID: 0, Hostname: "pay-a", IP: "10.20.30.41", OS: "linux",
		Status: "active", BusinessScopeID: scope.ID, DeptID: 7,
	}
	hostB := host.Host{
		TenantID: 0, Hostname: "pay-b", IP: "10.20.30.42", OS: "linux",
		Status: "active", BusinessScopeID: scope.ID, DeptID: 7,
	}
	if err := db.Create(&hostA).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&hostB).Error; err != nil {
		t.Fatal(err)
	}

	module := newObservabilityTestModule(db)
	for _, hostID := range []uint64{hostA.ID, hostB.ID} {
		ctx, recorder := newTargetRequest(t, CreateTargetRequest{HostID: hostID})
		module.CreateTarget(ctx)
		if code := responseCode(t, recorder); code != 200 {
			t.Fatalf("create target host=%d code=%d body=%s", hostID, code, recorder.Body.String())
		}
	}

	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest("GET", fmt.Sprintf("/targets?hostId=%d", hostB.ID), nil)
	tenant.SetGin(ctx, obsTenant(0))
	ctx.Set(common.DataScopeContextKey, obsAdminScope())
	module.ListTargets(ctx)
	if code := responseCode(t, recorder); code != 200 {
		t.Fatalf("list targets code=%d body=%s", code, recorder.Body.String())
	}
	var resp struct {
		Data struct {
			Items []MonitoringTarget `json:"items"`
			Total int64              `json:"total"`
		} `json:"data"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode list response: %v", err)
	}
	if resp.Data.Total != 1 || len(resp.Data.Items) != 1 || resp.Data.Items[0].HostID != hostB.ID {
		t.Fatalf("expected only hostB target (%d), got total=%d items=%+v", hostB.ID, resp.Data.Total, resp.Data.Items)
	}
}
