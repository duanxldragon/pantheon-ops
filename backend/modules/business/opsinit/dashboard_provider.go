package opsinit

import (
	"context"
	"fmt"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
)

const opsAlertsRoutePath = "/business/observability/alerts"

type opsDashboardProvider struct {
	db *gorm.DB
}

func newOpsDashboardProvider(db *gorm.DB) contracts.DashboardSectionProvider {
	return &opsDashboardProvider{db: db}
}

func (p *opsDashboardProvider) Name() string {
	return "ops-operational-summary"
}

func (p *opsDashboardProvider) LoadDashboardSections(ctx context.Context, req contracts.DashboardSectionRequest) (contracts.DashboardSectionResult, error) {
	if p == nil || p.db == nil {
		return contracts.DashboardSectionResult{}, nil
	}
	now := time.Now().UTC().Format(time.RFC3339)
	tenantID := uint64(0)
	if req.TenantCtx != nil && req.TenantCtx.IsMulti() {
		tenantID = req.TenantCtx.TenantID
	}

	firingAlerts := p.countFiringAlerts(ctx, tenantID, req.TenantCtx)
	unhealthyClusters := p.countUnhealthyClusters(ctx, tenantID, req.TenantCtx)
	failedDeploys := p.countFailedDeploys(ctx, tenantID, req.TenantCtx)
	failedFiledist := p.countFailedFiledist(ctx, tenantID, req.TenantCtx)
	degradedArgo := p.countDegradedArgo(ctx, tenantID, req.TenantCtx)

	sections := []contracts.DashboardSection{
		{
			Key:       "ops_posture",
			Domain:    "ops",
			Slot:      "primary",
			TitleKey:  "ops.dashboard.posture.title",
			Path:      opsAlertsRoutePath,
			Count:     firingAlerts + unhealthyClusters + failedDeploys + failedFiledist + degradedArgo,
			Severity:  opsSeverity(firingAlerts + unhealthyClusters + failedDeploys),
			SampledAt: now,
			Items: []contracts.DashboardSectionItem{
				{ID: "firing_alerts", Label: "Firing Alerts", Value: fmt.Sprintf("%d", firingAlerts), Severity: opsSeverity(firingAlerts), RoutePath: opsAlertsRoutePath},
				{ID: "k8s_clusters", Label: "Unhealthy Clusters", Value: fmt.Sprintf("%d", unhealthyClusters), Severity: opsSeverity(unhealthyClusters), RoutePath: "/business/k8s/cluster"},
				{ID: "failed_deploys", Label: "Failed Deploys", Value: fmt.Sprintf("%d", failedDeploys), Severity: opsSeverity(failedDeploys), RoutePath: "/business/deploy/task"},
				{ID: "failed_filedist", Label: "Failed File Distributions", Value: fmt.Sprintf("%d", failedFiledist), Severity: opsSeverity(failedFiledist), RoutePath: "/business/filedist"},
				{ID: "degraded_argocd", Label: "ArgoCD OutOfSync/Degraded", Value: fmt.Sprintf("%d", degradedArgo), Severity: opsSeverity(degradedArgo), RoutePath: "/business/cicd/argocd"},
			},
		},
	}

	todos := make([]contracts.DashboardBusinessTodo, 0, 5)
	if firingAlerts > 0 {
		todos = append(todos, contracts.DashboardBusinessTodo{
			TaskKey:       "ops_firing_alerts",
			Domain:        "observability",
			Severity:      "high",
			TitleKey:      "ops.dashboard.todo.firingAlerts",
			ResourceLabel: fmt.Sprintf("%d firing", firingAlerts),
			RoutePath:     opsAlertsRoutePath,
		})
	}
	if unhealthyClusters > 0 {
		todos = append(todos, contracts.DashboardBusinessTodo{
			TaskKey:       "ops_unhealthy_clusters",
			Domain:        "k8s",
			Severity:      "high",
			TitleKey:      "ops.dashboard.todo.unhealthyClusters",
			ResourceLabel: fmt.Sprintf("%d offline", unhealthyClusters),
			RoutePath:     "/business/k8s/cluster",
		})
	}
	if failedDeploys > 0 {
		todos = append(todos, contracts.DashboardBusinessTodo{
			TaskKey:       "ops_failed_deploys",
			Domain:        "deploy",
			Severity:      "medium",
			TitleKey:      "ops.dashboard.todo.failedDeploys",
			ResourceLabel: fmt.Sprintf("%d failed", failedDeploys),
			RoutePath:     "/business/deploy/task",
		})
	}
	if degradedArgo > 0 {
		todos = append(todos, contracts.DashboardBusinessTodo{
			TaskKey:       "ops_degraded_argocd",
			Domain:        "cicd",
			Severity:      "medium",
			TitleKey:      "ops.dashboard.todo.degradedArgo",
			ResourceLabel: fmt.Sprintf("%d degraded", degradedArgo),
			RoutePath:     "/business/cicd/argocd",
		})
	}

	return contracts.DashboardSectionResult{
		Sections: sections,
		Todos:    todos,
	}, nil
}

