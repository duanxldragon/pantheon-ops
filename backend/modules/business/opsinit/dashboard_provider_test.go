package opsinit

import (
	"context"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cicd/argocd"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestOpsDashboardProviderCountsDegradedArgoFromRealTable(t *testing.T) {
	db := testmysql.Open(t)
	ctx := context.Background()

	createSQL := `
CREATE TABLE biz_argocd_application (
	id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
	tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
	name VARCHAR(128) NOT NULL,
	sync_status VARCHAR(64) NOT NULL DEFAULT '',
	health_status VARCHAR(64) NOT NULL DEFAULT '',
	deleted_at DATETIME NULL
)`
	if err := db.WithContext(ctx).Exec(createSQL).Error; err != nil {
		t.Fatalf("create biz_argocd_application: %v", err)
	}

	insertSQL := `
INSERT INTO biz_argocd_application (tenant_id, name, sync_status, health_status, deleted_at) VALUES
	(10, 'app-healthy', 'Synced', 'Healthy', NULL),
	(10, 'app-outofsync', 'OutOfSync', 'Healthy', NULL),
	(10, 'app-degraded', 'Synced', 'Degraded', NULL),
	(10, 'app-deleted', 'OutOfSync', 'Degraded', NOW()),
	(20, 'other-tenant', 'OutOfSync', 'Degraded', NULL)
`
	if err := db.WithContext(ctx).Exec(insertSQL).Error; err != nil {
		t.Fatalf("seed biz_argocd_application: %v", err)
	}

	provider := newOpsDashboardProvider(db, argocd.NewArgoCDService(db))
	res, err := provider.LoadDashboardSections(ctx, contracts.DashboardSectionRequest{
		TenantCtx: &tenant.Context{TenantID: 10, Mode: tenant.ModeMulti},
	})
	if err != nil {
		t.Fatalf("LoadDashboardSections: %v", err)
	}

	if len(res.Sections) != 1 {
		t.Fatalf("expected 1 section, got %d", len(res.Sections))
	}
	var gotArgoValue string
	for _, item := range res.Sections[0].Items {
		if item.ID == "degraded_argocd" {
			gotArgoValue = item.Value
			break
		}
	}
	if gotArgoValue != "2" {
		t.Fatalf("expected degraded_argocd=2 for tenant 10, got %q", gotArgoValue)
	}

	foundTodo := false
	for _, todo := range res.Todos {
		if todo.TaskKey == "ops_degraded_argocd" && todo.ResourceLabel == "2 degraded" {
			foundTodo = true
			break
		}
	}
	if !foundTodo {
		t.Fatalf("expected ops_degraded_argocd todo with '2 degraded', got %+v", res.Todos)
	}
}
