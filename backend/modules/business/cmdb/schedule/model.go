package schedule

import (
	"time"

	"gorm.io/datatypes"
)

// Trigger sources and run states persisted for scheduled executions.
const (
	TriggerCron   = "cron"
	TriggerManual = "manual"

	StatusRunning   = "running"
	StatusSuccess   = "success"
	StatusPartial   = "partial"
	StatusFailed    = "failed"
	StatusCancelled = "cancelled"
	StatusTimeout   = "timeout"
)

const (
	maxJobNameRunes        = 100
	maxJobDescriptionRunes = 500
	maxCronExprBytes       = 128
	maxTimezoneBytes       = 64
	maxScheduleHosts       = 20
	maxScheduleParamsBytes = 16 << 10
	maxRetainedRuns        = 50
	maxListedJobs          = 200
	defaultListedRuns      = 20
	maxListedRuns          = 100
	workerConcurrency      = 2
	maxJobDuration         = 10 * time.Minute
	maxJobRunRequest       = 11 * time.Minute
)

// Job stores one tenant-scoped scheduled script task and its scheduling state.
// Parameter values are task configuration; rendered commands, outputs,
// credentials and host addresses are never stored here.
type Job struct {
	ID             uint64         `gorm:"primaryKey;autoIncrement"`
	TenantID       uint64         `gorm:"not null;default:0;uniqueIndex:uk_cmdb_schedule_job_tenant_name,priority:1;index:idx_cmdb_schedule_job_tenant_enabled,priority:1"`
	Name           string         `gorm:"size:100;not null;uniqueIndex:uk_cmdb_schedule_job_tenant_name,priority:2"`
	Description    string         `gorm:"size:500;not null;default:''"`
	ScriptID       uint64         `gorm:"not null;index:idx_cmdb_schedule_job_script"`
	ScriptKey      string         `gorm:"size:64;not null;default:''"`
	ScriptName     string         `gorm:"size:100;not null;default:''"`
	ScriptKind     string         `gorm:"size:16;not null"`
	ScriptBuiltin  bool           `gorm:"column:script_builtin;not null;default:false"`
	CronExpr       string         `gorm:"column:cron_expr;size:128;not null"`
	Timezone       string         `gorm:"size:64;not null;default:'UTC'"`
	HostIDs        datatypes.JSON `gorm:"column:host_ids;type:json"`
	Params         datatypes.JSON `gorm:"type:json"`
	Enabled        bool           `gorm:"not null;default:false;index:idx_cmdb_schedule_job_due,priority:1;index:idx_cmdb_schedule_job_tenant_enabled,priority:2"`
	NextFireAt     *time.Time     `gorm:"column:next_fire_at;index:idx_cmdb_schedule_job_due,priority:2"`
	LastRunAt      *time.Time     `gorm:"column:last_run_at"`
	LastRunID      uint64         `gorm:"column:last_run_id;not null;default:0"`
	LastRunStatus  string         `gorm:"column:last_run_status;size:16;not null;default:''"`
	LastErrorKey   string         `gorm:"column:last_error_key;size:128;not null;default:''"`
	LastDurationMs int64          `gorm:"column:last_duration_ms;not null;default:0"`
	CreatedBy      string         `gorm:"size:64;not null;default:''"`
	UpdatedBy      string         `gorm:"size:64;not null;default:''"`
	CreatedAt      time.Time      `gorm:"not null"`
	UpdatedAt      time.Time      `gorm:"not null"`
}

// TableName pins the schedule job table name.
func (Job) TableName() string { return "biz_cmdb_schedule_job" }

// Run stores one metadata-only scheduled execution (including partial results
// per host). It never stores stdout/stderr, rendered commands or parameter
// runtime values.
type Run struct {
	ID            uint64         `gorm:"primaryKey;autoIncrement"`
	TenantID      uint64         `gorm:"not null;default:0;index:idx_cmdb_schedule_run_tenant_job_time,priority:1"`
	JobID         uint64         `gorm:"not null;uniqueIndex:uk_cmdb_schedule_run_fire,priority:1;index:idx_cmdb_schedule_run_tenant_job_time,priority:2"`
	TriggerSource string         `gorm:"size:16;not null;default:'cron'"`
	FireInstance  string         `gorm:"size:128;not null;uniqueIndex:uk_cmdb_schedule_run_fire,priority:2"`
	ScheduledFor  *time.Time     `gorm:"column:scheduled_for"`
	Status        string         `gorm:"size:16;not null;default:'running';index:idx_cmdb_schedule_run_status"`
	HostCount     int            `gorm:"not null;default:0"`
	SuccessCount  int            `gorm:"not null;default:0"`
	FailedCount   int            `gorm:"not null;default:0"`
	ErrorKey      string         `gorm:"size:128;not null;default:''"`
	DurationMs    int64          `gorm:"not null;default:0"`
	OperatorID    uint64         `gorm:"not null;default:0"`
	HostResults   datatypes.JSON `gorm:"column:host_results;type:json"`
	StartedAt     time.Time      `gorm:"not null;index:idx_cmdb_schedule_run_tenant_job_time,priority:3"`
	FinishedAt    *time.Time     `gorm:"column:finished_at"`
}

// TableName pins the schedule run table name.
func (Run) TableName() string { return "biz_cmdb_schedule_run" }

// Lease is the cross-instance single-flight row for one schedule job. The
// monotonically increasing LeaseVersion is the fencing token for renew/release
// and last-run updates.
type Lease struct {
	ID            uint64     `gorm:"primaryKey;autoIncrement"`
	JobID         uint64     `gorm:"not null;uniqueIndex:uk_cmdb_schedule_lease_job"`
	Holder        string     `gorm:"size:64;not null;default:''"`
	LeaseExpireAt *time.Time `gorm:"column:lease_expire_at;index:idx_cmdb_schedule_lease_expire"`
	LeaseVersion  uint64     `gorm:"not null;default:0"`
	RenewedAt     *time.Time `gorm:"column:renewed_at"`
	CreatedAt     time.Time  `gorm:"not null"`
	UpdatedAt     time.Time  `gorm:"not null"`
}

// TableName pins the schedule lease table name.
func (Lease) TableName() string { return "biz_cmdb_schedule_lease" }
