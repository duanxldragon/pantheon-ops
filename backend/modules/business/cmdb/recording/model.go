package recording

import (
	"time"
)

// Recording status values persisted on biz_cmdb_webshell_recording.
const (
	StatusRecording = "recording"
	StatusCompleted = "completed"
	StatusTruncated = "truncated"
)

const (
	maxRecordingBytes   = 2 << 20
	maxListedRecordings = 200
	recordingFormat     = "asciicast-v2"
)

// Recording stores one encrypted WebShell terminal recording. Content is
// AES-256-GCM encrypted at rest and never returned by list/detail endpoints.
type Recording struct {
	ID            uint64     `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID      uint64     `gorm:"column:tenant_id;not null;default:0;index:idx_cmdb_recording_tenant_time,priority:1" json:"-"`
	HostID        uint64     `gorm:"column:host_id;not null;index:idx_cmdb_recording_host" json:"hostId"`
	HostName      string     `gorm:"column:host_name;size:128;not null;default:''" json:"hostName"`
	SessionID     string     `gorm:"column:session_id;size:64;not null;uniqueIndex:uk_cmdb_recording_session" json:"sessionId"`
	Actor         string     `gorm:"column:actor;size:64;not null;default:''" json:"actor"`
	Status        string     `gorm:"column:status;size:16;not null;default:'recording'" json:"status"`
	Format        string     `gorm:"column:format;size:16;not null;default:'asciicast-v2'" json:"format"`
	Cols          int        `gorm:"column:cols;not null;default:80" json:"cols"`
	Rows          int        `gorm:"column:rows;not null;default:24" json:"rows"`
	EventCount    int        `gorm:"column:event_count;not null;default:0" json:"eventCount"`
	Bytes         int64      `gorm:"column:bytes;not null;default:0" json:"bytes"`
	ContentCipher string     `gorm:"column:content_cipher;type:longtext" json:"-"`
	StartedAt     time.Time  `gorm:"column:started_at;not null;index:idx_cmdb_recording_tenant_time,priority:2" json:"startedAt"`
	EndedAt       *time.Time `gorm:"column:ended_at" json:"endedAt,omitempty"`
	ExpiresAt     *time.Time `gorm:"column:expires_at;index:idx_cmdb_recording_expires" json:"expiresAt,omitempty"`
	CreatedAt     time.Time  `gorm:"not null" json:"createdAt"`
	UpdatedAt     time.Time  `gorm:"not null" json:"updatedAt"`
}

// TableName pins the recording table name.
func (Recording) TableName() string { return "biz_cmdb_webshell_recording" }

// Setting stores the tenant-scoped WebShell recording switch and retention
// policy. It is owned by CMDB and never goes through system settings.
type Setting struct {
	ID            uint64    `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID      uint64    `gorm:"column:tenant_id;not null;default:0;uniqueIndex:uk_cmdb_recording_setting_tenant" json:"-"`
	Enabled       bool      `gorm:"column:enabled;not null;default:false" json:"enabled"`
	RetentionDays int       `gorm:"column:retention_days;not null;default:30" json:"retentionDays"`
	UpdatedBy     string    `gorm:"column:updated_by;size:64;not null;default:''" json:"updatedBy"`
	UpdatedAt     time.Time `gorm:"not null" json:"updatedAt"`
}

// TableName pins the recording setting table name.
func (Setting) TableName() string { return "biz_cmdb_webshell_recording_setting" }
