package observability

import (
	"net/http/httptest"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func obsTenant(id uint64) *tenant.Context {
	return &tenant.Context{TenantID: id, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader}
}

func obsAdminScope() *common.DataScopeReq { return &common.DataScopeReq{IsAdmin: true} }

func assertCrossTenantRuleMutationsRejected(t *testing.T, rulesB *AlertRuleService, dsAID, ruleAID uint64) {
	t.Helper()
	// A rule can only point at a datasource in its own tenant.
	if _, err := rulesB.Create(AlertRuleDTO{Name: "hijack", DatasourceID: dsAID, Enabled: true, Query: "up", Interval: 60, Severity: "warning"}, "b", obsAdminScope()); err == nil {
		t.Fatal("tenant 22 rule accepted tenant 11 datasource")
	}
	listB, err := rulesB.List(AlertRuleListQuery{}, obsAdminScope())
	if err != nil || listB.Total != 0 {
		t.Fatalf("tenant 22 rule list = %+v, %v", listB, err)
	}
	if _, err := rulesB.GetByID(ruleAID, obsAdminScope()); err == nil {
		t.Fatal("tenant 22 read tenant 11 rule")
	}
	if err := rulesB.ToggleEnabled(ruleAID, false, obsAdminScope()); err == nil {
		t.Fatal("tenant 22 toggled tenant 11 rule")
	}
	if err := rulesB.Delete(ruleAID, obsAdminScope()); err == nil {
		t.Fatal("tenant 22 deleted tenant 11 rule")
	}
}

func assertTenantRuleIsolation(t *testing.T, db *gorm.DB, dsAID uint64) (*AlertRuleService, *AlertRuleService, uint64) {
	t.Helper()
	rulesA, err := NewAlertRuleService(db).WithTenantContext(obsTenant(11))
	if err != nil {
		t.Fatal(err)
	}
	rulesB, err := NewAlertRuleService(db).WithTenantContext(obsTenant(22))
	if err != nil {
		t.Fatal(err)
	}
	ruleA, err := rulesA.Create(AlertRuleDTO{Name: "cpu", DatasourceID: dsAID, Enabled: true, Query: "up", Interval: 60, Severity: "warning"}, "a", obsAdminScope())
	if err != nil {
		t.Fatalf("tenant 11 rule: %v", err)
	}
	var stored AlertRule
	if err := db.First(&stored, ruleA.ID).Error; err != nil || stored.TenantID != 11 {
		t.Fatalf("rule tenant stamp = %d, %v", stored.TenantID, err)
	}
	assertCrossTenantRuleMutationsRejected(t, rulesB, dsAID, ruleA.ID)
	if err := db.First(&stored, ruleA.ID).Error; err != nil || stored.Name != "cpu" || !stored.Enabled {
		t.Fatalf("tenant 11 rule changed by tenant 22: %+v, %v", stored, err)
	}
	return rulesA, rulesB, ruleA.ID
}

func assertTenantEventIsolation(t *testing.T, db *gorm.DB, rulesA, rulesB *AlertRuleService, ruleAID uint64) {
	t.Helper()
	if err := rulesA.RecordEvent(ruleAID, 1, "firing"); err != nil {
		t.Fatal(err)
	}
	eventsB, err := rulesB.ListEvents(AlertEventListQuery{}, obsAdminScope())
	if err != nil || eventsB.Total != 0 {
		t.Fatalf("tenant 22 alert events = %+v, %v", eventsB, err)
	}
	eventsA, err := rulesA.ListEvents(AlertEventListQuery{}, obsAdminScope())
	if err != nil || eventsA.Total != 1 || eventsA.Items[0].RuleID != ruleAID {
		t.Fatalf("tenant 11 alert events = %+v, %v", eventsA, err)
	}
	var event AlertEvent
	if err := db.Where("rule_id = ?", ruleAID).First(&event).Error; err != nil || event.TenantID != 11 {
		t.Fatalf("event tenant stamp = %d, %v", event.TenantID, err)
	}
}

func assertTenantChannelIsolation(t *testing.T, db *gorm.DB) {
	t.Helper()
	channelsB, err := NewNotificationService(db).WithTenantContext(obsTenant(22))
	if err != nil {
		t.Fatal(err)
	}
	channelB, err := channelsB.CreateChannel(NotificationChannelDTO{Name: "hook", Type: "webhook", Enabled: true, Config: map[string]interface{}{"url": "https://example.com/hook"}}, "b", obsAdminScope())
	if err != nil {
		t.Fatalf("tenant 22 channel: %v", err)
	}
	var storedChannel NotificationChannel
	if err := db.First(&storedChannel, channelB.ID).Error; err != nil || storedChannel.TenantID != 22 {
		t.Fatalf("channel tenant stamp = %d, %v", storedChannel.TenantID, err)
	}
	if list, err := channelsB.ListChannels(obsAdminScope()); err != nil || list.Total != 1 || list.Items[0].ID != channelB.ID {
		t.Fatalf("tenant 22 channel list = %+v, %v", list, err)
	}
	channelsA, _ := NewNotificationService(db).WithTenantContext(obsTenant(11))
	if list, err := channelsA.ListChannels(obsAdminScope()); err != nil || list.Total != 0 {
		t.Fatalf("tenant 11 channel list = %+v, %v", list, err)
	}
	if _, err := channelsA.GetChannelByID(channelB.ID, obsAdminScope()); err == nil {
		t.Fatal("tenant 11 read tenant 22 channel")
	}
	if err := channelsA.UpdateChannel(channelB.ID, NotificationChannelDTO{Name: "x", Type: "webhook", Enabled: false, Config: map[string]interface{}{"url": "https://example.com/x"}}, obsAdminScope()); err == nil {
		t.Fatal("tenant 11 updated tenant 22 channel")
	}
	if err := channelsA.DeleteChannel(channelB.ID, obsAdminScope()); err == nil {
		t.Fatal("tenant 11 deleted tenant 22 channel")
	}
}

func assertTenantTargetIsolation(t *testing.T, db *gorm.DB) {
	t.Helper()
	// Targets are handled by the module itself; its tenant binder must hide the
	// other tenant's rows and reject a request without a tenant context.
	gin.SetMode(gin.TestMode)
	for _, target := range []*MonitoringTarget{
		{TenantID: 11, TargetType: TargetTypeHost, TargetName: "a", Status: "pending"},
		{TenantID: 22, TargetType: TargetTypeHost, TargetName: "b", Status: "pending"},
	} {
		if err := db.Create(target).Error; err != nil {
			t.Fatal(err)
		}
	}
	module := newObservabilityTestModule(db)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	tenant.SetGin(c, obsTenant(11))
	base, tenantID, err := module.tenantTargetDB(c)
	if err != nil || tenantID != 11 {
		t.Fatalf("target tenant bind = %d, %v", tenantID, err)
	}
	var targets []MonitoringTarget
	if err := base.Model(&MonitoringTarget{}).Find(&targets).Error; err != nil || len(targets) != 1 || targets[0].TargetName != "a" {
		t.Fatalf("tenant 11 targets = %+v, %v", targets, err)
	}
	bare, _ := gin.CreateTestContext(httptest.NewRecorder())
	if _, _, err := module.tenantTargetDB(bare); err == nil {
		t.Fatal("target binder accepted a request without tenant context")
	}
}

// TestObservabilityTenantIsolationAcrossRulesChannelsAndEvents covers T14 group
// 7: rules, events, channels and targets stay inside the caller's tenant, and
// the evaluator binds a rule only to its own tenant's datasource.
func TestObservabilityTenantIsolationAcrossRulesChannelsAndEvents(t *testing.T) {
	t.Setenv(secrets.BusinessSecretKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&PrometheusDatasource{}, &AlertRule{}, &AlertEvent{}, &NotificationChannel{}, &NotificationLog{}, &MonitoringTarget{}); err != nil {
		t.Fatal(err)
	}

	dsA := &PrometheusDatasource{TenantID: 11, Revision: 1, Name: "ds-a", Type: "prometheus", URL: "http://127.0.0.1:9", AccessMode: "proxy", Status: "unknown"}
	dsB := &PrometheusDatasource{TenantID: 22, Revision: 1, Name: "ds-b", Type: "prometheus", URL: "http://127.0.0.1:9", AccessMode: "proxy", Status: "unknown"}
	for _, ds := range []*PrometheusDatasource{dsA, dsB} {
		if err := db.Create(ds).Error; err != nil {
			t.Fatal(err)
		}
	}

	rulesA, rulesB, ruleAID := assertTenantRuleIsolation(t, db, dsA.ID)
	assertTenantEventIsolation(t, db, rulesA, rulesB, ruleAID)
	assertTenantChannelIsolation(t, db)
	assertTenantTargetIsolation(t, db)
}

// TestAlertEvaluatorBindsRulesToTheirTenant pins that the background evaluator
// resolves a rule's datasource inside the rule's own tenant instead of skipping
// every non-global row.
func TestAlertEvaluatorBindsRulesToTheirTenant(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&PrometheusDatasource{}, &AlertRule{}, &AlertEvent{}, &NotificationChannel{}); err != nil {
		t.Fatal(err)
	}
	dsA := &PrometheusDatasource{TenantID: 11, Revision: 1, Name: "ds-a", Type: "prometheus", URL: "http://127.0.0.1:9", AccessMode: "proxy", Status: "unknown"}
	dsB := &PrometheusDatasource{TenantID: 22, Revision: 1, Name: "ds-b", Type: "prometheus", URL: "http://127.0.0.1:9", AccessMode: "proxy", Status: "unknown"}
	if err := db.Create(dsA).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(dsB).Error; err != nil {
		t.Fatal(err)
	}
	good := &AlertRule{ID: 1, TenantID: 22, Name: "own", DatasourceID: dsB.ID, Enabled: true, Query: "up", Interval: 3600, Severity: "warning"}
	crossTenant := &AlertRule{ID: 2, TenantID: 22, Name: "other", DatasourceID: dsA.ID, Enabled: true, Query: "up", Interval: 3600, Severity: "warning"}

	evaluator := NewAlertEvaluator(db, NewDatasourceService(db), NewAlertRuleService(db), NewNotificationService(db))
	evaluator.AddRule(good)
	evaluator.AddRule(crossTenant)
	defer evaluator.Stop()

	evaluator.mu.RLock()
	ev := evaluator.evaluators[good.ID]
	cross := evaluator.evaluators[crossTenant.ID]
	evaluator.mu.RUnlock()
	if ev == nil || ev.ds == nil || !ev.ds.tenantBound || ev.ds.tenantID != 22 {
		t.Fatalf("rule evaluator was not bound to tenant 22: %+v", ev)
	}
	if cross != nil {
		t.Fatal("evaluator started a rule whose datasource belongs to another tenant")
	}
}
