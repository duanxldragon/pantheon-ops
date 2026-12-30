package opsinit

import (
	"context"
	"errors"

	opsapplications "github.com/duanxldragon/pantheon-base/backend/modules/business/applications"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"gorm.io/gorm"
)

// disabledServiceReferenceGuard keeps CMDB host delete/retire protection active
// when the service module is disabled in this process. Historical service
// instance rows still reference hosts even though the service API is unmounted.
type disabledServiceReferenceGuard struct {
	db *gorm.DB
}

func (g disabledServiceReferenceGuard) HasActiveHostReferences(ctx context.Context, hostID uint64, _ *common.DataScopeReq) (bool, error) {
	if g.db == nil {
		return false, errors.New("database.not_initialized")
	}
	query := g.db.WithContext(ctx).
		Table(opsapplications.ServiceInstance{}.TableName()).
		Where("target_type = ? AND host_id = ? AND desired_state <> ? AND deleted_at IS NULL",
			opsapplications.TargetTypeVM, hostID, opsapplications.DesiredStateRetired)
	if tc := tenantcontext.From(ctx); tc != nil {
		query = query.Where("tenant_id = ?", tenant.OwnerTenantID(tc))
	}
	var count int64
	if err := query.Count(&count).Error; err != nil {
		return false, err
	}
	return count > 0, nil
}
