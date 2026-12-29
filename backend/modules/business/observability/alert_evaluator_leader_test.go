package observability

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestAlertEvaluatorMultiReplicaElectsSingleLeader(t *testing.T) {
	t.Setenv(secrets.BusinessSecretKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&PrometheusDatasource{}, &AlertRule{}, &AlertEvent{}, &NotificationChannel{}, &NotificationLog{}, &QueryOwnerBudget{}, &AlertEvaluatorLease{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	var alertValue atomic.Value
	alertValue.Store("1")
	var hookCalls atomic.Int64
	provider := newAlertEvaluatorStubProvider(&alertValue, &hookCalls)
	defer provider.Close()

	scope := obsAdminScope()
	dsSvc, rulesSvc, notesSvc := newTenant11AlertChainServices(t, db)
	ds, err := dsSvc.Create(DatasourceDTO{Name: "leader-prom", Type: sourceKindPrometheus, URL: provider.URL, AccessMode: "proxy"}, "leader", scope)
	if err != nil {
		t.Fatalf("create datasource: %v", err)
	}
	if _, err := rulesSvc.Create(AlertRuleDTO{
		Name: "leader-rule", DatasourceID: ds.ID, Enabled: true, Query: "up",
		Interval: 1, ForDuration: 1, Severity: "warning",
	}, "leader", scope); err != nil {
		t.Fatalf("create rule: %v", err)
	}

	newReplica := func(holder string) *AlertEvaluator {
		ev := NewAlertEvaluator(db, dsSvc, rulesSvc, notesSvc)
		ev.holderID = holder
		ev.leaseTTL = 2 * time.Second
		ev.renewInterval = 200 * time.Millisecond
		return ev
	}
	replicaA := newReplica("replica-a")
	replicaB := newReplica("replica-b")
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	replicaA.Start(ctx)
	replicaB.Start(ctx)
	t.Cleanup(func() {
		replicaA.Stop()
		replicaB.Stop()
	})

	leaderSeen := false
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		a, b := replicaA.isLeader.Load(), replicaB.isLeader.Load()
		if a != b {
			leaderSeen = true
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	if !leaderSeen {
		t.Fatalf("expected exactly one leader, got A=%v B=%v", replicaA.isLeader.Load(), replicaB.isLeader.Load())
	}

	// Rule interval 1s + ForDuration 1s: wait long enough for the leader to
	// emit one firing event. If both replicas evaluated, the count would be 2+.
	var firing int64
	deadline = time.Now().Add(7 * time.Second)
	for time.Now().Before(deadline) {
		if err := db.Model(&AlertEvent{}).Where("status = ?", "firing").Count(&firing).Error; err != nil {
			t.Fatalf("count events: %v", err)
		}
		if firing >= 1 {
			break
		}
		time.Sleep(200 * time.Millisecond)
	}
	time.Sleep(1500 * time.Millisecond)
	if err := db.Model(&AlertEvent{}).Where("status = ?", "firing").Count(&firing).Error; err != nil {
		t.Fatalf("count events: %v", err)
	}
	if firing != 1 {
		t.Fatalf("firing events across two replicas = %d, want exactly 1", firing)
	}

	// Stop the leader; the remaining replica must take over the expired or
	// released lease and become the single leader.
	var survivor *AlertEvaluator
	if replicaA.isLeader.Load() {
		replicaA.Stop()
		if replicaB.isLeader.Load() {
			t.Fatal("follower became leader before lease takeover check")
		}
		survivor = replicaB
	} else {
		replicaB.Stop()
		survivor = replicaA
	}
	takeover := false
	deadline = time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if survivor.isLeader.Load() {
			takeover = true
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	if !takeover {
		t.Fatal("surviving replica did not take over the evaluator lease")
	}
}
