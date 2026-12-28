package observability

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/security/ssrf"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"github.com/gin-gonic/gin"
)

func testPermissiveSSRFValidator() *ssrf.Validator {
	v := ssrf.DefaultValidator()
	v.BlockPrivateIPs = false
	v.DNSRebindProtection = false
	v.AllowedPorts = nil
	return v
}

func TestDatasourcePromRangeAndDiscovery(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/v1/query_range":
			_, _ = w.Write([]byte(`{"status":"success","data":{"resultType":"matrix","result":[{"metric":{"__name__":"up","instance":"node1:9100"},"values":[[1700000000,"1"],[1700000060,"1"]]}]}}`))
		case "/api/v1/labels":
			_, _ = w.Write([]byte(`{"status":"success","data":["__name__","instance","job"]}`))
		case "/api/v1/label/job/values":
			_, _ = w.Write([]byte(`{"status":"success","data":["node","prometheus"]}`))
		case "/api/v1/series":
			_, _ = w.Write([]byte(`{"status":"success","data":[{"__name__":"up","job":"node"}]}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()

	db := testmysql.Open(t)
	if err := db.AutoMigrate(&PrometheusDatasource{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ds := PrometheusDatasource{
		TenantID: 1,
		Revision: 1,
		Name:     "prom-local",
		Type:     sourceKindPrometheus,
		URL:      server.URL,
		Timeout:  10,
	}
	if err := db.Create(&ds).Error; err != nil {
		t.Fatalf("create ds: %v", err)
	}
	svc := NewDatasourceService(db)
	svc.ssrfValidator = testPermissiveSSRFValidator()
	scoped, err := svc.WithTenantContext(&tenant.Context{TenantID: 1, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader})
	if err != nil {
		t.Fatalf("bind tenant: %v", err)
	}
	scope := &common.DataScopeReq{IsAdmin: true, Mode: common.DataScopeModeAll}

	now := time.Now().UTC()
	res, err := scoped.QueryRangeContext(context.Background(), ds.ID, QueryRangeRequest{
		Query: "up",
		Start: now.Add(-30 * time.Minute).Format(time.RFC3339),
		End:   now.Format(time.RFC3339),
		Step:  "60s",
	}, scope)
	if err != nil {
		t.Fatalf("QueryRangeContext: %v", err)
	}
	series, ok := res["series"].([]TimeSeries)
	if !ok || len(series) != 1 || len(series[0].Points) != 2 || series[0].Metric["instance"] != "node1:9100" {
		t.Fatalf("unexpected series: %+v", res["series"])
	}

	labels, err := scoped.ListLabelsContext(context.Background(), ds.ID, "", "", nil, scope)
	if err != nil || len(labels) != 3 {
		t.Fatalf("ListLabelsContext: %v (%v)", labels, err)
	}
	vals, err := scoped.ListLabelValuesContext(context.Background(), ds.ID, "job", "", "", nil, scope)
	if err != nil || len(vals) != 2 {
		t.Fatalf("ListLabelValuesContext: %v (%v)", vals, err)
	}
	seriesMeta, err := scoped.ListSeriesContext(context.Background(), ds.ID, []string{"up"}, "", "", scope)
	if err != nil || len(seriesMeta) != 1 || seriesMeta[0]["job"] != "node" {
		t.Fatalf("ListSeriesContext: %v (%v)", seriesMeta, err)
	}
}

func TestDatasourceTempoServicesAndWaterfallSpans(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/search/tag/service.name/values":
			_, _ = w.Write([]byte(`{"tagValues":["checkout","orders","gateway"]}`))
		case "/api/traces/abc123":
			_, _ = w.Write([]byte(`{
				"batches": [{
					"resource": {"attributes": [{"key":"service.name","value":{"stringValue":"gateway"}}]},
					"scopeSpans": [{
						"spans": [{
							"traceId": "abc123",
							"spanId": "span-1",
							"name": "GET /orders",
							"startTimeUnixNano": "1700000000000000000",
							"endTimeUnixNano": "1700000000025000000",
							"status": {"code": "STATUS_CODE_OK"},
							"attributes": [{"key":"http.status_code","value":{"intValue":"200"}}]
						}]
					}]
				}]
			}`))
		case "/api/search":
			_, _ = w.Write([]byte(`{"traces":[{"traceID":"abc123","rootServiceName":"gateway","rootTraceName":"GET /orders","durationMs":25}]}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()

	db := testmysql.Open(t)
	if err := db.AutoMigrate(&PrometheusDatasource{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ds := PrometheusDatasource{
		TenantID: 2,
		Revision: 1,
		Name:     "tempo-local",
		Type:     sourceKindTempo,
		URL:      server.URL,
		Timeout:  10,
	}
	if err := db.Create(&ds).Error; err != nil {
		t.Fatalf("create tempo ds: %v", err)
	}
	svc := NewDatasourceService(db)
	svc.ssrfValidator = testPermissiveSSRFValidator()
	scoped, err := svc.WithTenantContext(&tenant.Context{TenantID: 2, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader})
	if err != nil {
		t.Fatalf("bind tenant: %v", err)
	}
	scope := &common.DataScopeReq{IsAdmin: true, Mode: common.DataScopeModeAll}

	services, err := scoped.ListTempoServicesContext(context.Background(), ds.ID, scope)
	if err != nil || len(services) != 3 || services[0] != "checkout" {
		t.Fatalf("ListTempoServicesContext: %v (%v)", services, err)
	}

	byID, err := scoped.SearchTempoByFilterContext(context.Background(), ds.ID, TraceSearchRequest{TraceID: "abc123"}, scope)
	if err != nil {
		t.Fatalf("SearchTempoByFilterContext traceId: %v", err)
	}
	spans, ok := byID["spans"].([]TraceSpan)
	if !ok || len(spans) != 1 || spans[0].ServiceName != "gateway" || spans[0].DurationMs != 25 {
		t.Fatalf("unexpected waterfall spans: %+v", byID["spans"])
	}

	bySvc, err := scoped.SearchTempoByFilterContext(context.Background(), ds.ID, TraceSearchRequest{Service: "gateway"}, scope)
	if err != nil {
		t.Fatalf("SearchTempoByFilterContext service: %v", err)
	}
	if traces, ok := bySvc["traces"].([]interface{}); !ok || len(traces) != 1 {
		t.Fatalf("unexpected service traces: %+v", bySvc)
	}
}

func TestAlertEventDispositionLifecycleAndTenantIsolation(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&AlertRule{}, &AlertEvent{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ev := AlertEvent{
		TenantID: 10,
		DeptID:   5,
		RuleID:   1,
		RuleName: "HighCPU",
		Severity: "critical",
		Status:   "firing",
		Value:    95.2,
		FiredAt:  time.Now().UTC(),
	}
	if err := db.Create(&ev).Error; err != nil {
		t.Fatalf("create event: %v", err)
	}

	baseSvc := NewAlertRuleService(db)
	t10, _ := baseSvc.WithTenantContext(&tenant.Context{TenantID: 10, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader})
	t20, _ := baseSvc.WithTenantContext(&tenant.Context{TenantID: 20, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader})
	deptScope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 5, DeptIDs: []uint64{5}}
	otherDept := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 9, DeptIDs: []uint64{9}}

	// Cross-tenant and cross-dept ack must fail.
	if _, err := t20.AckEvent(ev.ID, "bob", "cross-tenant", &common.DataScopeReq{IsAdmin: true}); err == nil {
		t.Fatal("cross-tenant ack should be rejected")
	}
	if _, err := t10.AckEvent(ev.ID, "bob", "cross-dept", otherDept); err == nil {
		t.Fatal("cross-dept ack should be rejected")
	}

	// Ack -> Silence -> Resolve within tenant & dept scope.
	acked, err := t10.AckEvent(ev.ID, "alice", "investigating", deptScope)
	if err != nil || acked.Status != "acknowledged" || acked.AckBy != "alice" || acked.AckAt == nil || acked.DispositionNote != "investigating" {
		t.Fatalf("ack failed: %+v, err=%v", acked, err)
	}
	silenced, err := t10.SilenceEvent(ev.ID, "alice", 120, "maintenance window", deptScope)
	if err != nil || silenced.Status != "silenced" || silenced.SilencedUntil == nil || silenced.DispositionNote != "maintenance window" {
		t.Fatalf("silence failed: %+v, err=%v", silenced, err)
	}
	resolved, err := t10.ResolveEvent(ev.ID, "alice", "fixed pod leak", deptScope)
	if err != nil || resolved.Status != "resolved" || resolved.ResolvedAt == nil || resolved.DispositionNote != "fixed pod leak" {
		t.Fatalf("resolve failed: %+v, err=%v", resolved, err)
	}
}

func TestMonitoringTargetHTTPSDAndProbe(t *testing.T) {
	exporter := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/metrics" {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("up 1\n"))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer exporter.Close()

	db := testmysql.Open(t)
	if err := db.AutoMigrate(&MonitoringTarget{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	enabledTarget := MonitoringTarget{
		TenantID:        11,
		BusinessScopeID: 3,
		DeptID:          1,
		TargetType:      TargetTypeHost,
		TargetName:      "node-01",
		Endpoint:        exporter.URL,
		MetricsPath:     "/metrics",
		Enabled:         true,
		Status:          "pending",
	}
	disabledTarget := MonitoringTarget{
		TenantID:        11,
		BusinessScopeID: 3,
		DeptID:          1,
		TargetType:      TargetTypeHost,
		TargetName:      "node-disabled",
		Endpoint:        "http://10.0.0.9:9100",
		MetricsPath:     "/metrics",
		Enabled:         false,
	}
	foreignTarget := MonitoringTarget{
		TenantID:        22,
		BusinessScopeID: 4,
		DeptID:          2,
		TargetType:      TargetTypeHost,
		TargetName:      "foreign-node",
		Endpoint:        "http://10.0.0.10:9100",
		MetricsPath:     "/metrics",
		Enabled:         true,
	}
	for _, row := range []*MonitoringTarget{&enabledTarget, &disabledTarget, &foreignTarget} {
		if err := db.Create(row).Error; err != nil {
			t.Fatalf("seed target: %v", err)
		}
	}
	// Ensure disabledTarget is explicitly saved with enabled=false despite GORM default:true.
	if err := db.Model(&MonitoringTarget{}).Where("id = ?", disabledTarget.ID).Update("enabled", false).Error; err != nil {
		t.Fatalf("disable target: %v", err)
	}

	mod := newObservabilityTestModule(db)

	// 1. Test HTTP SD endpoint format & tenant isolation.
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(func(c *gin.Context) {
		tenant.SetGin(c, &tenant.Context{TenantID: 11, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader})
		c.Next()
	})
	mod.registerTargetRoutes(router.Group("/api/v1/business/observability"))

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/business/observability/monitoring-targets/http-sd", nil)
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("http-sd HTTP %d: %s", rec.Code, rec.Body.String())
	}
	var groups []PrometheusSDGroup
	if err := json.Unmarshal(rec.Body.Bytes(), &groups); err != nil {
		t.Fatalf("decode http-sd: %v (%s)", err, rec.Body.String())
	}
	if len(groups) != 1 || groups[0].Labels["target_name"] != "node-01" || groups[0].Labels["tenant_id"] != "11" {
		t.Fatalf("unexpected http-sd groups: %+v", groups)
	}

	// 2. Test SSRF-blocked probe marks target down with ssrf_blocked error.
	blockedRes, err := mod.ProbeTargetRecord(context.Background(), &enabledTarget, ssrf.DefaultValidator())
	if err != nil {
		t.Fatalf("probe ssrf blocked: %v", err)
	}
	if blockedRes.HealthStatus != "down" || !strings.Contains(blockedRes.LastError, "ssrf_blocked") {
		t.Fatalf("expected ssrf_blocked down result, got %+v", blockedRes)
	}

	// 3. Test permissive probe against live test exporter marks target up.
	upRes, err := mod.ProbeTargetRecord(context.Background(), &enabledTarget, testPermissiveSSRFValidator())
	if err != nil {
		t.Fatalf("probe live exporter: %v", err)
	}
	if upRes.HealthStatus != "up" || upRes.Status != "active" || upRes.LastError != "" {
		t.Fatalf("expected up result, got %+v", upRes)
	}
}
