package bizscope

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
)

const (
	envCodeExistsKey         = "business.bizscope.environment.codeExists"
	envNotFoundKey           = "business.bizscope.environment.notFound"
	envStatusInvalid         = "business.bizscope.environment.statusInvalid"
	envCodeInvalid           = "business.bizscope.environment.codeRequired"
	envNameRequired          = "business.bizscope.environment.nameRequired"
	envStatusRequired        = "business.bizscope.environment.statusRequired"
	envTypeInvalid           = "business.bizscope.environment.envTypeInvalid"
	envTypeRequired          = "business.bizscope.environment.envTypeRequired"
	activeStatus             = "active"
	bizScopeIDWhereClause    = "business_scope_id = ?"
	bizScopeAndIDWhereClause = "business_scope_id = ? AND id = ?"
	envOrderByIDAsc          = "id asc"
)

var validEnvTypes = map[string]bool{"dev": true, "test": true, "prod": true}

// ListEnvironments returns a filtered, paged set of environments for a scope.
func (s *Service) ListEnvironments(scopeID uint64, query *EnvironmentListQuery, dataScopes ...*common.DataScopeReq) (*EnvironmentListPageResp, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if query == nil {
		query = &EnvironmentListQuery{}
	}
	if query.Page <= 0 {
		query.Page = 1
	}
	if query.PageSize <= 0 || query.PageSize > 100 {
		query.PageSize = 10
	}
	if err := s.requireScope(scopeID, firstDataScope(dataScopes)); err != nil {
		return nil, err
	}

	db := s.Scoped(s.db.Model(&BusinessEnvironment{}).Where(bizScopeIDWhereClause, scopeID))
	if query.Code != "" {
		db = db.Where("code LIKE ?", "%"+query.Code+"%")
	}
	if query.Name != "" {
		db = db.Where("name LIKE ?", "%"+query.Name+"%")
	}
	if query.Status != "" {
		db = db.Where(bizScopeStatusWhereClause, query.Status)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}

	var rows []BusinessEnvironment
	if err := db.Order(envOrderByIDAsc).Offset((query.Page - 1) * query.PageSize).Limit(query.PageSize).Find(&rows).Error; err != nil {
		return nil, err
	}

	items := make([]EnvironmentListResp, len(rows))
	for index, row := range rows {
		items[index] = toEnvironmentResp(row)
	}
	return &EnvironmentListPageResp{Items: items, Total: total, Page: query.Page, PageSize: query.PageSize}, nil
}

// ListEnvironmentOptions returns active environment definitions for a scope,
// keyed by code, so callers can restrict deployments to defined environments.
func (s *Service) ListEnvironmentOptions(scopeID uint64, activeOnly bool, dataScopes ...*common.DataScopeReq) ([]EnvironmentOptionItem, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if err := s.requireScopeVisible(scopeID, firstDataScope(dataScopes)); err != nil {
		return nil, err
	}
	db := s.Scoped(s.db.Model(&BusinessEnvironment{}).Where(bizScopeIDWhereClause, scopeID)).Order(envOrderByIDAsc)
	if activeOnly {
		db = db.Where(bizScopeStatusWhereClause, activeStatus)
	}
	var rows []BusinessEnvironment
	if err := db.Find(&rows).Error; err != nil {
		return nil, err
	}
	items := make([]EnvironmentOptionItem, 0, len(rows))
	for _, row := range rows {
		items = append(items, EnvironmentOptionItem{Label: row.Name, Value: row.Code, Code: row.Code, Name: row.Name})
	}
	return items, nil
}

