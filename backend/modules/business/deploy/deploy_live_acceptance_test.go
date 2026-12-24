package deploy

import (
	"context"
	"errors"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"gorm.io/gorm"
)

func liveDeploySSHRequest(t *testing.T) (cmdbHostSnapshot, StartTaskRequest) {
	t.Helper()
	host := os.Getenv("PANTHEON_ACCEPTANCE_HOST")
	if host == "" {
		t.Skip("live VM acceptance not requested")
	}
	if host != "115.190.251.143" {
		t.Fatal("VM outside recorded acceptance scope")
	}
	req := StartTaskRequest{SSHUser: os.Getenv("PANTHEON_ACCEPTANCE_SSH_USER"), AuthMode: os.Getenv("PANTHEON_ACCEPTANCE_SSH_AUTH_MODE"), HostFingerprint: os.Getenv("PANTHEON_ACCEPTANCE_SSH_FINGERPRINT"), TimeoutSeconds: 10}
	secret := os.Getenv("PANTHEON_ACCEPTANCE_SSH_SECRET")
	if req.SSHUser == "" || secret == "" || req.HostFingerprint == "" {
		t.Fatal("required live SSH credential reference unavailable")
	}
	if req.AuthMode == "password" {
		req.SSHPassword = secret
	} else {
		req.SSHPrivateKey = secret
	}
	return cmdbHostSnapshot{IP: host, SSHPort: 22, OS: "linux"}, req
}

func TestDeployLiveVMExecution(t *testing.T) {
	target, req := liveDeploySSHRequest(t)
	for _, fail := range []bool{false, true} {
		name := "success"
		if fail {
			name = "failure"
		}
		t.Run(name, func(t *testing.T) {
			runDeployLiveVMExecutionCase(t, target, req, name, fail)
		})
	}
}

type liveVMCaseContext struct {
	db     *gorm.DB
	svc    *DeployService
	target cmdbHostSnapshot
	req    StartTaskRequest
	start  StartTaskRequest
	secret string
	marker string
	taskID uint64
	fail   bool
}

func runDeployLiveVMExecutionCase(t *testing.T, target cmdbHostSnapshot, req StartTaskRequest, name string, fail bool) {
	c := setupLiveVMCaseContext(t, target, req, name, fail)
	result := executeLiveVMTaskAndVerifyStatus(t, c)
	assertLiveVMLogsAndMarker(t, c, result.Steps[0].ID)
	verifyLiveVMRestartAndRollback(t, c, result.Status)
}

