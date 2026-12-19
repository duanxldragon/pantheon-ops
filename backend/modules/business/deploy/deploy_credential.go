package deploy

import (
	"context"
	"errors"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/credential"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"gorm.io/gorm"
)

const (
	deployCredentialKeyEnv             = credential.KeyEnv
	deployCredentialAuthModePassword   = credential.AuthModePassword
	deployCredentialAuthModePrivateKey = credential.AuthModePrivateKey
	deployCredentialStatusDisabled     = credential.StatusDisabled
)

func encryptDeployCredential(value string) (string, error) {
	return credential.EncryptSecret(value)
}

func decryptDeployCredential(value string) (string, error) {
	return credential.DecryptSecret(value)
}

func deployCredentialKey() ([]byte, error) {
	return credential.Key()
}

func (s *DeployService) credentialService() *credential.Service {
	if s.credentials != nil {
		return s.credentials
	}
	return credential.NewService(s.db, s.bizScopeReader).WithTenantContext(s.TenantCtx)
}

func credentialResponse(item credential.Credential) DeployCredentialResponse {
	return DeployCredentialResponse{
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

// ListCredentials returns redacted credential metadata without secret material.
func (s *DeployService) ListCredentials(dataScope *common.DataScopeReq) ([]DeployCredentialResponse, error) {
	items, err := s.credentialService().List(dataScope)
	if err != nil {
		return nil, err
	}
	result := make([]DeployCredentialResponse, 0, len(items))
	for _, item := range items {
		result = append(result, credentialResponse(item))
	}
	return result, nil
}

// CreateCredential encrypts and stores a credential, returning metadata only.
func (s *DeployService) CreateCredential(req CreateDeployCredentialRequest, actor string, dataScope *common.DataScopeReq) (*DeployCredentialResponse, error) {
	item, err := s.credentialService().Create(credential.CreateRequest{
		BusinessScopeID: req.BusinessScopeID,
		Name:            req.Name,
		Username:        req.Username,
		AuthMode:        req.AuthMode,
		Secret:          req.Secret,
	}, actor, dataScope)
	if err != nil {
		return nil, err
	}
	resp := credentialResponse(*item)
	return &resp, nil
}

// UpdateCredential changes credential metadata or rotates its encrypted secret.
func (s *DeployService) UpdateCredential(id uint64, req UpdateDeployCredentialRequest, actor string, dataScope *common.DataScopeReq) (*DeployCredentialResponse, error) {
	item, err := s.credentialService().Update(id, credential.UpdateRequest{
		BusinessScopeID: req.BusinessScopeID,
		Name:            req.Name,
		Username:        req.Username,
		AuthMode:        req.AuthMode,
		Secret:          req.Secret,
		Status:          req.Status,
	}, actor, dataScope)
	if err != nil {
		return nil, err
	}
	resp := credentialResponse(*item)
	return &resp, nil
}

// DeleteCredential removes a credential reference after checking that no
// deployment task still references it.
func (s *DeployService) DeleteCredential(id uint64, dataScope *common.DataScopeReq) error {
	return s.credentialService().Delete(id, dataScope, func(tx *gorm.DB, credentialID uint64) (int64, error) {
		var used int64
		err := s.scoped(tx.Model(&DeployTask{})).Where("credential_ref_id = ?", credentialID).Count(&used).Error
		return used, err
	})
}

// resolveStartCredential resolves an SSH credential for a task that is already
// authorized. The credential must belong to the same business scope as the
// task, so an actor cannot start a task with another scope's secret by ID.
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
	resolved, err := credential.DecryptResolved(&ref)
	if err != nil {
		return req, 0, err
	}
	req.SSHUser, req.AuthMode = resolved.Username, resolved.AuthMode
	if ref.AuthMode == deployCredentialAuthModePrivateKey {
		req.SSHPrivateKey = resolved.PrivateKey
	} else {
		req.SSHPassword = resolved.Password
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
// shared credential vault for one authorized consumer.
type ResolvedDeployCredential struct {
	Username   string
	AuthMode   string
	Password   string
	PrivateKey string
}

// ResolveCredentialForHost loads and decrypts an active credential visible in
// the caller's tenant and DataScope and compatible with hostBusinessScopeID.
func (s *DeployService) ResolveCredentialForHost(ctx context.Context, credentialID, hostBusinessScopeID uint64, dataScope *common.DataScopeReq) (ResolvedDeployCredential, error) {
	if s == nil || s.db == nil {
		return ResolvedDeployCredential{}, errors.New("database.not_initialized")
	}
	resolved, err := s.credentialService().ResolveHostCredential(ctx, credentialID, hostBusinessScopeID, dataScope)
	if err != nil {
		return ResolvedDeployCredential{}, err
	}
	return ResolvedDeployCredential{
		Username:   resolved.Username,
		AuthMode:   resolved.AuthMode,
		Password:   resolved.Password,
		PrivateKey: resolved.PrivateKey,
	}, nil
}
