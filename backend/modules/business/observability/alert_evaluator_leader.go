package observability

import (
	"context"
	"fmt"
	"os"
	"time"

	"gorm.io/gorm/clause"
)

const (
	alertEvaluatorLeaseKey           = "observability:alert-evaluator"
	defaultAlertEvaluatorLeaseTTL    = 30 * time.Second
	defaultAlertEvaluatorRenewWindow = 10 * time.Second
)

// AlertEvaluatorLease is the durable cluster-wide leader lease for alert rule
// evaluation. The primary key is a single constant key; a replica becomes
// leader by taking over an expired/empty row and renews before expiry.
type AlertEvaluatorLease struct {
	LeaseKey  string    `gorm:"column:lease_key;size:191;primaryKey" json:"leaseKey"`
	HolderID  string    `gorm:"column:holder_id;size:191;not null;default:''" json:"holderId"`
	ExpiresAt time.Time `gorm:"column:expires_at;not null;index:idx_observability_alert_evaluator_lease_expires" json:"expiresAt"`
	UpdatedAt time.Time `gorm:"column:updated_at;not null" json:"updatedAt"`
}

// TableName pins the evaluator leader lease table name.
func (AlertEvaluatorLease) TableName() string {
	return "biz_observability_alert_evaluator_lease"
}

func defaultEvaluatorHolderID() string {
	host, _ := os.Hostname()
	return fmt.Sprintf("%s-%d-%d", host, os.Getpid(), time.Now().UnixNano())
}

func (e *AlertEvaluator) leaseTTLValue() time.Duration {
	if e.leaseTTL > 0 {
		return e.leaseTTL
	}
	return defaultAlertEvaluatorLeaseTTL
}

func (e *AlertEvaluator) renewIntervalValue() time.Duration {
	if e.renewInterval > 0 {
		return e.renewInterval
	}
	return defaultAlertEvaluatorRenewWindow
}

func (e *AlertEvaluator) leaderLoop(ctx context.Context) {
	defer close(e.loopDone)
	e.reconcileLeadership(ctx)
	ticker := time.NewTicker(e.renewIntervalValue())
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			e.stopRuleEvaluators()
			e.releaseLease()
			e.mu.Lock()
			e.stopped = true
			e.mu.Unlock()
			e.wg.Wait()
			return
		case <-e.stopCh:
			return
		case <-ticker.C:
			e.reconcileLeadership(ctx)
		}
	}
}

func (e *AlertEvaluator) reconcileLeadership(ctx context.Context) {
	ok, err := e.acquireOrRenewLease(ctx)
	if err != nil {
		ok = false
	}
	was := e.isLeader.Swap(ok)
	if ok && !was {
		e.loadAndStartRules()
		return
	}
	if !ok && was {
		e.stopRuleEvaluators()
	}
}

func (e *AlertEvaluator) acquireOrRenewLease(ctx context.Context) (bool, error) {
	if e.db == nil || e.holderID == "" || e.leaseKey == "" {
		return false, nil
	}
	if ctx == nil {
		ctx = context.Background()
	}
	now := time.Now().UTC()
	next := now.Add(e.leaseTTLValue())
	seed := AlertEvaluatorLease{LeaseKey: e.leaseKey, HolderID: "", ExpiresAt: time.Unix(0, 0).UTC(), UpdatedAt: now}
	if err := e.db.WithContext(ctx).Clauses(clause.OnConflict{DoNothing: true}).Create(&seed).Error; err != nil {
		return false, err
	}
	// Renew first when this replica already holds the lease; this preserves a
	// single leader across renewals without touching other holders.
	res := e.db.WithContext(ctx).Model(&AlertEvaluatorLease{}).
		Where("lease_key = ? AND holder_id = ?", e.leaseKey, e.holderID).
		Updates(map[string]interface{}{"expires_at": next, "updated_at": now})
	if res.Error != nil {
		return false, res.Error
	}
	if res.RowsAffected == 1 {
		return true, nil
	}
	// Take over only an unheld or expired row. The conditional UPDATE is a CAS:
	// two replicas racing for an expired lease can yield exactly one winner.
	res = e.db.WithContext(ctx).Model(&AlertEvaluatorLease{}).
		Where("lease_key = ? AND (holder_id = '' OR expires_at < ?)", e.leaseKey, now).
		Updates(map[string]interface{}{"holder_id": e.holderID, "expires_at": next, "updated_at": now})
	if res.Error != nil {
		return false, res.Error
	}
	return res.RowsAffected == 1, nil
}

func (e *AlertEvaluator) releaseLease() {
	if e == nil || e.db == nil || e.holderID == "" || e.leaseKey == "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_ = e.db.WithContext(ctx).Model(&AlertEvaluatorLease{}).
		Where("lease_key = ? AND holder_id = ?", e.leaseKey, e.holderID).
		Updates(map[string]interface{}{"holder_id": "", "expires_at": time.Unix(0, 0).UTC(), "updated_at": time.Now().UTC()}).Error
}

func (e *AlertEvaluator) loadAndStartRules() {
	if e.db == nil {
		return
	}
	var rules []AlertRule
	if err := e.db.Where("enabled = ?", true).Find(&rules).Error; err != nil {
		return
	}
	for i := range rules {
		e.addRule(&rules[i])
	}
}

func (e *AlertEvaluator) stopRuleEvaluators() {
	e.mu.Lock()
	defer e.mu.Unlock()
	for _, ev := range e.evaluators {
		ev.ticker.Stop()
		close(ev.stopCh)
	}
	e.evaluators = make(map[uint64]*ruleEvaluator)
}
