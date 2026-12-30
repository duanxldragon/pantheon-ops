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
	db                *gorm.DB
	alerts            dashboardAlertReader
	clusters          dashboardClusterReader
	deploys           dashboardDeployReader
	filedistributions dashboardFileDistReader
	argocd            dashboardArgoReader
}

type dashboardAlertReader interface {
	CountFiringAlerts(context.Context, *tenant.Context) (int64, error)
}
type dashboardClusterReader interface {
	CountUnhealthyClusters(context.Context, *tenant.Context) (int64, error)
}
type dashboardDeployReader interface {
	CountFailedDeploys(context.Context, *tenant.Context) (int64, error)
}
type dashboardFileDistReader interface {
	CountFailedFileDistributions(context.Context, *tenant.Context) (int64, error)
}
type dashboardArgoReader interface {
	CountDegradedApplications(context.Context, *tenant.Context) (int64, error)
}

func newOpsDashboardProvider(db *gorm.DB, readers ...any) contracts.DashboardSectionProvider {
	p := &opsDashboardProvider{db: db}
	for _, reader := range readers {
		switch typed := reader.(type) {
		case dashboardAlertReader:
			p.alerts = typed
		case dashboardClusterReader:
			p.clusters = typed
		case dashboardDeployReader:
			p.deploys = typed
		case dashboardFileDistReader:
			p.filedistributions = typed
		case dashboardArgoReader:
			p.argocd = typed
		}
	}
	return p
}

func (p *opsDashboardProvider) Name() string {
	return "ops-operational-summary"
}

func (p *opsDashboardProvider) LoadDashboardSections(ctx context.Context, req contracts.DashboardSectionRequest) (contracts.DashboardSectionResult, error) {
	if p == nil || p.db == nil {
		return contracts.DashboardSectionResult{}, nil
	}
	now := time.Now().UTC().Format(time.RFC3339)
	firingAlerts := p.countFiringAlerts(ctx, req.TenantCtx)
	unhealthyClusters := p.countUnhealthyClusters(ctx, req.TenantCtx)
	failedDeploys := p.countFailedDeploys(ctx, req.TenantCtx)
	failedFiledist := p.countFailedFiledist(ctx, req.TenantCtx)
	degradedArgo := p.countDegradedArgo(ctx, req.TenantCtx)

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

func (p *opsDashboardProvider) countFiringAlerts(ctx context.Context, tctx *tenant.Context) int64 {
	if p.alerts == nil {
		return 0
	}
	count, err := p.alerts.CountFiringAlerts(ctx, tctx)
	if err != nil {
		return 0
	}
	return count
}

func (p *opsDashboardProvider) countUnhealthyClusters(ctx context.Context, tctx *tenant.Context) int64 {
	if p.clusters == nil {
		return 0
	}
	count, err := p.clusters.CountUnhealthyClusters(ctx, tctx)
	if err != nil {
		return 0
	}
	return count
}

func (p *opsDashboardProvider) countFailedDeploys(ctx context.Context, tctx *tenant.Context) int64 {
	if p.deploys == nil {
		return 0
	}
	count, err := p.deploys.CountFailedDeploys(ctx, tctx)
	if err != nil {
		return 0
	}
	return count
}

func (p *opsDashboardProvider) countFailedFiledist(ctx context.Context, tctx *tenant.Context) int64 {
	if p.filedistributions == nil {
		return 0
	}
	count, err := p.filedistributions.CountFailedFileDistributions(ctx, tctx)
	if err != nil {
		return 0
	}
	return count
}

func (p *opsDashboardProvider) countDegradedArgo(ctx context.Context, tctx *tenant.Context) int64 {
	if p.argocd == nil {
		return 0
	}
	count, err := p.argocd.CountDegradedApplications(ctx, tctx)
	if err != nil {
		return 0
	}
	return count
}

func opsSeverity(count int64) string {
	if count > 0 {
		return "warning"
	}
	return "normal"
}
