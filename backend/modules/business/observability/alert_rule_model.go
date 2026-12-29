package observability

import (
	"time"

	"gorm.io/datatypes"
	"gorm.io/gorm"
)

// Structured alert resource bindings. A rule may pin one typed resource so
// events carry a stable reference instead of relying only on labels.
const (
	AlertResourceTypeService         = "service"
	AlertResourceTypeServiceInstance = "service_instance"
	AlertResourceTypeHost            = "host"
	AlertResourceTypePod             = "pod"
)

func isAlertResourceType(value string) bool {
	switch value {
	case AlertResourceTypeService, AlertResourceTypeServiceInstance, AlertResourceTypeHost, AlertResourceTypePod:
		return true
	default:
		return false
	}
}

// AlertRule represents an alert rule configuration.
type AlertRule struct {
	ID                   uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID             uint64         `gorm:"column:tenant_id;not null;default:0;index:uk_biz_observability_alert_rule_name,priority:1" json:"-"`
	DeptID               uint64         `gorm:"column:dept_id;index" json:"deptId"`
	Name                 string         `gorm:"size:128;not null;index:uk_biz_observability_alert_rule_name,unique,priority:2" json:"name"`
	DatasourceID         uint64         `gorm:"not null;index" json:"datasourceId"`
	Enabled              bool           `gorm:"default:true" json:"enabled"`
	Query                string         `gorm:"type:text;not null" json:"query"`         // PromQL query
	Interval             int            `gorm:"not null;default:60" json:"interval"`     // seconds
	ForDuration          int            `gorm:"not null;default:300" json:"forDuration"` // seconds (5 min default)
	Severity             string         `gorm:"size:32;not null" json:"severity"`        // critical, warning, info
	ResourceType         string         `gorm:"column:resource_type;size:32;not null;default:''" json:"resourceType"`
	ResourceID           uint64         `gorm:"column:resource_id;not null;default:0;index" json:"resourceId"`
	ResourceName         string         `gorm:"column:resource_name;size:191;not null;default:''" json:"resourceName"`
	GroupKey             string         `gorm:"column:group_key;size:191;not null;default:'';index" json:"groupKey"`
	Labels               datatypes.JSON `json:"labels"`
	Annotations          datatypes.JSON `json:"annotations"`
	NotificationChannels datatypes.JSON `json:"notificationChannels"`                            // array of channel IDs
	Status               string         `gorm:"size:32;not null;default:'active'" json:"status"` // active, paused, error
	LastEvaluation       *time.Time     `json:"lastEvaluation,omitempty"`
	LastFired            *time.Time     `json:"lastFired,omitempty"`
	FiredCount           int            `gorm:"default:0" json:"firedCount"`
	CreatedAt            time.Time      `json:"createdAt"`
	UpdatedAt            time.Time      `json:"updatedAt"`
	CreatedBy            string         `gorm:"size:64" json:"createdBy"`
	DeletedAt            gorm.DeletedAt `gorm:"index" json:"-"`
}

// TableName returns the biz_observability_alert_rule table name.
func (AlertRule) TableName() string {
	return "biz_observability_alert_rule"
}

// AlertRuleDTO for API requests
type AlertRuleDTO struct {
	Name                 string            `json:"name" binding:"required"`
	DatasourceID         uint64            `json:"datasourceId" binding:"required"`
	Enabled              bool              `json:"enabled"`
	Query                string            `json:"query" binding:"required"`
	Interval             int               `json:"interval" binding:"required,min=10"`
	ForDuration          int               `json:"forDuration" binding:"required,min=0"`
	Severity             string            `json:"severity" binding:"required,oneof=critical warning info"`
	ResourceType         string            `json:"resourceType"`
	ResourceID           uint64            `json:"resourceId"`
	ResourceName         string            `json:"resourceName"`
	GroupKey             string            `json:"groupKey"`
	Labels               map[string]string `json:"labels"`
	Annotations          map[string]string `json:"annotations"`
	NotificationChannels []uint64          `json:"notificationChannels"`
}

// AlertRuleResponse is the alert rule shape returned to clients.
type AlertRuleResponse struct {
	ID                   uint64            `json:"id"`
	DeptID               uint64            `json:"deptId"`
	Name                 string            `json:"name"`
	DatasourceID         uint64            `json:"datasourceId"`
	DatasourceName       string            `json:"datasourceName,omitempty"`
	Enabled              bool              `json:"enabled"`
	Query                string            `json:"query"`
	Interval             int               `json:"interval"`
	ForDuration          int               `json:"forDuration"`
	Severity             string            `json:"severity"`
	ResourceType         string            `json:"resourceType"`
	ResourceID           uint64            `json:"resourceId"`
	ResourceName         string            `json:"resourceName"`
	GroupKey             string            `json:"groupKey"`
	Labels               map[string]string `json:"labels"`
	Annotations          map[string]string `json:"annotations"`
	NotificationChannels []uint64          `json:"notificationChannels"`
	Status               string            `json:"status"`
	LastEvaluation       *time.Time        `json:"lastEvaluation,omitempty"`
	LastFired            *time.Time        `json:"lastFired,omitempty"`
	FiredCount           int               `json:"firedCount"`
	CreatedAt            time.Time         `json:"createdAt"`
	CreatedBy            string            `json:"createdBy"`
}

