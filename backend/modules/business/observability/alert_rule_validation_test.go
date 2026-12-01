package observability

import (
	"errors"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestAlertRuleRejectsBlankNameOrExpression(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&PrometheusDatasource{}, &AlertRule{}, &AlertEvent{}, &NotificationChannel{}); err != nil {
		t.Fatal(err)
	}
	source := &PrometheusDatasource{TenantID: 0, Revision: 1, Name: "src", Type: "prometheus", URL: "http://127.0.0.1:9", AccessMode: "proxy", Status: "unknown"}
	if err := db.Create(source).Error; err != nil {
		t.Fatal(err)
	}
	svc, err := NewAlertRuleService(db).WithTenantContext(obsTenant(0))
	if err != nil {
		t.Fatal(err)
	}

	for _, dto := range []AlertRuleDTO{
		{Name: "   ", DatasourceID: source.ID, Query: "up", Interval: 60, Severity: "warning"},
		{Name: "cpu", DatasourceID: source.ID, Query: "  ", Interval: 60, Severity: "warning"},
	} {
		if _, err := svc.Create(dto, "1", obsAdminScope()); !errors.Is(err, errAlertRuleInvalid) {
			t.Fatalf("expected blank name/query to be rejected, got %v", err)
		}
	}

	created, err := svc.Create(AlertRuleDTO{Name: "  cpu-high  ", DatasourceID: source.ID, Query: "  up == 0  ", Interval: 60, Severity: "warning"}, "1", obsAdminScope())
	if err != nil {
		t.Fatalf("valid rule: %v", err)
	}
	if created.Name != "cpu-high" || created.Query != "up == 0" {
		t.Fatalf("expected trimmed name/query, got %+v", created)
	}

	// Updates trim the same way instead of persisting whitespace-only values.
	if err := svc.Update(created.ID, AlertRuleDTO{Name: "cpu-high", DatasourceID: source.ID, Query: " ", Interval: 60, Severity: "warning"}, obsAdminScope()); !errors.Is(err, errAlertRuleInvalid) {
		t.Fatalf("expected blank query update to be rejected, got %v", err)
	}
	var stored AlertRule
	if err := db.First(&stored, created.ID).Error; err != nil {
		t.Fatal(err)
	}
	if stored.Query != "up == 0" {
		t.Fatalf("rejected update changed the stored query: %q", stored.Query)
	}
}
