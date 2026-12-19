package credential

import (
	"context"
	"errors"
	"strings"
	"time"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Service owns encrypted credential storage, DataScope filtering, rotation and
// decryption for Ops business consumers (Deploy tasks and CMDB collection).
type Service struct {
	db             *gorm.DB
	tenantCtx      *tenant.Context
	bizScopeReader bizcap.BizScopeReader
}

// NewService creates the independent credential vault service.
func NewService(db *gorm.DB, readers ...bizcap.BizScopeReader) *Service {
	service := &Service{db: db}
	if len(readers) > 0 {
		service.bizScopeReader = readers[0]
	}
	return service
}

// WithTenantContext binds the request tenant to a shallow clone.
func (s *Service) WithTenantContext(ctx *tenant.Context) *Service {
	if s == nil {
		return nil
	}
	clone := *s
	clone.tenantCtx = ctx
	return &clone
}

// Migrate ensures the credential reference table exists.
func (s *Service) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.AutoMigrate(&Ref{})
}

func (s *Service) scoped(db *gorm.DB) *gorm.DB {
	return db.Scopes(tenant.WithTenantScope(s.tenantCtx))
}

func (s *Service) requestContext() context.Context {
	return tenantcontext.With(context.Background(), s.tenantCtx)
}

func (s *Service) visibleQueryFrom(db *gorm.DB, dataScope *common.DataScopeReq) (*gorm.DB, error) {
	query := s.scoped(db.Model(&Ref{}))
	if dataScope == nil || dataScope.IsAdmin {
		return query, nil
	}
	if s.bizScopeReader == nil {
		return nil, errors.New("business.deploy.credential.business_scope_required")
	}
	ids, err := s.bizScopeReader.VisibleIDs(s.requestContext(), dataScope)
	if err != nil {
		return nil, err
	}
	if len(ids) == 0 {
		return query.Where("1 = 0"), nil
	}
	return query.Where("business_scope_id IN ?", ids), nil
}

func (s *Service) loadVisibleCredential(id uint64, dataScope *common.DataScopeReq) (*Ref, error) {
	var item Ref
	query, err := s.visibleQueryFrom(s.db, dataScope)
	if err != nil {
		return nil, err
	}
	if err := query.First(&item, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("business.deploy.credential.not_found")
		}
		return nil, err
	}
	return &item, nil
}

func (s *Service) validateBusinessScope(id uint64, dataScope *common.DataScopeReq) error {
	if id == 0 {
		if dataScope == nil || dataScope.IsAdmin {
			return nil
		}
		return errors.New("business.deploy.credential.business_scope_required")
	}
	if s.bizScopeReader == nil {
		return errors.New("business.deploy.credential.business_scope_required")
	}
	if _, err := s.bizScopeReader.GetActive(s.requestContext(), id, dataScope); err != nil {
		return errors.New("business.deploy.credential.business_scope_forbidden")
	}
	return nil
}

func metadata(item *Ref) Credential {
	return Credential{
		ID:              item.ID,
		BusinessScopeID: item.BusinessScopeID,
		Name:            item.Name,
		Username:        item.Username,
		AuthMode:        item.AuthMode,
		Version:         item.Version,
		Status:          item.Status,
		CreatedAt:       item.CreatedAt,
		UpdatedAt:       item.UpdatedAt,
	}
}

// List returns redacted credential metadata visible in the caller scope.
func (s *Service) List(dataScope *common.DataScopeReq) ([]Credential, error) {
	var items []Ref
	query, err := s.visibleQueryFrom(s.db, dataScope)
	if err != nil {
		return nil, err
	}
	if err := query.Order("id DESC").Find(&items).Error; err != nil {
		return nil, err
	}
	result := make([]Credential, 0, len(items))
	for i := range items {
		result = append(result, metadata(&items[i]))
	}
	return result, nil
}

