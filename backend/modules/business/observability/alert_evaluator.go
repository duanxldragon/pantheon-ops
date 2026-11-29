package observability

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"strconv"
	"sync"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
)

// alertEvaluatorScope skips per-user data scope for background evaluation: the
// rule and its datasource are already pinned to one tenant, and no request scope
// exists on a ticker goroutine.
var alertEvaluatorScope = &common.DataScopeReq{IsAdmin: true}

// AlertEvaluator evaluates alert rules periodically.
type AlertEvaluator struct {
	db                  *gorm.DB
	datasourceService   *DatasourceService
	alertRuleService    *AlertRuleService
	notificationService *NotificationService
	evaluators          map[uint64]*ruleEvaluator
	mu                  sync.RWMutex
	stopCh              chan struct{}
	stopOnce            sync.Once
}

type ruleEvaluator struct {
	rule   *AlertRule
	ds     *DatasourceService
	rules  *AlertRuleService
	notes  *NotificationService
	ticker *time.Ticker
	state  *alertState
	stopCh chan struct{}
}

type alertState struct {
	firing        bool
	notified      bool
	firingSince   time.Time
	lastValue     float64
	consecutiveOK int
}

// NewAlertEvaluator creates a new AlertEvaluator.
func NewAlertEvaluator(db *gorm.DB, datasourceService *DatasourceService, alertRuleService *AlertRuleService, notificationService *NotificationService) *AlertEvaluator {
	return &AlertEvaluator{
		db:                  db,
		datasourceService:   datasourceService,
		alertRuleService:    alertRuleService,
		notificationService: notificationService,
		evaluators:          make(map[uint64]*ruleEvaluator),
		stopCh:              make(chan struct{}),
	}
}

// Start begins evaluating all enabled alert rules.
func (e *AlertEvaluator) Start(ctx context.Context) {
	// Load all enabled rules
	var rules []AlertRule
	if err := e.db.Where("enabled = ?", true).Find(&rules).Error; err != nil {
		return
	}

	// Start evaluator for each rule
	for _, rule := range rules {
		e.AddRule(&rule)
	}

	// Watch for context cancellation
	go func() {
		<-ctx.Done()
		e.Stop()
	}()
}

// Stop stops all rule evaluators.
func (e *AlertEvaluator) Stop() {
	e.stopOnce.Do(func() {
		close(e.stopCh)
		e.mu.Lock()
		defer e.mu.Unlock()
		for _, ev := range e.evaluators {
			ev.ticker.Stop()
			close(ev.stopCh)
		}
		e.evaluators = make(map[uint64]*ruleEvaluator)
	})
}

// AddRule starts evaluating a new rule, bound to the tenant recorded on the row.
func (e *AlertEvaluator) AddRule(rule *AlertRule) {
	if rule == nil || !rule.Enabled || rule.Interval <= 0 {
		return
	}
	tc := &tenant.Context{TenantID: rule.TenantID, Mode: tenant.ModeCompat, ResolvedBy: tenant.ResolvedByCompatFallback}
	if rule.TenantID != tenant.PlatformGlobalTenantID {
		tc.Mode = tenant.ModeMulti
		tc.ResolvedBy = tenant.ResolvedBySubject
	}
	ds, err := e.datasourceService.WithTenantContext(tc)
	if err != nil {
		return
	}
	rules, err := e.alertRuleService.WithTenantContext(tc)
	if err != nil {
		return
	}
	notes, err := e.notificationService.WithTenantContext(tc)
	if err != nil {
		return
	}
	if _, err := ds.GetByID(rule.DatasourceID, alertEvaluatorScope); err != nil {
		return
	}

	e.mu.Lock()
	defer e.mu.Unlock()

	// Stop existing evaluator if any
	if existing, ok := e.evaluators[rule.ID]; ok {
		existing.ticker.Stop()
		close(existing.stopCh)
	}

	// Create new evaluator
	ev := &ruleEvaluator{
		rule:   rule,
		ds:     ds,
		rules:  rules,
		notes:  notes,
		ticker: time.NewTicker(time.Duration(rule.Interval) * time.Second),
		state:  &alertState{},
		stopCh: make(chan struct{}),
	}

	e.evaluators[rule.ID] = ev

	// Start evaluation loop
	go e.evaluateLoop(ev)
}