func (p *opsDashboardProvider) finishCount(q *gorm.DB, tenantID uint64, tctx *tenant.Context) int64 {
	if tctx != nil && tctx.IsMulti() {
		q = q.Where("tenant_id = ?", tenantID)
	}
	var count int64
	if err := q.Count(&count).Error; err != nil {
		return 0
	}
	return count
}

func (p *opsDashboardProvider) countFiringAlerts(ctx context.Context, tenantID uint64, tctx *tenant.Context) int64 {
	if !p.db.WithContext(ctx).Migrator().HasTable("biz_observability_alert_event") {
		return 0
	}
	return p.finishCount(p.db.WithContext(ctx).Table("biz_observability_alert_event").Where("status = ?", "firing"), tenantID, tctx)
}

func (p *opsDashboardProvider) countUnhealthyClusters(ctx context.Context, tenantID uint64, tctx *tenant.Context) int64 {
	if !p.db.WithContext(ctx).Migrator().HasTable("biz_k8s_cluster") {
		return 0
	}
	return p.finishCount(p.db.WithContext(ctx).Table("biz_k8s_cluster").Where("status != ? AND deleted_at IS NULL", "online"), tenantID, tctx)
}

func (p *opsDashboardProvider) countFailedDeploys(ctx context.Context, tenantID uint64, tctx *tenant.Context) int64 {
	if !p.db.WithContext(ctx).Migrator().HasTable("biz_deploy_task") {
		return 0
	}
	return p.finishCount(p.db.WithContext(ctx).Table("biz_deploy_task").Where("status = ? AND deleted_at IS NULL", "failed"), tenantID, tctx)
}

func (p *opsDashboardProvider) countFailedFiledist(ctx context.Context, tenantID uint64, tctx *tenant.Context) int64 {
	if !p.db.WithContext(ctx).Migrator().HasTable("biz_filedist_task") {
		return 0
	}
	return p.finishCount(p.db.WithContext(ctx).Table("biz_filedist_task").Where("status = ? AND deleted_at IS NULL", "failed"), tenantID, tctx)
}

func (p *opsDashboardProvider) countDegradedArgo(ctx context.Context, tenantID uint64, tctx *tenant.Context) int64 {
	if !p.db.WithContext(ctx).Migrator().HasTable("biz_argocd_application") {
		return 0
	}
	return p.finishCount(p.db.WithContext(ctx).Table("biz_argocd_application").Where("(sync_status != ? OR health_status != ?) AND deleted_at IS NULL", "Synced", "Healthy"), tenantID, tctx)
}

func opsSeverity(count int64) string {
	if count > 0 {
		return "warning"
	}
	return "normal"
}
