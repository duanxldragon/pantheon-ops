package deploy

import (
	"context"
	"errors"
	"testing"
	"time"

	"gorm.io/gorm"
)

func TestRemoteCommandGuardBlocksReuseUntilConfirmed(t *testing.T) {
	for _, outcome := range []string{"timeout", "cancel", "worker-lost"} {
		t.Run(outcome, func(t *testing.T) {
			runRemoteCommandGuardCase(t, outcome)
		})
	}
}

func runRemoteCommandGuardCase(t *testing.T, outcome string) {
	db, svc, other, task, host := ownershipFixture(t)
	worker, _ := ownedClaim(t, svc, task, host, "remote-command")
	if err := worker.setRemoteCommandInFlight(true); err != nil {
		t.Fatal(err)
	}
	triggerUnresolvedRemoteOutcome(t, db, worker, other, task, outcome)
	assertUnresolvedRemoteCommandExposed(t, other, task.ID, worker.ownership.attemptID, outcome)
	verifyRemoteCommandBlocksUntilConfirmed(t, db, other, task, host, worker.ownership.attemptID)
}

func triggerUnresolvedRemoteOutcome(t *testing.T, db *gorm.DB, worker, other *DeployService, task DeployTask, outcome string) {
	t.Helper()
	switch outcome {
	case "timeout":
		if err := worker.completeOwnedAttempt(TaskHostStatusFailed, context.DeadlineExceeded, "1", true); err != nil {
			t.Fatal(err)
		}
	case "cancel":
		if err := db.Model(&task).Update("status", TaskStatusCancelRequested).Error; err != nil {
			t.Fatal(err)
		}
		if err := worker.completeOwnedAttempt(TaskStatusCanceled, context.Canceled, "1", true); err != nil {
			t.Fatal(err)
		}
	case "worker-lost":
		if err := db.Model(&DeployTaskAttempt{}).Where(idWhereClause, worker.ownership.attemptID).
			UpdateColumn("lease_expires_at", gorm.Expr("CURRENT_TIMESTAMP(6) - INTERVAL 1 MINUTE")).Error; err != nil {
			t.Fatal(err)
		}
		if _, err := other.ReconcileDeployAttempts(time.Now()); err != nil {
			t.Fatal(err)
		}
	}
}

func assertUnresolvedRemoteCommandExposed(t *testing.T, other *DeployService, taskID, attemptID uint64, outcome string) {
	t.Helper()
	view, err := other.GetTask(taskID, nil)
	if err != nil {
		t.Fatal(err)
	}
	wantStatus := TaskStatusFailed
	if outcome == "cancel" {
		wantStatus = TaskStatusCanceled
	}
	if view.Status != wantStatus || len(view.Hosts) != 1 ||
		view.Hosts[0].RemoteAttemptID != attemptID ||
		view.Hosts[0].ErrorMessage != errRemoteStateUnknown.Error() {
		t.Fatalf("unresolved command not exposed: status %s, hosts %+v", view.Status, view.Hosts)
	}
}

func verifyRemoteCommandBlocksUntilConfirmed(t *testing.T, db *gorm.DB, other *DeployService, task DeployTask, host DeployTaskHost, attemptID uint64) {
	t.Helper()
	if _, err := other.claimOwnedAttempt(task.ID, host.ID, "retry"); err == nil {
		t.Fatal("unknown command was automatically retryable")
	}
	if err := db.Model(&DeployHostLease{}).Where(hostIDWhereClause, host.HostID).
		UpdateColumn("expires_at", gorm.Expr("CURRENT_TIMESTAMP(6) - INTERVAL 1 MINUTE")).Error; err != nil {
		t.Fatal(err)
	}
	if err := claimForeignTaskHostLease(other, host.HostID, task.ID+1); !errors.Is(err, errRemoteStateUnknown) {
		t.Fatalf("other task admission = %v", err)
	}
	req := MarkHostResultRequest{Status: TaskHostStatusFailed, RemoteAttemptID: attemptID, ErrorMessage: "Verified remote command and children stopped"}
	stale := req
	stale.RemoteAttemptID++
	if _, err := other.MarkHostResult(host.ID, stale, "operator", nil); !errors.Is(err, errExecutionOwnership) {
		t.Fatalf("stale acknowledgement = %v", err)
	}
	if _, err := other.WithTenantContext(deployMultiTenant(33)).MarkHostResult(host.ID, req, "foreign", nil); err == nil {
		t.Fatal("foreign tenant acknowledged unresolved command")
	}
	if _, err := other.MarkHostResult(host.ID, req, "operator", nil); err != nil {
		t.Fatal(err)
	}
	if err := claimForeignTaskHostLease(other, host.HostID, task.ID+1); err != nil {
		t.Fatalf("verified acknowledgement did not release host: %v", err)
	}
	if _, err := other.MarkHostResult(host.ID, req, "operator", nil); !errors.Is(err, errExecutionOwnership) {
		t.Fatalf("acknowledgement replay = %v", err)
	}
	var events int64
	if err := db.Model(&DeployTaskEvent{}).Where("task_id = ? AND task_host_id = ? AND event_type = ? AND actor = ?",
		task.ID, host.ID, "host.remote_stopped_confirmed", "operator").Count(&events).Error; err != nil || events != 1 {
		t.Fatalf("audit event count %d, err %v", events, err)
	}
}

func claimForeignTaskHostLease(other *DeployService, physicalHostID, foreignTaskID uint64) error {
	return other.deploymentTransaction(func(tx *gorm.DB) error {
		return acquireHostLease(tx, physicalHostID, foreignTaskID, deployHostLeaseOwner(foreignTaskID), time.Now())
	})
}