// RemoveRule stops evaluating a rule.
func (e *AlertEvaluator) RemoveRule(ruleID uint64) {
	e.mu.Lock()
	defer e.mu.Unlock()

	if ev, ok := e.evaluators[ruleID]; ok {
		ev.ticker.Stop()
		close(ev.stopCh)
		delete(e.evaluators, ruleID)
	}
}

func (e *AlertEvaluator) evaluateLoop(ev *ruleEvaluator) {
	for {
		select {
		case <-ev.ticker.C:
			e.evaluateRule(ev)
		case <-ev.stopCh:
			return
		case <-e.stopCh:
			return
		}
	}
}

func (e *AlertEvaluator) evaluateRule(ev *ruleEvaluator) {
	rule := ev.rule

	// Get datasource inside the rule's tenant
	ds, err := ev.ds.GetByID(rule.DatasourceID, alertEvaluatorScope)
	if err != nil {
		return
	}

	// Execute query
	value, err := e.executeQuery(ev.ds, ds, rule.Query)
	if err != nil {
		// Update rule status to error
		_ = e.db.Model(rule).Update("status", "error").Error
		return
	}

	// Update rule status to active
	_ = e.db.Model(rule).Updates(map[string]interface{}{
		"status":          "active",
		"last_evaluation": time.Now(),
	}).Error

	// PromQL semantics: a non-zero instant-vector value means the condition holds.
	shouldFire := value > 0

	if shouldFire {
		if !ev.state.firing {
			// Start firing state
			ev.state.firing = true
			ev.state.firingSince = time.Now()
			ev.state.consecutiveOK = 0
			ev.state.notified = false
		}

		// Check if fire duration threshold met
		firingDuration := time.Since(ev.state.firingSince)
		if firingDuration >= time.Duration(rule.ForDuration)*time.Second && !ev.state.notified {
			ev.state.notified = true
			_ = ev.rules.RecordEvent(rule.ID, value, "firing")
			e.sendNotifications(ev, value, "firing")
		}
	} else {
		if ev.state.firing {
			// Alert resolved
			_ = ev.rules.RecordEvent(rule.ID, 0, "resolved")
			e.sendNotifications(ev, 0, "resolved")
			ev.state.firing = false
			ev.state.consecutiveOK = 0
			ev.state.notified = false
		}
	}

	ev.state.lastValue = value
}

// sendNotifications delivers an alert event to every channel bound to the rule.
// Delivery is best-effort: a failing channel must not break the evaluator loop.
func (e *AlertEvaluator) sendNotifications(ev *ruleEvaluator, value float64, status string) {
	rule := ev.rule
	if ev.notes == nil {
		return
	}
	var channelIDs []uint64
	_ = json.Unmarshal(rule.NotificationChannels, &channelIDs)
	message := map[string]interface{}{
		"rule":     rule.Name,
		"severity": rule.Severity,
		"status":   status,
		"value":    value,
		"query":    rule.Query,
	}
	for _, channelID := range channelIDs {
		if err := ev.notes.SendNotification(channelID, 0, rule.ID, rule.Name, rule.Severity, message); err != nil {
			// Best-effort: record the failure without stopping the loop.
			_ = e.db.Model(rule).Update("status", "error").Error
		}
	}
}

func (e *AlertEvaluator) executeQuery(svc *DatasourceService, ds *DatasourceResponse, query string) (float64, error) {
	if ds == nil {
		return 0, ErrWorkspaceDenied
	}
	result, err := svc.Query(ds.ID, query, alertEvaluatorScope)
	if err != nil {
		return 0, errors.New("observability.datasource_query_failed")
	}
	data, ok := result["data"].(map[string]interface{})
	if !ok {
		return 0, nil
	}
	rows, ok := data["result"].([]interface{})
	if !ok || len(rows) == 0 {
		return 0, nil
	}
	row, ok := rows[0].(map[string]interface{})
	if !ok {
		return 0, nil
	}
	values, ok := row["value"].([]interface{})
	if !ok || len(values) < 2 {
		return 0, nil
	}
	text, ok := values[1].(string)
	if !ok {
		return 0, nil
	}
	value, err := strconv.ParseFloat(text, 64)
	if err != nil || math.IsInf(value, 0) || math.IsNaN(value) {
		return 0, errors.New("observability.datasource_query_failed")
	}
	return value, nil
}
