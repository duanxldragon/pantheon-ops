package deploy

import (
	"context"
	"reflect"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"gorm.io/gorm"
)

func TestTaskWritesRejectOutOfScopeWithoutMutation(t *testing.T) {
	for _, operation := range []string{"update", "cancel", "result"} {
		t.Run(operation, func(t *testing.T) {
			runTaskWriteOutOfScopeCase(t, operation)
		})
	}
}

type taskWriteScopeSnapshot struct {
	task   DeployTask
	host   DeployTaskHost
	hosts  []DeployTaskHost
	events int64
}

func runTaskWriteOutOfScopeCase(t *testing.T, operation string) {
	db, svc, task, hostID := previewFixture(t, false)
	assignTaskWriteDeptScope(t, db, hostID, task.BusinessScopeID, 20)
	allowed := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 20}
	denied := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 999}
	if operation != "update" {
		var err error
		task, err = svc.StartTask(task.ID, StartTaskRequest{}, "1", allowed)
		if err != nil {
			t.Fatal(err)
		}
	}
	before := captureTaskWriteScopeSnapshot(t, db, task.ID, operation)
	name := "scoped rename"
	if err := executeTaskWriteOperation(svc, task, before.host.ID, operation, name, denied); !isDeployTaskForbidden(err) {
		t.Fatalf("out-of-scope write must return forbidden: %v", err)
	}
	assertTaskWriteSnapshotUnchanged(t, db, task.ID, before)
	if err := executeTaskWriteOperation(svc, task, before.host.ID, operation, name, allowed); err != nil {
		t.Fatalf("same valid request must succeed in scope: %v", err)
	}
	assertAuthorizedTaskWriteApplied(t, db, task.ID, before.host.ID, operation, name)
}

func assignTaskWriteDeptScope(t *testing.T, db *gorm.DB, hostID, scopeID, deptID uint64) {
	t.Helper()
	if err := db.Table("biz_cmdb_host").Where(idWhereClause, hostID).Update("dept_id", deptID).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Table("biz_business_scope").Where(idWhereClause, scopeID).Update("dept_id", deptID).Error; err != nil {
		t.Fatal(err)
	}
}

func captureTaskWriteScopeSnapshot(t *testing.T, db *gorm.DB, taskID uint64, operation string) taskWriteScopeSnapshot {
	t.Helper()
	var snap taskWriteScopeSnapshot
	if err := db.First(&snap.task, taskID).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Where(taskIDWhereClause, taskID).Order("id").Find(&snap.hosts).Error; err != nil {
		t.Fatal(err)
	}
	if operation != "update" {
		if len(snap.hosts) != 1 {
			t.Fatalf("expected one writable host, got %d", len(snap.hosts))
		}
		snap.host = snap.hosts[0]
	}
	if err := db.Model(&DeployTaskEvent{}).Where(taskIDWhereClause, taskID).Count(&snap.events).Error; err != nil {
		t.Fatal(err)
	}
	return snap
}

func executeTaskWriteOperation(svc *DeployService, task *TaskResponse, hostRowID uint64, operation, name string, scope *common.DataScopeReq) error {
	switch operation {
	case "update":
		_, err := svc.UpdateTaskContext(context.Background(), task.ID, UpdateTaskRequest{Name: &name}, "1", scope)
		return err
	case "cancel":
		_, err := svc.ControlTask(context.Background(), task.ID, "1", scope, "cancel", TaskCommandRequest{StateVersion: task.StateVersion})
		return err
	default:
		_, err := svc.MarkHostResult(hostRowID, MarkHostResultRequest{Status: TaskHostStatusFailed, ErrorMessage: "scoped result"}, "1", scope)
		return err
	}
}

func assertTaskWriteSnapshotUnchanged(t *testing.T, db *gorm.DB, taskID uint64, before taskWriteScopeSnapshot) {
	t.Helper()
	var afterTask DeployTask
	var afterHosts []DeployTaskHost
	if err := db.First(&afterTask, taskID).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Where(taskIDWhereClause, taskID).Order("id").Find(&afterHosts).Error; err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(before.task, afterTask) || !reflect.DeepEqual(before.hosts, afterHosts) {
		t.Fatal("rejected write changed task or host execution state")
	}
	var events int64
	if err := db.Model(&DeployTaskEvent{}).Where(taskIDWhereClause, taskID).Count(&events).Error; err != nil {
		t.Fatal(err)
	}
	if events != before.events {
		t.Fatalf("rejected write changed task events from %d to %d", before.events, events)
	}
}

func assertAuthorizedTaskWriteApplied(t *testing.T, db *gorm.DB, taskID, hostRowID uint64, operation, name string) {
	t.Helper()
	var afterTask DeployTask
	if err := db.First(&afterTask, taskID).Error; err != nil {
		t.Fatal(err)
	}
	switch operation {
	case "update":
		if afterTask.Name != name {
			t.Fatalf("authorized update did not rename task: %s", afterTask.Name)
		}
	case "cancel":
		if afterTask.Status != TaskStatusCanceled {
			t.Fatalf("authorized cancel did not cancel task: %s", afterTask.Status)
		}
	case "result":
		var afterHost DeployTaskHost
		if err := db.First(&afterHost, hostRowID).Error; err != nil {
			t.Fatal(err)
		}
		if afterHost.Status != TaskHostStatusFailed || afterHost.ErrorMessage != "scoped result" {
			t.Fatal("authorized result did not persist host failure")
		}
	}
}
