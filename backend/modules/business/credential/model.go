package credential

import (
	"time"

	"gorm.io/gorm"
)

// Ref is the shared encrypted credential reference owned by the
// independent business/credential infrastructure. The legacy table name is
// retained for database compatibility with existing deployments and Deploy
// task snapshots.
type Ref struct {
	ID              uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64         `gorm:"column:tenant_id;not null;default:0;uniqueIndex:uk_deploy_credential_name_deleted,priority:1" json:"-"`
	BusinessScopeID uint64         `gorm:"column:business_scope_id;index" json:"businessScopeId"`
	Name            string         `gorm:"size:128;not null;uniqueIndex:uk_deploy_credential_name_deleted,priority:2" json:"name"`
	Username        string         `gorm:"size:128;not null" json:"username"`
	AuthMode        string         `gorm:"size:32;not null" json:"authMode"`
	SecretEncrypted string         `gorm:"type:text;not null" json:"-"`
	Version         uint64         `gorm:"not null;default:1" json:"version"`
	Status          string         `gorm:"size:32;not null;default:active" json:"status"`
	CreatedAt       time.Time      `json:"createdAt"`
	UpdatedAt       time.Time      `json:"updatedAt"`
	DeletedAt       gorm.DeletedAt `gorm:"index:uk_deploy_credential_name_deleted,priority:3" json:"-"`
}

// TableName keeps the legacy deploy-prefixed table so existing rows stay
// readable during the infrastructure extraction.
func (Ref) TableName() string { return "biz_deploy_credential_ref" }

// Credential is the redacted metadata view returned by the vault service.
type Credential struct {
	ID              uint64
	BusinessScopeID uint64
	Name            string
	Username        string
	AuthMode        string
	Version         uint64
	Status          string
	CreatedAt       time.Time
	UpdatedAt       time.Time
}

// CreateRequest is the vault-level credential creation payload.
type CreateRequest struct {
	BusinessScopeID uint64
	Name            string
	Username        string
	AuthMode        string
	Secret          string
}

// UpdateRequest is the vault-level credential update payload.
type UpdateRequest struct {
	BusinessScopeID *uint64
	Name            *string
	Username        *string
	AuthMode        *string
	Secret          *string
	Status          *string
}

// ResolvedCredential holds decrypted SSH material for one authorized caller.
type ResolvedCredential struct {
	Username   string
	AuthMode   string
	Password   string
	PrivateKey string
}
