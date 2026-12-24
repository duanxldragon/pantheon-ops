package script

import (
	"time"

	"gorm.io/datatypes"
)

// Script kinds and statuses stored in the marketplace table.
const (
	KindCommand    = "command"
	KindInspection = "inspection"
	StatusActive   = "active"
	StatusDisabled = "disabled"
)

// Script is one marketplace script definition. Built-in scripts use
// tenant_id=0 and are immutable; tenant scripts use the owning tenant ID.
type Script struct {
	ID             uint64         `gorm:"primaryKey" json:"id"`
	TenantID       uint64         `gorm:"not null;default:0;uniqueIndex:uk_cmdb_script_tenant_key,priority:1;index:idx_cmdb_script_tenant_kind_status,priority:1" json:"tenantId"`
	Key            string         `gorm:"column:key;size:64;not null;uniqueIndex:uk_cmdb_script_tenant_key,priority:2" json:"key"`
	Name           string         `gorm:"size:100;not null" json:"name"`
	Description    string         `gorm:"size:500;not null;default:''" json:"description"`
	Kind           string         `gorm:"size:16;not null;index:idx_cmdb_script_tenant_kind_status,priority:2" json:"kind"`
	IsBuiltin      bool           `gorm:"column:is_builtin;not null;default:false" json:"builtin"`
	Body           string         `gorm:"type:text;not null" json:"body"`
	Parameters     datatypes.JSON `gorm:"type:json" json:"parameters"`
	Checks         datatypes.JSON `gorm:"type:json" json:"checks"`
	TimeoutSeconds int            `gorm:"not null;default:30" json:"timeoutSeconds"`
	Status         string         `gorm:"size:16;not null;default:'active';index:idx_cmdb_script_tenant_kind_status,priority:3" json:"status"`
	Version        int            `gorm:"not null;default:1" json:"version"`
	CreatedBy      string         `gorm:"size:64;not null;default:''" json:"createdBy"`
	UpdatedBy      string         `gorm:"size:64;not null;default:''" json:"updatedBy"`
	CreatedAt      time.Time      `gorm:"not null" json:"createdAt"`
	UpdatedAt      time.Time      `gorm:"not null" json:"updatedAt"`
}

// TableName pins the marketplace table name.
func (Script) TableName() string {
	return "biz_cmdb_script"
}
