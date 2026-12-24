package agent

import (
	"time"
)

// Agent lifecycle statuses persisted on biz_cmdb_agent.
const (
	StatusActive   = "active"
	StatusDisabled = "disabled"
)

const (
	maxAgentNameRunes      = 100
	maxAgentVersionBytes   = 64
	maxAgentHostnameBytes  = 128
	maxAgentOSBytes        = 32
	maxAgentOSVersionBytes = 128
	maxAgentReportComps    = 100
	maxListedAgents        = 200
	agentTokenPrefix       = "pantheon_ca_"
)

// Agent stores one tenant-scoped host agent binding and token digest. The
// plaintext token is never persisted or echoed after creation/rotation.
type Agent struct {
	ID           uint64     `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID     uint64     `gorm:"column:tenant_id;not null;default:0;uniqueIndex:uk_cmdb_agent_tenant_name,priority:1;uniqueIndex:uk_cmdb_agent_tenant_host,priority:1;index:idx_cmdb_agent_tenant_status,priority:1" json:"-"`
	Name         string     `gorm:"size:100;not null;uniqueIndex:uk_cmdb_agent_tenant_name,priority:2" json:"name"`
	HostID       uint64     `gorm:"column:host_id;not null;uniqueIndex:uk_cmdb_agent_tenant_host,priority:2" json:"hostId"`
	TokenHash    string     `gorm:"column:token_hash;size:64;not null;uniqueIndex:uk_cmdb_agent_token_hash" json:"-"`
	TokenHint    string     `gorm:"column:token_hint;size:32;not null;default:''" json:"tokenHint"`
	Status       string     `gorm:"size:16;not null;default:'active';index:idx_cmdb_agent_tenant_status,priority:2" json:"status"`
	LastReportAt *time.Time `gorm:"column:last_report_at" json:"lastReportAt,omitempty"`
	LastAgentVer string     `gorm:"column:last_agent_version;size:64;not null;default:''" json:"lastAgentVersion"`
	ReportCount  uint64     `gorm:"column:report_count;not null;default:0" json:"reportCount"`
	CreatedBy    string     `gorm:"column:created_by;size:64;not null;default:''" json:"createdBy"`
	UpdatedBy    string     `gorm:"column:updated_by;size:64;not null;default:''" json:"updatedBy"`
	CreatedAt    time.Time  `gorm:"not null" json:"createdAt"`
	UpdatedAt    time.Time  `gorm:"not null" json:"updatedAt"`
}

// TableName pins the agent table name.
func (Agent) TableName() string { return "biz_cmdb_agent" }
