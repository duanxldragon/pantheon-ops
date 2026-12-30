package deploy

import (
	"context"
	"errors"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
)

// HasBusinessScopeReferences reports whether any live deploy task still owns
// the supplied business scope. Deploy owns this query; BizScope consumes only
// the capability contract.
func (s *DeployService) HasBusinessScopeReferences(ctx context.Context, businessScopeID uint64) (bool, error) {
	if s == nil || s.db == nil {
		return false, errors.New("business.deploy.reference_reader_not_configured")
	}
	owner := s.WithTenantContext(tenantcontext.From(ctx))
	var count int64
	err := owner.scoped(owner.db.WithContext(ctx)).Model(&DeployTask{}).
		Where("business_scope_id = ?", businessScopeID).
		Count(&count).Error
	return count > 0, err
}

// CountFailedDeploys exposes the Deploy dashboard aggregate through the owner
// module while preserving tenant scoping.
func (s *DeployService) CountFailedDeploys(ctx context.Context, tc *tenant.Context) (int64, error) {
	if s == nil || s.db == nil {
		return 0, nil
	}
	owner := s.WithTenantContext(tc)
	var count int64
	err := owner.scoped(owner.db.WithContext(ctx)).Model(&DeployTask{}).
		Where("status = ?", TaskStatusFailed).Count(&count).Error
	return count, err
}

var _ bizcap.BizScopeReferenceReader = (*DeployService)(nil)
