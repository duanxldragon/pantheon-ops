package inspection

import (
	"time"

	"gorm.io/datatypes"
)

// Check status constants stored in inspection snapshots.
const (
	CheckStatusPass    = "pass"
	CheckStatusWarn    = "warn"
	CheckStatusFail    = "fail"
	CheckStatusUnknown = "unknown"
)

// Check IDs for the fixed read-only Linux baseline profile.
const (
	CheckSystem  = "system"
	CheckLoad    = "load"
	CheckMemory  = "memory"
	CheckDisk    = "disk"
	CheckSystemd = "systemd"
)

// Run stores one metadata/snapshot inspection run for a host. It never stores
// credentials, host addresses, raw command output or arbitrary user scripts.
type Run struct {
	ID            uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID      uint64         `gorm:"column:tenant_id;not null;default:0;index:idx_cmdb_inspection_run_tenant_host_time,priority:1" json:"-"`
	HostID        uint64         `gorm:"column:host_id;not null;index:idx_cmdb_inspection_run_tenant_host_time,priority:2" json:"hostId"`
	Actor         string         `gorm:"column:actor;size:64;not null;default:''" json:"actor"`
	Profile       string         `gorm:"column:profile;size:64;not null;default:''" json:"profile"`
	Result        string         `gorm:"column:result;size:32;not null" json:"result"`
	OverallStatus string         `gorm:"column:overall_status;size:16;not null;default:''" json:"overallStatus"`
	ErrorKey      string         `gorm:"column:error_key;size:128;not null;default:''" json:"errorKey"`
	CheckCount    int            `gorm:"column:check_count;not null;default:0" json:"checkCount"`
	PassCount     int            `gorm:"column:pass_count;not null;default:0" json:"passCount"`
	WarnCount     int            `gorm:"column:warn_count;not null;default:0" json:"warnCount"`
	FailCount     int            `gorm:"column:fail_count;not null;default:0" json:"failCount"`
	UnknownCount  int            `gorm:"column:unknown_count;not null;default:0" json:"unknownCount"`
	DurationMs    int64          `gorm:"column:duration_ms;not null;default:0" json:"durationMs"`
	Checks        datatypes.JSON `gorm:"type:json" json:"checks"`
	OccurredAt    time.Time      `gorm:"column:occurred_at;not null;index:idx_cmdb_inspection_run_tenant_host_time,priority:3" json:"occurredAt"`
}

// TableName returns the host inspection run table name.
func (Run) TableName() string {
	return "biz_cmdb_host_inspection_run"
}
