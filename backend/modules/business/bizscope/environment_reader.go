package bizscope

import (
	"context"
	"errors"
	"strings"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"gorm.io/gorm"
)

// envAmbiguousKey is returned when a code-only lookup matches more than one
// active environment across caller-visible scopes (callers must use IDs).
const envAmbiguousKey = "business.bizscope.environment.ambiguous"

var _ bizcap.EnvironmentReader = (*Service)(nil)

// GetActiveEnvironment resolves one active environment under an active parent
// project, enforcing tenant ownership and the caller's data scope.
func (s *Service) GetActiveEnvironment(ctx context.Context, businessScopeID, environmentID uint64, dataScope *common.DataScopeReq) (bizcap.EnvironmentRef, error) {
	if s.db == nil {
		return bizcap.EnvironmentRef{}, errors.New("database.not_initialized")
	}
	if businessScopeID == 0 || environmentID == 0 {
		return bizcap.EnvironmentRef{}, errors.New(envNotFoundKey)
	}
	// Parent project must be active, in the caller's tenant and within data scope.
	if _, err := s.GetActive(ctx, businessScopeID, dataScope); err != nil {
		return bizcap.EnvironmentRef{}, err
	}
	var row BusinessEnvironment
	if err := s.db.WithContext(ctx).Model(&BusinessEnvironment{}).
		Scopes(tenant.WithTenantScope(tenantcontext.From(s.ownerContext(ctx)))).
		Where("business_scope_id = ? AND id = ? AND status = ?", businessScopeID, environmentID, activeStatus).
		First(&row).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return bizcap.EnvironmentRef{}, errors.New(envNotFoundKey)
		}
		return bizcap.EnvironmentRef{}, err
	}
	return toEnvironmentRef(row), nil
}

// ListActiveEnvironments lists active environments of an authorized active
// parent project in deterministic ID order.
func (s *Service) ListActiveEnvironments(ctx context.Context, businessScopeID uint64, dataScope *common.DataScopeReq) ([]bizcap.EnvironmentRef, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if _, err := s.GetActive(ctx, businessScopeID, dataScope); err != nil {
		return nil, err
	}
	var rows []BusinessEnvironment
	if err := s.db.WithContext(ctx).Model(&BusinessEnvironment{}).
		Scopes(tenant.WithTenantScope(tenantcontext.From(s.ownerContext(ctx)))).
		Where("business_scope_id = ? AND status = ?", businessScopeID, activeStatus).
		Order(envOrderByIDAsc).Find(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]bizcap.EnvironmentRef, 0, len(rows))
	for _, row := range rows {
		out = append(out, toEnvironmentRef(row))
	}
	return out, nil
}

// ResolveActiveEnvironmentByCode resolves an environment by exact code only
// when it identifies exactly one authorized active environment across visible
// active projects. Zero matches are refused (notFound) and multiple matches
// are refused (ambiguous) rather than picking an arbitrary row.
func (s *Service) ResolveActiveEnvironmentByCode(ctx context.Context, code string, dataScope *common.DataScopeReq) (bizcap.EnvironmentRef, error) {
	if s.db == nil {
		return bizcap.EnvironmentRef{}, errors.New("database.not_initialized")
	}
	code = strings.TrimSpace(code)
	if code == "" {
		return bizcap.EnvironmentRef{}, errors.New(envNotFoundKey)
	}
	var rows []BusinessEnvironment
	if err := s.db.WithContext(ctx).Model(&BusinessEnvironment{}).
		Scopes(tenant.WithTenantScope(tenantcontext.From(s.ownerContext(ctx)))).
		Where("code = ? AND status = ?", code, activeStatus).
		Order(envOrderByIDAsc).Find(&rows).Error; err != nil {
		return bizcap.EnvironmentRef{}, err
	}
	matches := make([]bizcap.EnvironmentRef, 0, len(rows))
	for _, row := range rows {
		if _, err := s.GetActive(ctx, row.BusinessScopeID, dataScope); err != nil {
			if common.ErrMessage(err) == bizScopeNotFoundKey {
				continue
			}
			return bizcap.EnvironmentRef{}, err
		}
		matches = append(matches, toEnvironmentRef(row))
	}
	switch len(matches) {
	case 0:
		return bizcap.EnvironmentRef{}, errors.New(envNotFoundKey)
	case 1:
		return matches[0], nil
	default:
		return bizcap.EnvironmentRef{}, errors.New(envAmbiguousKey)
	}
}

// SelectEnvironments backs the authorized selection endpoint. Passing a
// specific environmentID resolves that single environment (rejecting inactive
// or mismatched IDs); otherwise it returns active options with exact code
// filtering when code is non-empty.
func (s *Service) SelectEnvironments(ctx context.Context, businessScopeID, environmentID uint64, code string, dataScope *common.DataScopeReq) ([]EnvironmentSelectionItem, error) {
	code = strings.TrimSpace(code)
	if environmentID > 0 {
		ref, err := s.GetActiveEnvironment(ctx, businessScopeID, environmentID, dataScope)
		if err != nil {
			return nil, err
		}
		if code != "" && ref.Code != code {
			return nil, errors.New(envNotFoundKey)
		}
		return []EnvironmentSelectionItem{toEnvironmentSelectionItem(ref)}, nil
	}
	refs, err := s.ListActiveEnvironments(ctx, businessScopeID, dataScope)
	if err != nil {
		return nil, err
	}
	items := make([]EnvironmentSelectionItem, 0, len(refs))
	for _, ref := range refs {
		if code != "" && ref.Code != code {
			continue
		}
		items = append(items, toEnvironmentSelectionItem(ref))
	}
	return items, nil
}

func toEnvironmentRef(row BusinessEnvironment) bizcap.EnvironmentRef {
	return bizcap.EnvironmentRef{
		ID:              row.ID,
		BusinessScopeID: row.BusinessScopeID,
		Code:            row.Code,
		Name:            row.Name,
		EnvType:         row.EnvType,
		Status:          row.Status,
	}
}

func toEnvironmentSelectionItem(ref bizcap.EnvironmentRef) EnvironmentSelectionItem {
	return EnvironmentSelectionItem{
		EnvironmentID:   ref.ID,
		BusinessScopeID: ref.BusinessScopeID,
		Code:            ref.Code,
		Name:            ref.Name,
		EnvType:         ref.EnvType,
		Status:          ref.Status,
	}
}
