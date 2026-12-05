package platform

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"github.com/gin-gonic/gin"
)

type stubDashboardProvider struct{}

func (stubDashboardProvider) Name() string { return "ops-smoke" }

func (stubDashboardProvider) LoadDashboardSections(_ context.Context, _ contracts.DashboardSectionRequest) (contracts.DashboardSectionResult, error) {
	return contracts.DashboardSectionResult{
		Sections: []contracts.DashboardSection{
			{
				Key:      "ops_health",
				Domain:   "ops",
				Slot:     "primary",
				TitleKey: "ops.dashboard.health",
				Count:    3,
				Items: []contracts.DashboardSectionItem{
					{ID: "clusters", Label: "Clusters", Value: "3", Severity: "healthy"},
				},
			},
		},
		Todos: []contracts.DashboardBusinessTodo{
			{
				TaskKey:       "firing_alerts",
				Domain:        "observability",
				Severity:      "high",
				TitleKey:      "ops.alerts.firing",
				ResourceLabel: "2 firing",
				RoutePath:     "/business/observability/alerts",
			},
		},
	}, nil
}

func TestRootHealthzAndReadyzEndpoints(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	RegisterRootHealthRoutes(r, nil)

	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected /healthz 200, got %d body=%s", w.Code, w.Body.String())
	}

	wReady := httptest.NewRecorder()
	reqReady := httptest.NewRequest(http.MethodGet, "/readyz", nil)
	r.ServeHTTP(wReady, reqReady)
	if wReady.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected /readyz 503 with nil db, got %d body=%s", wReady.Code, wReady.Body.String())
	}
}

func TestDashboardGetSummaryForCallerIncludesBusinessSections(t *testing.T) {
	db := testmysql.Open(t)
	migrateDashboardRuntimeSchema(t, db)

	contracts.ResetDashboardSectionProvidersForTest()
	t.Cleanup(contracts.ResetDashboardSectionProvidersForTest)
	contracts.RegisterDashboardSectionProvider(stubDashboardProvider{})

	svc := NewDashboardService(db)
	resp, err := svc.GetSummaryForCaller(context.Background(), contracts.DashboardSectionRequest{
		UserID:  1,
		IsAdmin: true,
	})
	if err != nil {
		t.Fatalf("GetSummaryForCaller: %v", err)
	}
	if len(resp.BusinessSections) != 1 || resp.BusinessSections[0].Key != "ops_health" {
		t.Fatalf("expected 1 business section, got %+v", resp.BusinessSections)
	}
	if len(resp.BusinessTodos) != 1 || resp.BusinessTodos[0].TaskKey != "firing_alerts" {
		t.Fatalf("expected 1 business todo, got %+v", resp.BusinessTodos)
	}
}