// Create encrypts and stores a credential, returning metadata only.
func (s *Service) Create(req CreateRequest, actor string, dataScope *common.DataScopeReq) (*Credential, error) {
	if req.AuthMode != AuthModePassword && req.AuthMode != AuthModePrivateKey {
		return nil, errors.New("business.deploy.credential.auth_mode_invalid")
	}
	if err := s.validateBusinessScope(req.BusinessScopeID, dataScope); err != nil {
		return nil, err
	}
	secret, err := EncryptSecret(req.Secret)
	if err != nil {
		return nil, err
	}
	item := Ref{
		TenantID:        tenant.OwnerTenantID(s.tenantCtx),
		BusinessScopeID: req.BusinessScopeID,
		Name:            strings.TrimSpace(req.Name),
		Username:        strings.TrimSpace(req.Username),
		AuthMode:        req.AuthMode,
		SecretEncrypted: secret,
		Version:         1,
		Status:          StatusActive,
		CreatedAt:       time.Now(),
		UpdatedAt:       time.Now(),
	}
	if err := s.db.Create(&item).Error; err != nil {
		return nil, err
	}
	result := metadata(&item)
	return &result, nil
}

// Update changes credential metadata or rotates its encrypted secret.
func (s *Service) Update(id uint64, req UpdateRequest, actor string, dataScope *common.DataScopeReq) (*Credential, error) {
	var response *Credential
	err := s.db.Transaction(func(tx *gorm.DB) error {
		item, err := s.lockVisibleCredentialForUpdate(tx, id, dataScope)
		if err != nil {
			return err
		}
		updates, err := s.buildUpdateMap(item, req, dataScope)
		if err != nil {
			return err
		}
		if err := tx.Model(&item).Updates(updates).Error; err != nil {
			return err
		}
		if err := tx.First(&item, id).Error; err != nil {
			return err
		}
		result := metadata(&item)
		response = &result
		return nil
	})
	if err != nil {
		return nil, err
	}
	return response, nil
}

func (s *Service) lockVisibleCredentialForUpdate(tx *gorm.DB, id uint64, dataScope *common.DataScopeReq) (Ref, error) {
	query, err := s.visibleQueryFrom(tx, dataScope)
	if err != nil {
		return Ref{}, err
	}
	var item Ref
	if err := query.Clauses(clause.Locking{Strength: "UPDATE"}).First(&item, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return Ref{}, errors.New("business.deploy.credential.not_found")
		}
		return Ref{}, err
	}
	return item, nil
}

func (s *Service) buildUpdateMap(item Ref, req UpdateRequest, dataScope *common.DataScopeReq) (map[string]any, error) {
	scopeChanged := req.BusinessScopeID != nil && *req.BusinessScopeID != item.BusinessScopeID
	if scopeChanged {
		if err := s.validateBusinessScope(*req.BusinessScopeID, dataScope); err != nil {
			return nil, err
		}
	}
	updates := map[string]any{"updated_at": time.Now()}
	identityChanged, err := applyIdentityUpdates(item, req, updates)
	if err != nil {
		return nil, err
	}
	lifecycleChanged, err := applyLifecycleUpdates(item, req, updates)
	if err != nil {
		return nil, err
	}
	if scopeChanged || identityChanged || lifecycleChanged {
		updates["version"] = gorm.Expr("version + 1")
	}
	return updates, nil
}

func applyIdentityUpdates(item Ref, req UpdateRequest, updates map[string]any) (bool, error) {
	versionChanged := false
	if req.BusinessScopeID != nil {
		updates["business_scope_id"] = *req.BusinessScopeID
	}
	if req.Name != nil {
		updates["name"] = strings.TrimSpace(*req.Name)
	}
	if req.Username != nil {
		username := strings.TrimSpace(*req.Username)
		updates["username"] = username
		if username != item.Username {
			versionChanged = true
		}
	}
	if req.AuthMode != nil {
		if *req.AuthMode != AuthModePassword && *req.AuthMode != AuthModePrivateKey {
			return false, errors.New("business.deploy.credential.auth_mode_invalid")
		}
		updates["auth_mode"] = *req.AuthMode
		if *req.AuthMode != item.AuthMode {
			versionChanged = true
		}
	}
	return versionChanged, nil
}

