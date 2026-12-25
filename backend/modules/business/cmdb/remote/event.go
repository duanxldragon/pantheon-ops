// Package remote owns CMDB remote-access audit records (metadata only) shared
// by the WebShell and host file manager business services.
package remote

import (
	"context"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
)

// Event stores metadata for one remote-access action. It never stores
// credentials, private keys, terminal output, file content or addresses.
type Event struct {
	ID         uint64    `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID   uint64    `gorm:"column:tenant_id;not null;default:0;index:idx_cmdb_remote_event_tenant_host_time,priority:1" json:"-"`
	HostID     uint64    `gorm:"column:host_id;not null;index:idx_cmdb_remote_event_tenant_host_time,priority:2" json:"hostId"`
	Actor      string    `gorm:"column:actor;size:64;not null;default:''" json:"actor"`
	SessionID  string    `gorm:"column:session_id;size:64;not null;default:'';index" json:"sessionId"`
	Kind       string    `gorm:"column:kind;size:64;not null" json:"kind"`
	Operation  string    `gorm:"column:operation;size:64;not null;default:''" json:"operation"`
	Path       string    `gorm:"column:path;size:512;not null;default:''" json:"path"`
	TargetPath string    `gorm:"column:target_path;size:512;not null;default:''" json:"targetPath"`
	Result     string    `gorm:"column:result;size:32;not null" json:"result"`
	ErrorKey   string    `gorm:"column:error_key;size:128;not null;default:''" json:"errorKey"`
	Bytes      int64     `gorm:"column:bytes;not null;default:0" json:"bytes"`
	DurationMs int64     `gorm:"column:duration_ms;not null;default:0" json:"durationMs"`
	OccurredAt time.Time `gorm:"column:occurred_at;not null;index:idx_cmdb_remote_event_tenant_host_time,priority:3" json:"occurredAt"`
}

// TableName returns the CMDB remote event table name.
func (Event) TableName() string {
	return "biz_cmdb_host_remote_event"
}

// Recorder persists metadata-only remote access events.
type Recorder struct {
	db *gorm.DB
}

// NewRecorder creates a metadata event recorder over the CMDB database.
func NewRecorder(db *gorm.DB) *Recorder {
	return &Recorder{db: db}
}

// Migrate ensures the remote event table exists for tests and AutoMigrate
// deployments; production schema changes also ship the versioned SQL pair.
func (r *Recorder) Migrate() error {
	if r == nil || r.db == nil {
		return nil
	}
	return r.db.AutoMigrate(&Event{})
}

// Record stores one remote event. It is best-effort and never blocks or fails
// the caller's operation; errors are intentionally not logged with event data.
func (r *Recorder) Record(ctx context.Context, event remoteaccess.Event) {
	if r == nil || r.db == nil {
		return
	}
	tenantID := event.TenantID
	if tenantID == 0 {
		tenantID = tenant.OwnerTenantID(tenantcontext.From(ctx))
	}
	occurredAt := event.OccurredAt
	if occurredAt.IsZero() {
		occurredAt = time.Now()
	}
	row := Event{
		TenantID:   tenantID,
		HostID:     event.HostID,
		Actor:      trim64(event.Actor),
		SessionID:  trim64(event.SessionID),
		Kind:       trim64(event.Kind),
		Operation:  trim64(event.Operation),
		Path:       trimBytes(event.Path, 512),
		TargetPath: trimBytes(event.TargetPath, 512),
		Result:     trim64(event.Result),
		ErrorKey:   trimBytes(event.ErrorKey, 128),
		Bytes:      event.Bytes,
		DurationMs: event.DurationMs,
		OccurredAt: occurredAt,
	}
	if ctx == nil {
		ctx = context.Background()
	}
	// Event writes must not be dropped because the request context was
	// canceled by a disconnect/timeout; preserve tenant values and bound the
	// persistence attempt.
	writeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	_ = r.db.WithContext(writeCtx).Create(&row).Error
}

func trim64(value string) string {
	return trimBytes(value, 64)
}

func trimBytes(value string, limit int) string {
	value = strings.TrimSpace(value)
	if len(value) <= limit {
		return value
	}
	return value[:limit]
}