func setupLiveVMCaseContext(t *testing.T, target cmdbHostSnapshot, req StartTaskRequest, name string, fail bool) *liveVMCaseContext {
	t.Helper()
	db := setupDeployTestDB(t)
	svc := newDeployTestService(db, cmdb.NewDeployCMDBCapability(db))
	t.Setenv(deployCredentialKeyEnv, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	secret := req.SSHPassword
	if secret == "" {
		secret = req.SSHPrivateKey
	}
	credential, err := svc.CreateCredential(CreateDeployCredentialRequest{Name: "p0-vm", Username: req.SSHUser, AuthMode: req.AuthMode, Secret: secret}, "1", nil)
	if err != nil {
		t.Fatal(err)
	}
	scopeID, hostID := seedDeployReliabilityFixture(t, db, "p0-test-vm", target.IP)
	marker := allocateLiveVMMarkerFile(t, target, req, name)
	taskID := createFrozenLiveVMTask(t, db, svc, scopeID, hostID, marker, fail)
	return &liveVMCaseContext{
		db:     db,
		svc:    svc,
		target: target,
		req:    req,
		start:  StartTaskRequest{CredentialRefID: credential.ID, HostFingerprint: req.HostFingerprint, TimeoutSeconds: 10},
		secret: secret,
		marker: marker,
		taskID: taskID,
		fail:   fail,
	}
}

func allocateLiveVMMarkerFile(t *testing.T, target cmdbHostSnapshot, req StartTaskRequest, name string) string {
	t.Helper()
	markerRunner, err := newDeploySSHRunner(context.Background(), target, req)
	if err != nil {
		t.Fatalf("allocate owned marker connection failed: %v", err)
	}
	markerCtx, markerCancel := context.WithTimeout(context.Background(), 10*time.Second)
	markerRoot, _, markerErr := markerRunner.RunScript(markerCtx, "mktemp -d /tmp/omx-ops-live-XXXXXXXXXXXX")
	markerCancel()
	markerRunner.Close()
	markerRoot = strings.TrimSpace(markerRoot)
	if markerErr != nil || !regexp.MustCompile("^/tmp/omx-ops-live-[A-Za-z0-9]{12}$").MatchString(markerRoot) {
		t.Fatal("exclusive remote marker directory allocation failed")
	}
	marker := markerRoot + "/" + name + ".txt"
	t.Cleanup(func() { cleanupLiveVMMarker(t, target, req, marker, markerRoot) })
	return marker
}

func cleanupLiveVMMarker(t *testing.T, target cmdbHostSnapshot, req StartTaskRequest, marker, markerRoot string) {
	runner, err := newDeploySSHRunner(context.Background(), target, req)
	if err != nil {
		t.Error("cleanup SSH connection failed")
		return
	}
	defer runner.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if _, _, err := runner.RunScript(ctx, "rm -f -- "+shellQuoteSingle(marker)+"\nrmdir -- "+shellQuoteSingle(markerRoot)); err != nil {
		t.Error("owned deployment marker cleanup failed")
	}
}

func createFrozenLiveVMTask(t *testing.T, db *gorm.DB, svc *DeployService, scopeID, hostID uint64, marker string, fail bool) uint64 {
	t.Helper()
	script := "printf 'p0-frozen-marker' > " + marker + "\nprintf 'p0-live-stdout\\n'\nprintf 'p0-live-stderr\\n' >&2\n"
	if fail {
		script += "exit 17\n"
	}
	pkg, err := svc.CreatePackage(CreatePackageRequest{Name: "p0-vm-component", Version: "1.0.0", InstallCommand: script, UninstallCommand: "rm -f -- " + marker + "\nprintf 'p0-live-uninstall\\n'", Status: PackageStatusEnabled}, "1")
	if err != nil {
		t.Fatal(err)
	}
	task, err := svc.CreateTask(CreateTaskRequest{Name: "p0-vm-task", PackageID: pkg.ID, BusinessScopeID: scopeID, TargetType: TargetTypeHost, TargetIDs: []uint64{hostID}, ExecutorType: ExecutorTypeSSH}, "1", nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&DeployPackage{}).Where(idWhereClause, pkg.ID).Updates(map[string]interface{}{"install_command": "echo changed-forward", "uninstall_command": "echo changed-inverse"}).Error; err != nil {
		t.Fatal(err)
	}
	return task.ID
}

func executeLiveVMTaskAndVerifyStatus(t *testing.T, c *liveVMCaseContext) *TaskResponse {
	t.Helper()
	result, runErr := c.svc.StartTask(c.taskID, c.start, "1", nil)
	if c.fail {
		if runErr == nil || !strings.Contains(runErr.Error(), "status 17") {
			t.Fatalf("expected remote exit17, got %v", runErr)
		}
		var err error
		result, err = c.svc.GetTask(c.taskID, nil)
		if err != nil {
			t.Fatal(err)
		}
	} else if runErr != nil {
		t.Fatal(runErr)
	}
	expectedTask, expectedStep := TaskStatusSuccess, StepStatusSuccess
	if c.fail {
		expectedTask, expectedStep = TaskStatusFailed, StepStatusFailed
	}
	if result.Status != expectedTask || len(result.Steps) != 1 || result.Steps[0].Status != expectedStep || len(result.StepHistory) != 1 {
		t.Fatal("real VM result/checkpoint attribution incorrect")
	}
	return result
}

func assertLiveVMLogsAndMarker(t *testing.T, c *liveVMCaseContext, stepID uint64) {
	t.Helper()
	var logs []DeployTaskLogChunk
	if err := c.db.Where(taskIDWhereClause, c.taskID).Find(&logs).Error; err != nil {
		t.Fatal(err)
	}
	verifyLiveVMLogAttributionAndRedaction(t, logs, stepID, c.secret)
	runner, err := newDeploySSHRunner(context.Background(), c.target, c.req)
	if err != nil {
		t.Fatal(err)
	}
	defer runner.Close()
	out, _, err := runner.RunScript(context.Background(), "cat "+c.marker)
	if err != nil || out != "p0-frozen-marker" {
		t.Fatal("frozen executable input did not run on VM")
	}
}

func verifyLiveVMLogAttributionAndRedaction(t *testing.T, logs []DeployTaskLogChunk, stepID uint64, secret string) {
	t.Helper()
	stdout, stderr := false, false
	for _, log := range logs {
		if log.AttemptNo != 1 || log.TaskStepID != stepID {
			t.Fatal("real VM log attribution incorrect")
		}
		if strings.Contains(log.Content, "p0-live-stdout") {
			stdout = true
		}
		if strings.Contains(log.Content, "p0-live-stderr") {
			stderr = true
		}
		if strings.Contains(log.Content, secret) {
			t.Fatal("credential leaked into log")
		}
	}
	if !stdout || !stderr {
		t.Fatal("real VM streams not persisted")
	}
}

func verifyLiveVMRestartAndRollback(t *testing.T, c *liveVMCaseContext, expectedTask string) {
	t.Helper()
	restarted := newDeployTestService(c.db, cmdb.NewDeployCMDBCapability(c.db))
	persisted, err := restarted.GetTask(c.taskID, nil)
	if err != nil || persisted.Status != expectedTask || len(persisted.StepHistory) != 1 {
		t.Fatal("persisted VM execution state unavailable after service restart")
	}
	rollback, err := restarted.RollbackTask(context.Background(), c.taskID, "1")
	if c.fail {
		if err == nil || err.Error() != "business.deploy.task.targetStatusMismatch" {
			t.Fatal("failed install inverse bypassed host state validation")
		}
		t.Log("failed partial installation inverse denied by current host state policy; owned marker cleaned separately")
		return
	}
	if err != nil {
		t.Fatal(err)
	}
	assertLiveVMRollbackExecuted(t, c, restarted, rollback.ID)
}

func assertLiveVMRollbackExecuted(t *testing.T, c *liveVMCaseContext, restarted *DeployService, rollbackID uint64) {
	t.Helper()
	rolled, err := restarted.StartTask(rollbackID, c.start, "1", nil)
	if err != nil || rolled.Status != TaskStatusSuccess {
		t.Fatalf("real package inverse failed: %v", err)
	}
	var inverseLogs []DeployTaskLogChunk
	if err := c.db.Where(taskIDWhereClause, rollbackID).Find(&inverseLogs).Error; err != nil {
		t.Fatal(err)
	}
	if !logsContainSubstring(inverseLogs, "p0-live-uninstall") {
		t.Fatal("second task lost real inverse output")
	}
	runner, err := newDeploySSHRunner(context.Background(), c.target, c.req)
	if err != nil {
		t.Fatal(err)
	}
	defer runner.Close()
	if _, _, err := runner.RunScript(context.Background(), "test ! -f "+c.marker); err != nil {
		t.Fatal("frozen inverse did not remove owned marker")
	}
	denied := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 777, UserID: 777}
	if _, err := restarted.GetTask(c.taskID, denied); err == nil {
		t.Fatal("unauthorized actor could recover execution state")
	}
	t.Logf("actual VM exit/streams/frozen input/package inverse/history/scope/cleanup verified at %s", time.Now().UTC().Format(time.RFC3339))
}

func logsContainSubstring(logs []DeployTaskLogChunk, needle string) bool {
	for _, line := range logs {
		if strings.Contains(line.Content, needle) {
			return true
		}
	}
	return false
}

func TestDeployLiveVMCancellation(t *testing.T) {
	target, req := liveDeploySSHRequest(t)
	runner, err := newDeploySSHRunner(context.Background(), target, req)
	if err != nil {
		t.Fatal(err)
	}
	defer runner.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()
	started := time.Now()
	out, _, err := runner.RunScript(ctx, "printf 'p0-before-cancel\\n'\nsleep 10\nprintf 'p0-after-cancel\\n'")
	if !errors.Is(err, context.DeadlineExceeded) || time.Since(started) > 3*time.Second {
		t.Fatalf("actual VM command ignored cancellation: %v", err)
	}
	if strings.Contains(out, "p0-after-cancel") {
		t.Fatal("canceled VM output appeared successful")
	}
}