// EnvironmentCodes reads one scope's environment definitions: the active
// codes plus whether the scope defines any environment at all. Service-instance
// creation uses it to reject undefined, inactive, foreign-scope, and
// foreign-tenant environments while keeping the legacy dev/test/prod vocabulary
// only for scopes that never defined any.
func (s *Service) EnvironmentCodes(ctx context.Context, scopeID uint64) ([]string, bool, error) {
	if s.db == nil {
		return nil, false, errors.New("database.not_initialized")
	}
	var rows []BusinessEnvironment
	err := s.db.WithContext(ctx).
		Scopes(tenant.WithTenantScope(tenantcontext.From(s.ownerContext(ctx)))).
		Where(bizScopeIDWhereClause, scopeID).
		Order(envOrderByIDAsc).Find(&rows).Error
	if err != nil {
		return nil, false, err
	}
	codes := make([]string, 0, len(rows))
	for _, row := range rows {
		if row.Status == activeStatus {
			codes = append(codes, row.Code)
		}
	}
	return codes, len(rows) > 0, nil
}

// CreateEnvironment validates and creates an environment for a business scope.
func (s *Service) CreateEnvironment(scopeID uint64, req *CreateEnvironmentRequest, dataScopes ...*common.DataScopeReq) (*EnvironmentListResp, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if req == nil {
		return nil, errors.New("param.invalid")
	}
	if err := s.requireScope(scopeID, firstDataScope(dataScopes)); err != nil {
		return nil, err
	}
	code := strings.TrimSpace(req.Code)
	name := strings.TrimSpace(req.Name)
	envType := strings.TrimSpace(req.EnvType)
	status := strings.TrimSpace(req.Status)
	if code == "" {
		return nil, errors.New(envCodeInvalid)
	}
	if name == "" {
		return nil, errors.New(envNameRequired)
	}
	if envType == "" {
		return nil, errors.New(envTypeRequired)
	}
	if !validEnvTypes[envType] {
		return nil, errors.New(envTypeInvalid)
	}
	if status == "" {
		return nil, errors.New(envStatusRequired)
	}
	if !validEnvironmentStatus(status) {
		return nil, errors.New(envStatusInvalid)
	}
	if s.environmentCodeExists(scopeID, code, 0) {
		return nil, errors.New(envCodeExistsKey)
	}
	row := BusinessEnvironment{
		TenantID:        s.TenantOwnerID(),
		BusinessScopeID: scopeID,
		Code:            code,
		Name:            name,
		EnvType:         envType,
		Status:          status,
		Remark:          strings.TrimSpace(req.Remark),
	}
	if err := s.db.Create(&row).Error; err != nil {
		return nil, err
	}
	resp := toEnvironmentResp(row)
	return &resp, nil
}

// UpdateEnvironment updates the provided fields of an existing environment.
func (s *Service) UpdateEnvironment(scopeID, id uint64, req *UpdateEnvironmentRequest, dataScopes ...*common.DataScopeReq) (*EnvironmentListResp, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if req == nil {
		return nil, errors.New("param.invalid")
	}
	if err := s.requireScopeVisible(scopeID, firstDataScope(dataScopes)); err != nil {
		return nil, err
	}
	var row BusinessEnvironment
	if err := s.Scoped(s.db).Where(bizScopeAndIDWhereClause, scopeID, id).First(&row).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New(envNotFoundKey)
		}
		return nil, err
	}
	if err := s.updateEnvironmentCode(scopeID, id, req.Code, &row); err != nil {
		return nil, err
	}
	if err := applyEnvironmentMetadata(req, &row); err != nil {
		return nil, err
	}
	if err := s.db.Save(&row).Error; err != nil {
		return nil, err
	}
	resp := toEnvironmentResp(row)
	return &resp, nil
}

func (s *Service) updateEnvironmentCode(scopeID, id uint64, rawCode *string, row *BusinessEnvironment) error {
	if rawCode == nil {
		return nil
	}
	code := strings.TrimSpace(*rawCode)
	if code == "" {
		return errors.New(envCodeInvalid)
	}
	if s.environmentCodeExists(scopeID, code, id) {
		return errors.New(envCodeExistsKey)
	}
	row.Code = code
	return nil
}