// AlertRuleListQuery filters and paginates alert rules.
type AlertRuleListQuery struct {
	Keyword      string `form:"keyword"`
	DatasourceID uint64 `form:"datasourceId"`
	Severity     string `form:"severity"`
	Status       string `form:"status"`
	Enabled      *bool  `form:"enabled"`
	Page         int    `form:"page"`
	PageSize     int    `form:"pageSize"`
}

// AlertRuleListResponse is the paged list of alert rules.
type AlertRuleListResponse struct {
	Items    []AlertRuleResponse `json:"items"`
	Total    int64               `json:"total"`
	Page     int                 `json:"page"`
	PageSize int                 `json:"pageSize"`
}

// AlertEvent represents a fired alert event.
type AlertEvent struct {
	ID              uint64         `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID        uint64         `gorm:"column:tenant_id;not null;default:0" json:"-"`
	DeptID          uint64         `gorm:"column:dept_id;index" json:"deptId"`
	RuleID          uint64         `gorm:"not null;index" json:"ruleId"`
	RuleName        string         `gorm:"size:128;not null" json:"ruleName"`
	Severity        string         `gorm:"size:32;not null" json:"severity"`
	Status          string         `gorm:"size:32;not null" json:"status"` // firing, acknowledged, silenced, resolved, closed
	ResourceType    string         `gorm:"column:resource_type;size:32;not null;default:''" json:"resourceType"`
	ResourceID      uint64         `gorm:"column:resource_id;not null;default:0;index" json:"resourceId"`
	ResourceName    string         `gorm:"column:resource_name;size:191;not null;default:''" json:"resourceName"`
	GroupKey        string         `gorm:"column:group_key;size:191;not null;default:'';index" json:"groupKey"`
	Value           float64        `json:"value"`
	Query           string         `gorm:"type:text" json:"query"`
	Labels          datatypes.JSON `json:"labels"`
	Annotations     datatypes.JSON `json:"annotations"`
	FiredAt         time.Time      `gorm:"not null;index" json:"firedAt"`
	AckBy           string         `gorm:"column:ack_by;size:64" json:"ackBy,omitempty"`
	AckAt           *time.Time     `gorm:"column:ack_at" json:"ackAt,omitempty"`
	SilencedUntil   *time.Time     `gorm:"column:silenced_until" json:"silencedUntil,omitempty"`
	DispositionNote string         `gorm:"column:disposition_note;type:text" json:"dispositionNote,omitempty"`
	ResolvedAt      *time.Time     `json:"resolvedAt,omitempty"`
	ClosedBy        string         `gorm:"column:closed_by;size:64" json:"closedBy,omitempty"`
	ClosedAt        *time.Time     `gorm:"column:closed_at" json:"closedAt,omitempty"`
	CreatedAt       time.Time      `json:"createdAt"`
	DeletedAt       gorm.DeletedAt `gorm:"index" json:"-"`
}

// TableName returns the biz_observability_alert_event table name.
func (AlertEvent) TableName() string {
	return "biz_observability_alert_event"
}

// AlertEventResponse is the fired-alert shape returned to clients.
type AlertEventResponse struct {
	ID              uint64            `json:"id"`
	DeptID          uint64            `json:"deptId"`
	RuleID          uint64            `json:"ruleId"`
	RuleName        string            `json:"ruleName"`
	Severity        string            `json:"severity"`
	Status          string            `json:"status"`
	ResourceType    string            `json:"resourceType"`
	ResourceID      uint64            `json:"resourceId"`
	ResourceName    string            `json:"resourceName"`
	GroupKey        string            `json:"groupKey"`
	Value           float64           `json:"value"`
	Query           string            `json:"query"`
	Labels          map[string]string `json:"labels"`
	Annotations     map[string]string `json:"annotations"`
	FiredAt         time.Time         `json:"firedAt"`
	AckBy           string            `json:"ackBy,omitempty"`
	AckAt           *time.Time        `json:"ackAt,omitempty"`
	SilencedUntil   *time.Time        `json:"silencedUntil,omitempty"`
	DispositionNote string            `json:"dispositionNote,omitempty"`
	ResolvedAt      *time.Time        `json:"resolvedAt,omitempty"`
	ClosedBy        string            `json:"closedBy,omitempty"`
	ClosedAt        *time.Time        `json:"closedAt,omitempty"`
	CreatedAt       time.Time         `json:"createdAt"`
}

// AlertEventDispositionRequest carries an optional note for ack/resolve actions.
type AlertEventDispositionRequest struct {
	Note string `json:"note"`
}

// AlertEventSilenceRequest carries duration and reason for silencing an alert event.
type AlertEventSilenceRequest struct {
	DurationMinutes int    `json:"durationMinutes"`
	Reason          string `json:"reason"`
}

// AlertEventListQuery filters and paginates alert events.
type AlertEventListQuery struct {
	RuleID       uint64 `form:"ruleId"`
	Severity     string `form:"severity"`
	Status       string `form:"status"`
	ResourceType string `form:"resourceType"`
	ResourceID   uint64 `form:"resourceId"`
	ResourceName string `form:"resourceName"`
	GroupKey     string `form:"groupKey"`
	Page         int    `form:"page"`
	PageSize     int    `form:"pageSize"`
}

// AlertEventListResponse is the paged list of alert events.
type AlertEventListResponse struct {
	Items    []AlertEventResponse `json:"items"`
	Total    int64                `json:"total"`
	Page     int                  `json:"page"`
	PageSize int                  `json:"pageSize"`
}
