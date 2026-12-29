package observability

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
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
	stopped             bool
	started             bool
	wg                  sync.WaitGroup
	holderID            string
	leaseKey            string
	leaseTTL            time.Duration
	renewInterval       time.Duration
	leaderMode          atomic.Bool
	isLeader            atomic.Bool
	loopDone            chan struct{}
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
		holderID:            defaultEvaluatorHolderID(),
		leaseKey:            alertEvaluatorLeaseKey,
		loopDone:            make(chan struct{}),
	}
}

// Start begins leader election and evaluates all enabled alert rules only on
// the elected replica. Multiple replicas share one MySQL lease row so one rule
// firing episode produces exactly one event/notification in the cluster.
func (e *AlertEvaluator) Start(ctx context.Context) {
	if e == nil {
		return
	}
	if ctx == nil {
		ctx = context.Background()
	}
	e.mu.Lock()
	if e.stopped || e.started {
		e.mu.Unlock()
		return
	}
	e.started = true
	e.leaderMode.Store(true)
	e.mu.Unlock()
	go e.leaderLoop(ctx)
}

// Stop stops all rule evaluators and releases the leader lease.
func (e *AlertEvaluator) Stop() {
	if e == nil {
		return
	}
	e.stopOnce.Do(func() {
		e.mu.Lock()
		e.stopped = true
		started := e.started
		e.mu.Unlock()
		close(e.stopCh)
		e.stopRuleEvaluators()
		if started {
			<-e.loopDone
		}
		e.releaseLease()
		// Wait until every evaluation loop, including an in-flight rule
		// evaluation, has returned before reporting the task stopped.
		e.wg.Wait()
	})
}

// AddRule starts evaluating a new rule on the leader, bound to the tenant
// recorded on the row. Followers ignore local adds and reload from the database
// when they acquire leadership.
func (e *AlertEvaluator) AddRule(rule *AlertRule) {
	if e.leaderMode.Load() && !e.isLeader.Load() {
		return
	}
	e.addRule(rule)
}

func (e *AlertEvaluator) addRule(rule *AlertRule) {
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
	if e.stopped {
		return
	}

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
	e.wg.Add(1)
	go func() {
		defer e.wg.Done()
		e.evaluateLoop(ev)
	}()
}

// RemoveRule stops evaluating a rule on the leader. Followers reload from the
// database on their next leadership acquisition.
func (e *AlertEvaluator) RemoveRule(ruleID uint64) {
	if e.leaderMode.Load() && !e.isLeader.Load() {
		return
	}
	e.removeRule(ruleID)
}

func (e *AlertEvaluator) removeRule(ruleID uint64) {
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
	if e.leaderMode.Load() && !e.isLeader.Load() {
		return
	}
	rule := ev.rule

	// Get datasource inside the rule's tenant
	ds, err := ev.ds.GetByID(rule.DatasourceID, alertEvaluatorScope)
	if err != nil {
		return
	}

	// Execute query across all returned time series.
	seriesValues, err := e.executeQuerySeries(ev.ds, ds, rule.Query)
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

	shouldFire, value := evaluateAlertSeries(rule, seriesValues)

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
			eventID, _ := ev.rules.RecordEventReturningID(rule.ID, value, "firing")
			e.sendNotifications(ev, eventID, value, "firing")
		}
	} else {
		if ev.state.firing {
			// Only emit a resolved event/notification when the alert actually
			// crossed ForDuration and notified operators.
			if ev.state.notified {
				eventID, _ := ev.rules.RecordEventReturningID(rule.ID, value, "resolved")
				e.sendNotifications(ev, eventID, value, "resolved")
			}
			ev.state.firing = false
			ev.state.consecutiveOK = 0
			ev.state.notified = false
		}
	}

	ev.state.lastValue = value
}

// sendNotifications delivers an alert event to every channel bound to the rule.
// Delivery is best-effort: a failing channel must not break the evaluator loop.
func (e *AlertEvaluator) sendNotifications(ev *ruleEvaluator, eventID uint64, value float64, status string) {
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
		if err := ev.notes.SendNotification(channelID, eventID, rule.ID, rule.Name, rule.Severity, message); err != nil {
			// Best-effort: record the failure without stopping the loop.
			_ = e.db.Model(rule).Update("status", "error").Error
		}
	}
}

