package observability

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/security/ssrf"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
	"gorm.io/gorm"
)

func newAlertEvaluatorStubProvider(alertValue *atomic.Value, hookCalls *atomic.Int64) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/hook" {
			hookCalls.Add(1)
			_, _ = w.Write([]byte(`{"ok":true}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status": "success",
			"data": map[string]interface{}{
				"resultType": "vector",
				"result": []interface{}{map[string]interface{}{
					"metric": map[string]interface{}{},
					"value":  []interface{}{float64(time.Now().Unix()), alertValue.Load()},
				}},
			},
		})
	}))
}

func assertAlertChainFiring(t *testing.T, db *gorm.DB, evaluator *AlertEvaluator, ev *ruleEvaluator, hookCalls *atomic.Int64, channelID uint64) {
	t.Helper()
	evaluator.evaluateRule(ev)

	var events []AlertEvent
	if err := db.Order("id").Find(&events).Error; err != nil {
		t.Fatal(err)
	}
	if len(events) != 1 || events[0].Status != "firing" || events[0].TenantID != 11 || events[0].RuleID != ev.rule.ID {
		var after AlertRule
		_ = db.First(&after, ev.rule.ID).Error
		t.Fatalf("firing event rows = %+v, rule status = %q lastValue = %v", events, after.Status, ev.state.lastValue)
	}
	var logs []NotificationLog
	if err := db.Order("id").Find(&logs).Error; err != nil {
		t.Fatal(err)
	}
	if len(logs) != 1 || logs[0].Status != "success" || logs[0].TenantID != 11 || logs[0].ChannelID != channelID {
		t.Fatalf("notification rows = %+v", logs)
	}
	if hookCalls.Load() != 1 {
		t.Fatalf("webhook deliveries = %d, want 1", hookCalls.Load())
	}
}

func assertAlertChainResolved(t *testing.T, db *gorm.DB, evaluator *AlertEvaluator, ev *ruleEvaluator, alertValue *atomic.Value, hookCalls *atomic.Int64) {
	t.Helper()
	alertValue.Store("0")
	evaluator.evaluateRule(ev)

	var events []AlertEvent
	if err := db.Order("id").Find(&events).Error; err != nil {
		t.Fatal(err)
	}
	if len(events) != 2 || events[1].Status != "resolved" || events[1].TenantID != 11 {
		t.Fatalf("resolved event rows = %+v", events)
	}
	var logs []NotificationLog
	if err := db.Order("id").Find(&logs).Error; err != nil {
		t.Fatal(err)
	}
	if len(logs) != 2 || logs[1].Status != "success" {
		t.Fatalf("resolved notification rows = %+v", logs)
	}
	if hookCalls.Load() != 2 {
		t.Fatalf("webhook deliveries after resolve = %d, want 2", hookCalls.Load())
	}
}

func newTenant11AlertChainServices(t *testing.T, db *gorm.DB) (*DatasourceService, *AlertRuleService, *NotificationService) {
	t.Helper()
	loopback := ssrf.DefaultValidator()
	loopback.BlockPrivateIPs = false
	loopback.AllowedPorts = nil
	loopback.DNSRebindProtection = false

	ctx := obsTenant(11)
	dsSvc, err := NewDatasourceService(db).WithTenantContext(ctx)
	if err != nil {
		t.Fatal(err)
	}
	dsSvc.ssrfValidator = loopback
	rulesSvc, err := NewAlertRuleService(db).WithTenantContext(ctx)
	if err != nil {
		t.Fatal(err)
	}
	notesSvc, err := NewNotificationService(db).WithTenantContext(ctx)
	if err != nil {
		t.Fatal(err)
	}
	notesSvc.ssrfValidator = loopback
	return dsSvc, rulesSvc, notesSvc
}

// TestAlertEvaluatorWritesEventAndNotificationAcrossRealProvider exercises the
// datasource -> rule -> event -> notification chain over the real HTTP provider
// path (a stub Prometheus-compatible endpoint) and a real MySQL schema. The SSRF
// validator is widened only for the loopback test server; production defaults
// stay untouched.
func TestAlertEvaluatorWritesEventAndNotificationAcrossRealProvider(t *testing.T) {
	t.Setenv(secrets.BusinessSecretKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&PrometheusDatasource{}, &AlertRule{}, &AlertEvent{}, &NotificationChannel{}, &NotificationLog{}, &QueryOwnerBudget{}); err != nil {
		t.Fatal(err)
	}

	var alertValue atomic.Value
	alertValue.Store("1")
	var hookCalls atomic.Int64
	provider := newAlertEvaluatorStubProvider(&alertValue, &hookCalls)
	defer provider.Close()

	scope := obsAdminScope()
	dsSvc, rulesSvc, notesSvc := newTenant11AlertChainServices(t, db)

	ds, err := dsSvc.Create(DatasourceDTO{Name: "chain-prom", Type: sourceKindPrometheus, URL: provider.URL, AccessMode: "proxy"}, "chain", scope)
	if err != nil {
		t.Fatalf("create datasource: %v", err)
	}
	channel, err := notesSvc.CreateChannel(NotificationChannelDTO{
		Name: "chain-hook", Type: "webhook", Enabled: true,
		Config: map[string]interface{}{"url": provider.URL + "/hook"},
	}, "chain", scope)
	if err != nil {
		t.Fatalf("create channel: %v", err)
	}
	ruleResp, err := rulesSvc.Create(AlertRuleDTO{
		Name: "chain-rule", DatasourceID: ds.ID, Enabled: true, Query: "up",
		Interval: 10, ForDuration: 0, Severity: "warning",
		NotificationChannels: []uint64{channel.ID},
	}, "chain", scope)
	if err != nil {
		t.Fatalf("create rule: %v", err)
	}
	var rule AlertRule
	if err := db.First(&rule, ruleResp.ID).Error; err != nil {
		t.Fatal(err)
	}
	if rule.TenantID != 11 || len(rule.NotificationChannels) == 0 {
		t.Fatalf("stored rule not tenant-bound with channels: %+v", rule)
	}
	// GORM's default:300 fills a zero ForDuration on insert; the in-memory rule
	// drives this evaluation, so pin the threshold the test is exercising.
	rule.ForDuration = 0

	if _, err := dsSvc.Query(ds.ID, "up", scope); err != nil {
		t.Fatalf("provider query: %v", err)
	}

	evaluator := NewAlertEvaluator(db, dsSvc, rulesSvc, notesSvc)
	ev := &ruleEvaluator{rule: &rule, ds: dsSvc, rules: rulesSvc, notes: notesSvc, state: &alertState{}}
	assertAlertChainFiring(t, db, evaluator, ev, &hookCalls, channel.ID)
	assertAlertChainResolved(t, db, evaluator, ev, &alertValue, &hookCalls)

	// Compat (tenant 0) and other tenants must not see the tenant-11 chain.
	compatEvents, err := NewAlertRuleService(db).WithTenantContext(&tenant.Context{Mode: tenant.ModeCompat, TenantID: 0, ResolvedBy: tenant.ResolvedByCompatFallback})
	if err != nil {
		t.Fatal(err)
	}
	list, err := compatEvents.ListEvents(AlertEventListQuery{}, &common.DataScopeReq{IsAdmin: true})
	if err != nil || list.Total != 0 {
		t.Fatalf("compat alert events = %+v, %v", list, err)
	}
}
