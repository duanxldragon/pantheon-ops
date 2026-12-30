package filedist

import (
	"context"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
)

// CountFailedFileDistributions exposes the FileDist dashboard aggregate from
// the module that owns biz_filedist_task.
func (m *FileDistModule) CountFailedFileDistributions(ctx context.Context, tc *tenant.Context) (int64, error) {
	if m == nil || m.distributionService == nil || m.distributionService.db == nil {
		return 0, nil
	}
	owner := m.distributionService.WithTenantContext(tc)
	query := owner.tenantScoped(owner.db.WithContext(ctx)).Model(&DistributionTask{}).
		Where("status = ?", statusFailed)
	var count int64
	err := query.Count(&count).Error
	return count, err
}
