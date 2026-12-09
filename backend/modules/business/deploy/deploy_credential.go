package deploy

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const deployCredentialKeyEnv = "PANTHEON_DEPLOY_CREDENTIAL_KEY"
const deployCredentialAuthModePassword = "password"
const deployCredentialAuthModePrivateKey = "private_key"
const deployCredentialStatusDisabled = "disabled"

func encryptDeployCredential(value string) (string, error) {
	key, err := deployCredentialKey()
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	return "v1:" + base64.StdEncoding.EncodeToString(gcm.Seal(nonce, nonce, []byte(value), nil)), nil
}

func credentialResponse(item *DeployCredentialRef) DeployCredentialResponse {
	return DeployCredentialResponse{ID: item.ID, BusinessScopeID: item.BusinessScopeID, Name: item.Name, Username: item.Username, AuthMode: item.AuthMode, Version: item.Version, Status: item.Status, CreatedAt: item.CreatedAt, UpdatedAt: item.UpdatedAt}
}

// credentialVisibleQuery limits credential rows to business scopes the actor may
// read. SEC-004: a scoped actor never sees another department/business scope's
// credential, and legacy rows without an owner (business_scope_id = 0) stay
// admin-only instead of silently becoming a global secret pool.
func (s *DeployService) credentialVisibleQuery(dataScope *common.DataScopeReq) (*gorm.DB, error) {
	return s.credentialVisibleQueryFrom(s.db, dataScope)
}

func (s *DeployService) credentialVisibleQueryFrom(db *gorm.DB, dataScope *common.DataScopeReq) (*gorm.DB, error) {
	db = s.scoped(db.Model(&DeployCredentialRef{}))
	if dataScope == nil || dataScope.IsAdmin {
		return db, nil
	}
	if s.bizScopeReader == nil {
		return nil, errors.New("business.deploy.credential.business_scope_required")
	}
	ids, err := s.bizScopeReader.VisibleIDs(s.requestContext(), dataScope)
	if err != nil {
		return nil, err
	}
	if len(ids) == 0 {
		return db.Where("1 = 0"), nil
	}
	return db.Where("business_scope_id IN ?", ids), nil
}