func (e *AlertEvaluator) executeQuery(svc *DatasourceService, ds *DatasourceResponse, query string) (float64, error) {
	values, err := e.executeQuerySeries(svc, ds, query)
	if err != nil || len(values) == 0 {
		return 0, err
	}
	return values[0], nil
}

func (e *AlertEvaluator) executeQuerySeries(svc *DatasourceService, ds *DatasourceResponse, query string) ([]float64, error) {
	if ds == nil {
		return nil, ErrWorkspaceDenied
	}
	result, err := svc.Query(ds.ID, query, alertEvaluatorScope)
	if err != nil {
		return nil, errors.New("observability.datasource_query_failed")
	}
	return extractPromQLSeriesValues(result)
}

func extractPromQLSeriesValues(result map[string]interface{}) ([]float64, error) {
	data, ok := result["data"].(map[string]interface{})
	if !ok {
		return nil, nil
	}
	rows, ok := data["result"].([]interface{})
	if !ok || len(rows) == 0 {
		return nil, nil
	}
	values := make([]float64, 0, len(rows))
	for _, rawRow := range rows {
		row, ok := rawRow.(map[string]interface{})
		if !ok {
			continue
		}
		pair, ok := row["value"].([]interface{})
		if !ok || len(pair) < 2 {
			continue
		}
		text, ok := pair[1].(string)
		if !ok {
			continue
		}
		v, err := strconv.ParseFloat(text, 64)
		if err != nil || math.IsInf(v, 0) || math.IsNaN(v) {
			return nil, errors.New("observability.datasource_query_failed")
		}
		values = append(values, v)
	}
	return values, nil
}

func parseRuleCondition(rule *AlertRule) (op string, threshold float64, hasExplicit bool) {
	if rule == nil {
		return ">", 0, false
	}
	meta := map[string]string{}
	for _, raw := range [][]byte{rule.Labels, rule.Annotations} {
		if len(raw) == 0 {
			continue
		}
		var m map[string]string
		if json.Unmarshal(raw, &m) == nil {
			for k, v := range m {
				meta[strings.ToLower(strings.TrimSpace(k))] = strings.TrimSpace(v)
			}
		}
	}
	rawThreshold := meta["threshold"]
	rawOp := meta["operator"]
	if rawOp == "" {
		rawOp = meta["comparator"]
	}
	if rawOp == "" {
		rawOp = meta["condition"]
	}
	if rawThreshold == "" {
		return ">", 0, false
	}
	parsed, err := strconv.ParseFloat(rawThreshold, 64)
	if err != nil || math.IsNaN(parsed) || math.IsInf(parsed, 0) {
		return ">", 0, false
	}
	switch rawOp {
	case "", ">", "gt":
		return ">", parsed, true
	case ">=", "gte":
		return ">=", parsed, true
	case "<", "lt":
		return "<", parsed, true
	case "<=", "lte":
		return "<=", parsed, true
	case "==", "=", "eq":
		return "==", parsed, true
	case "!=", "ne":
		return "!=", parsed, true
	default:
		return ">", parsed, true
	}
}

func compareThreshold(value float64, op string, threshold float64) bool {
	switch op {
	case ">":
		return value > threshold
	case ">=":
		return value >= threshold
	case "<":
		return value < threshold
	case "<=":
		return value <= threshold
	case "==":
		return value == threshold
	case "!=":
		return value != threshold
	default:
		return value > threshold
	}
}

func isBetterAlertBreach(value, current float64, op string) bool {
	if op == "<" || op == "<=" {
		return value < current
	}
	return value > current
}

// evaluateAlertSeries evaluates every returned PromQL series so a healthy first
// series never masks a breaching peer (e.g. multi-Pod alerts).
func evaluateAlertSeries(rule *AlertRule, series []float64) (bool, float64) {
	if len(series) == 0 {
		return false, 0
	}
	op, threshold, hasExplicit := parseRuleCondition(rule)
	if !hasExplicit {
		op = ">"
		threshold = 0
	}
	fired := false
	selected := series[0]
	for _, v := range series {
		if !compareThreshold(v, op, threshold) {
			continue
		}
		if !fired || isBetterAlertBreach(v, selected, op) {
			fired = true
			selected = v
		}
	}
	return fired, selected
}