func applyLifecycleUpdates(item Ref, req UpdateRequest, updates map[string]any) (bool, error) {
	versionChanged := false
	if req.Status != nil {
		if *req.Status != StatusActive && *req.Status != StatusDisabled {
			return false, errors.New("business.deploy.credential.status_invalid")
		}
		updates["status"] = *req.Status
		if *req.Status != item.Status {
			versionChanged = true
		}
	}
	if req.Secret != nil && strings.TrimSpace(*req.Secret) != "" {
		encrypted, err := EncryptSecret(*req.Secret)
		if err != nil {
			return false, err
		}
		updates["secret_encrypted"] = encrypted
		versionChanged = true
	}
	return versionChanged, nil
}

// Delete removes a credential by ID after an optional owner-module reference
// check confirms it is not still in use.
func (s *Service) Delete(id uint64, dataScope *common.DataScopeReq, inUse func(tx *gorm.DB, id uint64) (int64, error)) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		query, err := s.visibleQueryFrom(tx, dataScope)
		if err != nil {
			return err
		}
		var item Ref
		if err := query.Clauses(clause.Locking{Strength: "UPDATE"}).First(&item, id).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errors.New("business.deploy.credential.not_found")
			}
			return err
		}
		if inUse != nil {
			used, err := inUse(tx, id)
			if err != nil {
				return err
			}
			if used > 0 {
				return errors.New("business.deploy.credential.in_use")
			}
		}
		return tx.Delete(&item).Error
	})
}

// ResolveHostCredential loads and decrypts an active credential visible in the
// caller's tenant and DataScope and compatible with hostBusinessScopeID.
func (s *Service) ResolveHostCredential(ctx context.Context, credentialID, hostBusinessScopeID uint64, dataScope *common.DataScopeReq) (ResolvedCredential, error) {
	if s == nil || s.db == nil {
		return ResolvedCredential{}, errors.New("database.not_initialized")
	}
	if credentialID == 0 {
		return ResolvedCredential{}, errors.New("business.deploy.credential.required")
	}
	owner := s.WithTenantContext(tenantcontext.From(ctx))
	ref, err := owner.loadVisibleCredential(credentialID, dataScope)
	if err != nil {
		return ResolvedCredential{}, err
	}
	if ref.BusinessScopeID != 0 && hostBusinessScopeID != 0 && ref.BusinessScopeID != hostBusinessScopeID {
		return ResolvedCredential{}, errors.New("business.deploy.credential.out_of_scope")
	}
	if ref.Status != StatusActive {
		return ResolvedCredential{}, errors.New("business.deploy.credential.inactive")
	}
	secret, err := DecryptSecret(ref.SecretEncrypted)
	if err != nil {
		return ResolvedCredential{}, err
	}
	resolved := ResolvedCredential{
		Username: ref.Username,
		AuthMode: ref.AuthMode,
	}
	if ref.AuthMode == AuthModePrivateKey {
		resolved.PrivateKey = secret
	} else {
		resolved.Password = secret
	}
	return resolved, nil
}

// DecryptResolved decrypts one credential row after the caller verified its
// tenant/scope/status (used by Deploy task start snapshots).
func DecryptResolved(ref *Ref) (ResolvedCredential, error) {
	if ref == nil {
		return ResolvedCredential{}, errors.New("business.deploy.credential.not_found")
	}
	secret, err := DecryptSecret(ref.SecretEncrypted)
	if err != nil {
		return ResolvedCredential{}, err
	}
	resolved := ResolvedCredential{Username: ref.Username, AuthMode: ref.AuthMode}
	if ref.AuthMode == AuthModePrivateKey {
		resolved.PrivateKey = secret
	} else {
		resolved.Password = secret
	}
	return resolved, nil
}
