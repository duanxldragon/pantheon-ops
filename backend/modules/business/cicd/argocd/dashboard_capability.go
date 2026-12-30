package argocd

import (
	"context"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
)

// CountDegradedApplications exposes the ArgoCD dashboard aggregate through
// the CICD owner module.
func (s *ArgoCDService) CountDegradedApplications(ctx context.Context, tc *tenant.Context) (int64, error) {
	if s == nil || s.db == nil {
		return 0, nil
	}
	owner := s
	if tc != nil {
		owner = s.WithTenantContext(ctx, tc)
	}
	var count int64
	err := owner.Scoped(owner.db.WithContext(ctx)).Model(&ArgoCDApplication{}).
		Where("(sync_status != ? OR health_status != ?)", "Synced", "Healthy").Count(&count).Error
	return count, err
}