func (s *DeployService) loadVisibleCredential(id uint64, dataScope *common.DataScopeReq) (*DeployCredentialRef, error) {
	var item DeployCredentialRef
	query, err := s.credentialVisibleQuery(dataScope)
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

// validateCredentialBusinessScope requires an owner scope the actor can operate.
// scope 0 is the platform/admin-owned credential (legacy rows included); only an
// administrator may create or move a credential into that global bucket, so a
// restricted role can never turn a secret into a shared one.
func (s *DeployService) validateCredentialBusinessScope(id uint64, dataScope *common.DataScopeReq) error {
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

// ListCredentials returns redacted credential metadata without secret material.
func (s *DeployService) ListCredentials(dataScope *common.DataScopeReq) ([]DeployCredentialResponse, error) {
	var items []DeployCredentialRef
	query, err := s.credentialVisibleQuery(dataScope)
	if err != nil {
		return nil, err
	}
	if err := query.Order("id DESC").Find(&items).Error; err != nil {
		return nil, err
	}
	result := make([]DeployCredentialResponse, 0, len(items))
	for i := range items {
		result = append(result, credentialResponse(&items[i]))
	}
	return result, nil
}

// CreateCredential encrypts and stores a deploy credential, returning metadata only.
func (s *DeployService) CreateCredential(req CreateDeployCredentialRequest, actor string, dataScope *common.DataScopeReq) (*DeployCredentialResponse, error) {
	if req.AuthMode != deployCredentialAuthModePassword && req.AuthMode != deployCredentialAuthModePrivateKey {
		return nil, errors.New("business.deploy.credential.auth_mode_invalid")
	}
	if err := s.validateCredentialBusinessScope(req.BusinessScopeID, dataScope); err != nil {
		return nil, err
	}
	secret, err := encryptDeployCredential(req.Secret)
	if err != nil {
		return nil, err
	}
	item := DeployCredentialRef{
		TenantID:        s.TenantOwnerID(),
		BusinessScopeID: req.BusinessScopeID, Name: strings.TrimSpace(req.Name), Username: strings.TrimSpace(req.Username), AuthMode: req.AuthMode, SecretEncrypted: secret, Version: 1, Status: bizScopeStatusActive, CreatedAt: time.Now(), UpdatedAt: time.Now()}
	if err := s.db.Create(&item).Error; err != nil {
		return nil, err
	}
	resp := credentialResponse(&item)
	return &resp, nil
}

// UpdateCredential changes deploy credential metadata or rotates its encrypted secret.
func (s *DeployService) UpdateCredential(id uint64, req UpdateDeployCredentialRequest, actor string, dataScope *common.DataScopeReq) (*DeployCredentialResponse, error) {
	var response *DeployCredentialResponse
	err := s.db.Transaction(func(tx *gorm.DB) error {
		item, err := s.lockVisibleCredentialForUpdate(tx, id, dataScope)
		if err != nil {
			return err
		}
		updates, err := s.buildCredentialUpdateMap(item, req, dataScope)
		if err != nil {
			return err
		}
		if err := tx.Model(&item).Updates(updates).Error; err != nil {
			return err
		}
		if err := tx.First(&item, id).Error; err != nil {
			return err
		}
		result := credentialResponse(&item)
		response = &result
		return nil
	})
	if err != nil {
		return nil, err
	}
	return response, nil
}

func (s *DeployService) lockVisibleCredentialForUpdate(tx *gorm.DB, id uint64, dataScope *common.DataScopeReq) (DeployCredentialRef, error) {
	query, err := s.credentialVisibleQueryFrom(tx, dataScope)
	if err != nil {
		return DeployCredentialRef{}, err
	}
	var item DeployCredentialRef
	if err := query.Clauses(clause.Locking{Strength: "UPDATE"}).First(&item, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return DeployCredentialRef{}, errors.New("business.deploy.credential.not_found")
		}
		return DeployCredentialRef{}, err
	}
	return item, nil
}

func (s *DeployService) buildCredentialUpdateMap(item DeployCredentialRef, req UpdateDeployCredentialRequest, dataScope *common.DataScopeReq) (map[string]any, error) {
	scopeChanged := req.BusinessScopeID != nil && *req.BusinessScopeID != item.BusinessScopeID
	if scopeChanged {
		if err := s.validateCredentialBusinessScope(*req.BusinessScopeID, dataScope); err != nil {
			return nil, err
		}
	}
	updates := map[string]any{"updated_at": time.Now()}
	identityChanged, err := applyCredentialIdentityUpdates(item, req, updates)
	if err != nil {
		return nil, err
	}
	lifecycleChanged, err := applyCredentialLifecycleUpdates(item, req, updates)
	if err != nil {
		return nil, err
	}
	if scopeChanged || identityChanged || lifecycleChanged {
		updates["version"] = gorm.Expr("version + 1")
	}
	return updates, nil
}

func applyCredentialIdentityUpdates(item DeployCredentialRef, req UpdateDeployCredentialRequest, updates map[string]any) (bool, error) {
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
		if *req.AuthMode != deployCredentialAuthModePassword && *req.AuthMode != deployCredentialAuthModePrivateKey {
			return false, errors.New("business.deploy.credential.auth_mode_invalid")
		}
		updates["auth_mode"] = *req.AuthMode
		if *req.AuthMode != item.AuthMode {
			versionChanged = true
		}
	}
	return versionChanged, nil
}

func applyCredentialLifecycleUpdates(item DeployCredentialRef, req UpdateDeployCredentialRequest, updates map[string]any) (bool, error) {
	versionChanged := false
	if req.Status != nil {
		if *req.Status != bizScopeStatusActive && *req.Status != deployCredentialStatusDisabled {
			return false, errors.New("business.deploy.credential.status_invalid")
		}
		updates["status"] = *req.Status
		if *req.Status != item.Status {
			versionChanged = true
		}
	}
	if req.Secret != nil && strings.TrimSpace(*req.Secret) != "" {
		encrypted, err := encryptDeployCredential(*req.Secret)
		if err != nil {
			return false, err
		}
		updates["secret_encrypted"] = encrypted
		versionChanged = true
	}
	return versionChanged, nil
}

// DeleteCredential removes a deploy credential reference by ID. A credential
// still referenced by any task is refused: tasks keep the immutable id/version
// that produced their execution snapshot, including after they finish.
func (s *DeployService) DeleteCredential(id uint64, dataScope *common.DataScopeReq) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		query, err := s.credentialVisibleQueryFrom(tx, dataScope)
		if err != nil {
			return err
		}
		var item DeployCredentialRef
		if err := query.Clauses(clause.Locking{Strength: "UPDATE"}).First(&item, id).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errors.New("business.deploy.credential.not_found")
			}
			return err
		}
		var used int64
		if err := s.scoped(tx.Model(&DeployTask{})).Where("credential_ref_id = ?", id).Count(&used).Error; err != nil {
			return err
		}
		if used > 0 {
			return errors.New("business.deploy.credential.in_use")
		}
		return tx.Delete(&item).Error
	})
}

func decryptDeployCredential(value string) (string, error) {
	version, encoded, ok := strings.Cut(value, ":")
	if !ok || version != "v1" {
		return "", errors.New("business.deploy.credential.malformed")
	}
	key, err := deployCredentialKey()
	if err != nil {
		return "", err
	}
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return "", errors.New("business.deploy.credential.malformed")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	if len(raw) < gcm.NonceSize() {
		return "", errors.New("business.deploy.credential.malformed")
	}
	plain, err := gcm.Open(nil, raw[:gcm.NonceSize()], raw[gcm.NonceSize():], nil)
	if err != nil {
		return "", errors.New("business.deploy.credential.tampered")
	}
	return string(plain), nil
}

