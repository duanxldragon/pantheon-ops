package observability

import (
	"errors"
	"strconv"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestAlertEventStructuredResourceGroupAndClose(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&PrometheusDatasource{}, &AlertRule{}, &AlertEvent{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	ds := PrometheusDatasource{
		TenantID: 1,
		Revision: 1,
		Name:     "prom-structured",
		Type:     sourceKindPrometheus,
		URL:      "http://127.0.0.1:9090",
		Timeout:  10,
	}
	if err := db.Create(&ds).Error; err != nil {
		t.Fatalf("create datasource: %v", err)
	}
	base := NewAlertRuleService(db)
	svc, err := base.WithTenantContext(&tenant.Context{TenantID: 1, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader})
	if err != nil {
		t.Fatalf("bind tenant: %v", err)
	}
	scope := &common.DataScopeReq{IsAdmin: true, Mode: common.DataScopeModeAll}

	rule, err := svc.Create(AlertRuleDTO{
		Name:         "HostCPU",
		DatasourceID: ds.ID,
		Enabled:      true,
		Query:        "up",
		Interval:     10,
		ForDuration:  0,
		Severity:     "warning",
		ResourceType: AlertResourceTypeHost,
		ResourceID:   42,
		GroupKey:     "host-cpu",
	}, "alice", scope)
	if err != nil {
		t.Fatalf("create rule: %v", err)
	}
	if rule.ResourceType != AlertResourceTypeHost || rule.ResourceID != 42 || rule.GroupKey != "host-cpu" {
		t.Fatalf("rule resource fields not persisted: %+v", rule)
	}

	eventID, err := svc.RecordEventReturningID(rule.ID, 91.5, "firing")
	if err != nil {
		t.Fatalf("record event: %v", err)
	}
	list, err := svc.ListEvents(AlertEventListQuery{GroupKey: "host-cpu", ResourceType: AlertResourceTypeHost, ResourceID: 42}, scope)
	if err != nil || len(list.Items) != 1 {
		t.Fatalf("list by structured filters: %+v err=%v", list, err)
	}
	event := list.Items[0]
	if event.ResourceType != AlertResourceTypeHost || event.ResourceID != 42 || event.GroupKey != "host-cpu" {
		t.Fatalf("event resource fields missing: %+v", event)
	}

	closed, err := svc.CloseEvent(eventID, "bob", "duplicate alert", scope)
	if err != nil || closed.Status != alertEventStatusClosed || closed.ClosedBy != "bob" || closed.ClosedAt == nil || closed.DispositionNote != "duplicate alert" {
		t.Fatalf("close event: %+v err=%v", closed, err)
	}
	if _, err := svc.AckEvent(eventID, "alice", "late ack", scope); !errors.Is(err, errAlertEventClosed) {
		t.Fatalf("ack closed event error = %v, want errAlertEventClosed", err)
	}
	if _, err := svc.ResolveEvent(eventID, "alice", "late resolve", scope); !errors.Is(err, errAlertEventClosed) {
		t.Fatalf("resolve closed event error = %v, want errAlertEventClosed", err)
	}
	// Closing an already closed event is idempotent and keeps its original actor.
	again, err := svc.CloseEvent(eventID, "carol", "", scope)
	if err != nil || again.Status != alertEventStatusClosed || again.ClosedBy != "bob" {
		t.Fatalf("idempotent close: %+v err=%v", again, err)
	}

	// Pod bindings use the stable name when no numeric id exists, and the
	// group key falls back to rule:<id>:<type>:<name>.
	podRule, err := svc.Create(AlertRuleDTO{
		Name:         "PodRestart",
		DatasourceID: ds.ID,
		Enabled:      true,
		Query:        "up",
		Interval:     10,
		ForDuration:  0,
		Severity:     "critical",
		ResourceType: AlertResourceTypePod,
		ResourceName: "checkout-0",
	}, "alice", scope)
	if err != nil {
		t.Fatalf("create pod rule: %v", err)
	}
	podEventID, err := svc.RecordEventReturningID(podRule.ID, 1, "firing")
	if err != nil {
		t.Fatalf("record pod event: %v", err)
	}
	podEvents, err := svc.ListEvents(AlertEventListQuery{ResourceName: "checkout-0"}, scope)
	if err != nil || len(podEvents.Items) != 1 || podEvents.Items[0].ID != podEventID {
		t.Fatalf("list pod events: %+v err=%v", podEvents, err)
	}
	wantGroup := "rule:" + strconv.FormatUint(podRule.ID, 10) + ":pod:checkout-0"
	if podEvents.Items[0].GroupKey != wantGroup {
		t.Fatalf("pod default group key = %q, want %q", podEvents.Items[0].GroupKey, wantGroup)
	}

	for name, dto := range map[string]AlertRuleDTO{
		"invalid-type":      {Name: "bad1", DatasourceID: ds.ID, Query: "up", Interval: 10, Severity: "warning", ResourceType: "database", ResourceID: 1},
		"missing-reference": {Name: "bad2", DatasourceID: ds.ID, Query: "up", Interval: 10, Severity: "warning", ResourceType: AlertResourceTypeServiceInstance},
		"reference-no-type": {Name: "bad3", DatasourceID: ds.ID, Query: "up", Interval: 10, Severity: "warning", ResourceID: 7},
	} {
		if _, err := svc.Create(dto, "alice", scope); !errors.Is(err, errAlertRuleInvalid) {
			t.Fatalf("%s: error = %v, want errAlertRuleInvalid", name, err)
		}
	}

	// Keep time import used by event age assertions if database returns local time.
	if time.Since(event.FiredAt) > time.Hour {
		t.Fatalf("unexpected event fired time: %v", event.FiredAt)
	}
}
