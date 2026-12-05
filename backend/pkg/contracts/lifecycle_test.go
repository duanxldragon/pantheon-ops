package contracts

import (
	"context"
	"errors"
	"testing"
)

func TestShutdownHooksReverseOrderAndPanicIsolation(t *testing.T) {
	ResetShutdownHooksForTest()
	defer ResetShutdownHooksForTest()

	var order []string
	RegisterShutdownHook("first", func(context.Context) error {
		order = append(order, "first")
		return nil
	})
	RegisterShutdownHook("panicker", func(context.Context) error {
		order = append(order, "panicker")
		panic("boom")
	})
	RegisterShutdownHook("second", func(context.Context) error {
		order = append(order, "second")
		return errors.New("non-fatal")
	})

	RunShutdownHooks(context.Background())

	if len(order) != 3 || order[0] != "second" || order[1] != "panicker" || order[2] != "first" {
		t.Fatalf("unexpected shutdown order: %v", order)
	}
}

type stubDashboardProvider struct {
	name      string
	sections  []DashboardSection
	todos     []DashboardBusinessTodo
	err       error
	willPanic bool
}

func (p stubDashboardProvider) Name() string { return p.name }

func (p stubDashboardProvider) LoadDashboardSections(context.Context, DashboardSectionRequest) (DashboardSectionResult, error) {
	if p.willPanic {
		panic("provider crash")
	}
	if p.err != nil {
		return DashboardSectionResult{}, p.err
	}
	return DashboardSectionResult{Sections: p.sections, Todos: p.todos}, nil
}

func TestLoadDashboardSectionsIsolatesErrorsAndPanics(t *testing.T) {
	ResetDashboardSectionProvidersForTest()
	defer ResetDashboardSectionProvidersForTest()

	RegisterDashboardSectionProvider(stubDashboardProvider{
		name: "good",
		sections: []DashboardSection{
			{Key: "ops.alerts", Domain: "business/observability", Count: 2},
		},
		todos: []DashboardBusinessTodo{
			{TaskKey: "alert-1", Domain: "business/observability", Severity: "critical"},
		},
	})
	RegisterDashboardSectionProvider(stubDashboardProvider{
		name: "broken",
		err:  errors.New("timeout"),
	})
	RegisterDashboardSectionProvider(stubDashboardProvider{
		name:      "panic",
		willPanic: true,
	})

	sections, todos := LoadDashboardSections(context.Background(), DashboardSectionRequest{UserID: 1})
	if len(sections) != 1 || sections[0].Key != "ops.alerts" {
		t.Fatalf("expected 1 healthy section, got %+v", sections)
	}
	if len(todos) != 1 || todos[0].TaskKey != "alert-1" {
		t.Fatalf("expected 1 healthy todo, got %+v", todos)
	}
}

func TestNotifyUserStatusChangeIsolatesPanics(t *testing.T) {
	var received []UserStatusChangeEvent
	RegisterUserStatusChangeHook("panic-listener", func(context.Context, UserStatusChangeEvent) {
		panic("listener panic")
	})
	RegisterUserStatusChangeHook("good-listener", func(_ context.Context, evt UserStatusChangeEvent) {
		received = append(received, evt)
	})

	NotifyUserStatusChange(context.Background(), UserStatusChangeEvent{TenantID: 7, UserID: 42, Action: "disabled"})
	if len(received) != 1 || received[0].UserID != 42 || received[0].TenantID != 7 {
		t.Fatalf("expected good listener to receive event, got %+v", received)
	}
}