func deployCredentialKey() ([]byte, error) {
	raw := strings.TrimSpace(os.Getenv(deployCredentialKeyEnv))
	if raw == "" {
		return nil, errors.New("business.deploy.credential.key_missing")
	}
	key, err := hex.DecodeString(raw)
	if err != nil || len(key) != 32 {
		return nil, errors.New("business.deploy.credential.key_invalid")
	}
	return key, nil
}

// resolveStartCredential resolves an SSH credential for a task that is already
// authorized. The credential must belong to the same business scope as the
// task, so an actor cannot start a task with another scope's secret by ID. A
// global (scope 0) credential is admin-owned and only a system/admin caller may
// use it.
func (s *DeployService) resolveStartCredential(req StartTaskRequest, task DeployTask, allowGlobal bool) (StartTaskRequest, uint64, error) {
	if req.CredentialRefID == 0 {
		return req, 0, errors.New("business.deploy.credential.required")
	}
	var ref DeployCredentialRef
	if err := s.scoped(s.db).First(&ref, req.CredentialRefID).Error; err != nil { // NOSONAR gosecurity:S3649 - primary-key lookup through a bound parameter
		return req, 0, errors.New("business.deploy.credential.not_found")
	}
	if !credentialMatchesTaskScope(ref, task, allowGlobal) {
		return req, 0, errors.New("business.deploy.credential.out_of_scope")
	}
	if ref.Status != bizScopeStatusActive {
		return req, 0, errors.New("business.deploy.credential.inactive")
	}
	secret, err := decryptDeployCredential(ref.SecretEncrypted)
	if err != nil {
		return req, 0, err
	}
	req.SSHUser, req.AuthMode = ref.Username, ref.AuthMode
	if ref.AuthMode == deployCredentialAuthModePrivateKey {
		req.SSHPrivateKey = secret
	} else {
		req.SSHPassword = secret
	}
	return req, ref.Version, nil
}

func credentialMatchesTaskScope(ref DeployCredentialRef, task DeployTask, allowGlobal bool) bool {
	if ref.BusinessScopeID == 0 {
		return allowGlobal
	}
	return ref.BusinessScopeID == task.BusinessScopeID
}

func validateCredentialReferenceRequest(req StartTaskRequest) error {
	if req.CredentialRefID == 0 {
		return errors.New("business.deploy.credential.required")
	}
	if strings.TrimSpace(req.SSHUser) != "" || strings.TrimSpace(req.SSHPassword) != "" || strings.TrimSpace(req.SSHPrivateKey) != "" || strings.TrimSpace(req.AuthMode) != "" {
		return errors.New("business.deploy.credential.inline_forbidden")
	}
	return nil
}

// ResolvedDeployCredential carries decrypted SSH material resolved from the
// deploy credential vault for one authorized consumer (e.g. CMDB collection).
type ResolvedDeployCredential struct {
	Username   string
	AuthMode   string
	Password   string
	PrivateKey string
}

// ResolveCredentialForHost loads and decrypts an active deploy credential visible
// in the caller's tenant and DataScope and compatible with hostBusinessScopeID.
func (s *DeployService) ResolveCredentialForHost(ctx context.Context, credentialID, hostBusinessScopeID uint64, dataScope *common.DataScopeReq) (ResolvedDeployCredential, error) {
	if s == nil || s.db == nil {
		return ResolvedDeployCredential{}, errors.New("database.not_initialized")
	}
	if credentialID == 0 {
		return ResolvedDeployCredential{}, errors.New("business.deploy.credential.required")
	}
	owner := s.WithTenantContext(tenantcontext.From(ctx))
	ref, err := owner.loadVisibleCredential(credentialID, dataScope)
	if err != nil {
		return ResolvedDeployCredential{}, err
	}
	if ref.BusinessScopeID != 0 && hostBusinessScopeID != 0 && ref.BusinessScopeID != hostBusinessScopeID {
		return ResolvedDeployCredential{}, errors.New("business.deploy.credential.out_of_scope")
	}
	if ref.Status != bizScopeStatusActive {
		return ResolvedDeployCredential{}, errors.New("business.deploy.credential.inactive")
	}
	secret, err := decryptDeployCredential(ref.SecretEncrypted)
	if err != nil {
		return ResolvedDeployCredential{}, err
	}
	resolved := ResolvedDeployCredential{
		Username: ref.Username,
		AuthMode: ref.AuthMode,
	}
	if ref.AuthMode == deployCredentialAuthModePrivateKey {
		resolved.PrivateKey = secret
	} else {
		resolved.Password = secret
	}
	return resolved, nil
}
