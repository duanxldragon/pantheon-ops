package command

import "time"

// Execution stores metadata-only outcomes of single-host non-interactive
// command execution. It never stores command text, stdout, stderr, credentials,
// host addresses or private keys.
type Execution struct {
	ID          uint64    `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID    uint64    `gorm:"column:tenant_id;not null;default:0;index:idx_cmdb_command_exec_tenant_host_time,priority:1" json:"-"`
	HostID      uint64    `gorm:"column:host_id;not null;index:idx_cmdb_command_exec_tenant_host_time,priority:2" json:"hostId"`
	Actor       string    `gorm:"column:actor;size:64;not null;default:''" json:"actor"`
	Result      string    `gorm:"column:result;size:32;not null" json:"result"`
	ExitCode    int       `gorm:"column:exit_code;not null;default:0" json:"exitCode"`
	OutputBytes int64     `gorm:"column:output_bytes;not null;default:0" json:"outputBytes"`
	Truncated   bool      `gorm:"column:truncated;not null;default:false" json:"truncated"`
	DurationMs  int64     `gorm:"column:duration_ms;not null;default:0" json:"durationMs"`
	ErrorKey    string    `gorm:"column:error_key;size:128;not null;default:''" json:"errorKey"`
	OccurredAt  time.Time `gorm:"column:occurred_at;not null;index:idx_cmdb_command_exec_tenant_host_time,priority:3" json:"occurredAt"`
}

// TableName returns the command execution history table name.
func (Execution) TableName() string {
	return "biz_cmdb_host_command_execution"
}