func applyEnvironmentMetadata(req *UpdateEnvironmentRequest, row *BusinessEnvironment) error {
	if req.Name != nil {
		name := strings.TrimSpace(*req.Name)
		if name == "" {
			return errors.New(envNameRequired)
		}
		row.Name = name
	}
	if req.EnvType != nil {
		envType, err := validateEnvTypeValue(*req.EnvType)
		if err != nil {
			return err
		}
		row.EnvType = envType
	}
	if req.Status != nil {
		status, err := validateEnvStatusValue(*req.Status)
		if err != nil {
			return err
		}
		row.Status = status
	}
	if req.Remark != nil {
		row.Remark = strings.TrimSpace(*req.Remark)
	}
	return nil
}

func validateEnvTypeValue(raw string) (string, error) {
	envType := strings.TrimSpace(raw)
	if envType == "" {
		return "", errors.New(envTypeRequired)
	}
	if !validEnvTypes[envType] {
		return "", errors.New(envTypeInvalid)
	}
	return envType, nil
}

func validateEnvStatusValue(raw string) (string, error) {
	status := strings.TrimSpace(raw)
	if status == "" {
		return "", errors.New(envStatusRequired)
	}
	if !validEnvironmentStatus(status) {
		return "", errors.New(envStatusInvalid)
	}
	return status, nil
}

// DeleteEnvironment removes an environment; it fails if none exists.
func (s *Service) DeleteEnvironment(scopeID, id uint64, dataScopes ...*common.DataScopeReq) error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	if err := s.requireScopeVisible(scopeID, firstDataScope(dataScopes)); err != nil {
		return err
	}
	result := s.Scoped(s.db).Where(bizScopeAndIDWhereClause, scopeID, id).Delete(&BusinessEnvironment{})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errors.New(envNotFoundKey)
	}
	return nil
}

// GetEnvironment returns a single environment for a business scope.
func (s *Service) GetEnvironment(scopeID, id uint64, dataScopes ...*common.DataScopeReq) (*EnvironmentListResp, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if err := s.requireScopeVisible(scopeID, firstDataScope(dataScopes)); err != nil {
		return nil, err
	}
	var row BusinessEnvironment
	if err := s.Scoped(s.db).Where(bizScopeAndIDWhereClause, scopeID, id).First(&row).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New(envNotFoundKey)
		}
		return nil, err
	}
	resp := toEnvironmentResp(row)
	return &resp, nil
}

func (s *Service) requireScope(scopeID uint64, dataScope *common.DataScopeReq) error {
	if _, err := s.GetActive(context.Background(), scopeID, dataScope); err != nil {
		return err
	}
	return nil
}

func (s *Service) requireScopeVisible(scopeID uint64, dataScope *common.DataScopeReq) error {
	var scope BizScope
	if err := s.db.Model(&BizScope{}).Scopes(s.Scope(), database.WithDataScope(dataScope)).First(&scope, scopeID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New(bizScopeNotFoundKey)
		}
		return err
	}
	return nil
}

func (s *Service) environmentCodeExists(scopeID uint64, code string, excludeID uint64) bool {
	if s.db == nil {
		return false
	}
	var count int64
	query := s.Scoped(s.db.Model(&BusinessEnvironment{}).Where("business_scope_id = ? AND code = ?", scopeID, code))
	if excludeID > 0 {
		query = query.Where("id <> ?", excludeID)
	}
	_ = query.Count(&count).Error
	return count > 0
}

func validEnvironmentStatus(status string) bool {
	return status == activeStatus || status == "inactive"
}

func toEnvironmentResp(row BusinessEnvironment) EnvironmentListResp {
	return EnvironmentListResp{
		ID:              row.ID,
		BusinessScopeID: row.BusinessScopeID,
		Code:            row.Code,
		Name:            row.Name,
		EnvType:         row.EnvType,
		Status:          row.Status,
		Remark:          row.Remark,
		CreatedAt:       row.CreatedAt.Format(time.RFC3339),
	}
}
