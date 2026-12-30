package deploy

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	serviceowner "github.com/duanxldragon/pantheon-base/backend/modules/business/applications"
	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"gorm.io/gorm"
)

// Use the actual Service owner: a recording fake cannot expose independent commits.
func linkedServiceFixture(t *testing.T, uninstall bool) (*gorm.DB, *DeployService, DeployTask, DeployTaskHost, serviceowner.ServiceInstance) {
	t.Helper()
	db, s, _, task, host := ownershipFixture(t)
	owner := serviceowner.NewManager(db, serviceowner.Dependencies{})
	if err := owner.Migrate(); err != nil {
		t.Fatal(err)
	}
	app := serviceowner.Application{Code: "linked", Name: "linked", BusinessScopeID: task.BusinessScopeID, DeptID: 7}
	if err := db.Create(&app).Error; err != nil {
		t.Fatal(err)
	}
	svc := serviceowner.Service{ApplicationID: app.ID, Code: "linked", Name: "linked", RuntimeType: "vm"}
	if err := db.Create(&svc).Error; err != nil {
		t.Fatal(err)
	}
	instance := serviceowner.ServiceInstance{ServiceID: svc.ID, TargetType: "vm", HostID: host.HostID, Environment: "test", DesiredState: "stopped", ObservedState: "installing", HealthState: "unknown", LifecycleVersion: 7, CurrentVersion: "old"}
	if uninstall {
		task.Action = TaskActionUninstall
		instance.ObservedState = "stopping"
		if err := db.Table("biz_cmdb_host").Where("id = ?", host.HostID).Update("installed_components", `[{"name":"owned","version":"old"}]`).Error; err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Create(&instance).Error; err != nil {
		t.Fatal(err)
	}
	task.ServiceID, task.ServiceInstanceID = svc.ID, instance.ID
	setLinkedFixtureSnapshot(t, &task, host, instance)
	if err := db.Save(&task).Error; err != nil {
		t.Fatal(err)
	}
	s.SetServiceInstanceStateApplierWithTransaction(owner, owner.WithServiceInstanceStateTransaction)
	s.SetServiceReader(owner)
	owner.SetDeploymentReferenceReader(s)
	return db, s, task, host, instance
}

// These fault fixtures represent a task already admitted before claiming a
// worker. Preserve the same frozen host/owner facts as the real start path.
func setLinkedFixtureSnapshot(t *testing.T, task *DeployTask, host DeployTaskHost, instance serviceowner.ServiceInstance) {
	t.Helper()
	raw, err := json.Marshal(deployTargetSnapshot{
		ExecutionGeneration: 1,
		Hosts:               []deployTargetHostSnapshot{{HostID: host.HostID, BusinessScopeID: task.BusinessScopeID}},
		ServiceState:        &deployServiceStateSnapshot{InstanceID: instance.ID, LifecycleVersion: instance.LifecycleVersion, TransitionID: instance.LastTransitionID},
	})
	if err != nil {
		t.Fatal(err)
	}
	task.TargetSnapshot = raw
}

func linkedServiceFacts(t *testing.T, db *gorm.DB) string {
	t.Helper()
	var rows []serviceowner.ServiceInstance
	if err := db.Order("id").Find(&rows).Error; err != nil {
		t.Fatal(err)
	}
	raw, err := json.Marshal(rows)
	if err != nil {
		t.Fatal(err)
	}
	return ownershipFacts(t, db) + string(raw)
}

func TestServiceTransactionLinkedCompletionRollback(t *testing.T) {
	for _, mode := range []string{"owned", "manual"} {
		for _, fault := range []string{"commit", "uninstall-second-command", "after-retire", "owner-refusal", "owner-deadline"} {
			if mode == "manual" && (fault == "owner-refusal" || fault == "owner-deadline") {
				continue
			}
			t.Run(mode+"/"+fault, func(t *testing.T) {
				runLinkedCompletionRollbackCase(t, mode, fault)
			})
		}
	}
}

func completeLinkedServiceTaskMode(s *DeployService, mode string, task DeployTask, hostID uint64) error {
	if mode == "owned" {
		return s.completeOwnedAttempt("success", nil, "test", false)
	}
	_, err := s.MarkHostResult(hostID, MarkHostResultRequest{Status: TaskHostStatusSuccess, ExecutionVersion: taskExecutionVersion(&task)}, "test", nil)
	return err
}

func runLinkedCompletionRollbackCase(t *testing.T, mode, fault string) {
	uninstall := fault == "uninstall-second-command" || fault == "after-retire"
	db, s, task, host, _ := linkedServiceFixture(t, uninstall)
	var ctx context.Context
	if mode == "owned" {
		s, ctx = ownedClaim(t, s, task, host, "linked")
	}
	before := linkedServiceFacts(t, db)
	injected := errors.New("linked owner completion refused")
	if fault == "commit" {
		injectCommitPoolFailure(t, db, s, injected)
	}
	writes := registerLinkedCompletionFaultCallbacks(t, db, s, fault, injected)
	if err := completeLinkedServiceTaskMode(s, mode, task, host.ID); err == nil {
		t.Fatal("fault did not refuse outer completion")
	}
	if *writes == 0 {
		t.Fatal("fault ran before actual Service owner mutation")
	}
	if fault == "after-retire" && *writes != 2 {
		t.Fatalf("retire was not written: %d", *writes)
	}
	if linkedServiceFacts(t, db) != before {
		t.Fatal("ServiceInstance state/version/retire and Deploy/CMDB projections did not roll back together")
	}
	if mode == "owned" {
		waitOwnership(t, ctx.Done(), "failed linked completion cancellation")
	}
}

func injectCommitPoolFailure(t *testing.T, db *gorm.DB, s *DeployService, injected error) {
	t.Helper()
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	isolated := db.Session(&gorm.Session{NewDB: true}).WithContext(context.Background())
	isolated.Statement.ConnPool = ownershipCommitPool{ConnPool: sqlDB, sqlDB: sqlDB, fail: injected}
	s.db = isolated
}

func registerLinkedCompletionFaultCallbacks(t *testing.T, db *gorm.DB, s *DeployService, fault string, injected error) *int {
	t.Helper()
	writes := 0
	if err := db.Callback().Update().Before("gorm:update").Register("linked_second_command", func(tx *gorm.DB) {
		if tx.Statement.Table == "biz_service_instance" && fault == "uninstall-second-command" && writes == 1 {
			tx.AddError(injected)
		}
	}); err != nil {
		t.Fatal(err)
	}
	if err := db.Callback().Update().After("gorm:update").Register("linked_owner_written", func(tx *gorm.DB) {
		applyLinkedOwnerWrittenFault(tx, s, fault, injected, &writes)
	}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		db.Callback().Update().Remove("linked_second_command")
		db.Callback().Update().Remove("linked_owner_written")
	})
	return &writes
}

func applyLinkedOwnerWrittenFault(tx *gorm.DB, s *DeployService, fault string, injected error, writes *int) {
	if tx.Statement.Table != "biz_service_instance" || tx.Error != nil {
		return
	}
	*writes++
	switch fault {
	case "owner-refusal":
		s.ownership.fail(injected)
	case "owner-deadline":
		s.ownership.mu.Lock()
		s.ownership.deadline = time.Now().Add(-time.Second)
		s.ownership.mu.Unlock()
	case "after-retire":
		if *writes == 2 {
			tx.AddError(injected)
		}
	}
}

func TestServiceTransactionLinkedCompletionCommit(t *testing.T) {
	for _, mode := range []string{"owned", "manual"} {
		for _, uninstall := range []bool{false, true} {
			name := mode + "/install"
			if uninstall {
				name = mode + "/uninstall"
			}
			t.Run(name, func(t *testing.T) {
				runLinkedCompletionCommitCase(t, mode, uninstall)
			})
		}
	}
}

func runLinkedCompletionCommitCase(t *testing.T, mode string, uninstall bool) {
	db, s, task, host, instance := linkedServiceFixture(t, uninstall)
	if mode == "owned" {
		s, _ = ownedClaim(t, s, task, host, "linked")
	}
	if err := completeLinkedServiceTaskMode(s, mode, task, host.ID); err != nil {
		t.Fatal(err)
	}
	assertCommittedLinkedOwnerInstance(t, db, instance, task.PackageVersion, uninstall)
	assertCommittedLinkedTaskAndCMDB(t, db, task, host, uninstall)
}

func assertCommittedLinkedOwnerInstance(t *testing.T, db *gorm.DB, instance serviceowner.ServiceInstance, packageVersion string, uninstall bool) {
	t.Helper()
	var after serviceowner.ServiceInstance
	if err := db.First(&after, instance.ID).Error; err != nil {
		t.Fatal(err)
	}
	wantState, wantVersion := "stopped", instance.LifecycleVersion+1
	if uninstall {
		wantState, wantVersion = "retired", instance.LifecycleVersion+2
	}
	if after.ObservedState != wantState || after.LifecycleVersion != wantVersion {
		t.Fatalf("owner projection: %+v", after)
	}
	if !uninstall && (after.CurrentVersion != packageVersion || after.DesiredVersion != packageVersion) {
		t.Fatalf("owner version projection: %+v", after)
	}
}

func assertCommittedLinkedTaskAndCMDB(t *testing.T, db *gorm.DB, task DeployTask, host DeployTaskHost, uninstall bool) {
	t.Helper()
	if err := db.First(&host, host.ID).Error; err != nil {
		t.Fatal(err)
	}
	if host.Status != TaskHostStatusSuccess || host.FinishedAt == nil || len(host.TraceSteps) == 0 {
		t.Fatal("host/result/trace did not commit")
	}
	assertCommittedCMDBComponents(t, db, host.HostID, task.PackageName, task.PackageVersion, uninstall)
	if err := db.First(&task, task.ID).Error; err != nil {
		t.Fatal(err)
	}
	if task.Status != TaskStatusSuccess {
		t.Fatalf("task did not commit: %s", task.Status)
	}
	var leases int64
	if err := db.Model(&DeployHostLease{}).Where("host_id = ? AND task_id = ?", host.HostID, task.ID).Count(&leases).Error; err != nil {
		t.Fatal(err)
	}
	if leases != 0 {
		t.Fatal("lease release did not commit")
	}
}

func assertCommittedCMDBComponents(t *testing.T, db *gorm.DB, physicalHostID uint64, pkgName, pkgVersion string, uninstall bool) {
	t.Helper()
	var cmdbHost deployTestHost
	if err := db.First(&cmdbHost, physicalHostID).Error; err != nil {
		t.Fatal(err)
	}
	var components []map[string]any
	if err := json.Unmarshal(cmdbHost.InstalledComponents, &components); err != nil {
		t.Fatal(err)
	}
	if uninstall && len(components) != 0 {
		t.Fatal("CMDB removal did not commit")
	}
	if !uninstall && (len(components) != 1 || components[0]["name"] != pkgName || components[0]["version"] != pkgVersion) {
		t.Fatalf("CMDB installation: %s", cmdbHost.InstalledComponents)
	}
}

type nilbindingServiceState struct{ nonbindingServiceState }

func (*nilbindingServiceState) WithServiceInstanceStateTransaction(*gorm.DB) bizcap.ServiceInstanceStateApplier {
	return nil
}

func TestServiceTransactionNilBindingAndLinkCompatibility(t *testing.T) {
	for _, mode := range []string{"nil-bound", "no-link", "no-owner"} {
		t.Run(mode, func(t *testing.T) {
			runNilBindingCompatibilityCase(t, mode)
		})
	}
}

func runNilBindingCompatibilityCase(t *testing.T, mode string) {
	db, s, task, host, _ := linkedServiceFixture(t, false)
	fake := &nilbindingServiceState{}
	s.SetServiceInstanceStateApplierWithTransaction(fake, fake.WithServiceInstanceStateTransaction)
	if mode == "no-link" {
		task.ServiceID = 0
		task.ServiceInstanceID = 0
		if err := db.Save(&task).Error; err != nil {
			t.Fatal(err)
		}
	}
	if mode == "no-owner" {
		s.SetServiceInstanceStateApplier(nil)
	}
	inner, _ := ownedClaim(t, s, task, host, "nil-binding")
	before := linkedServiceFacts(t, db)
	err := inner.completeOwnedAttempt("success", nil, "test", false)
	if mode == "nil-bound" || mode == "no-owner" {
		if err == nil || linkedServiceFacts(t, db) != before {
			t.Fatalf("nil binding failed open: %v", err)
		}
	} else if err != nil {
		t.Fatalf("nil/no-link compatibility: %v", err)
	}
	if fake.calls != 0 {
		t.Fatal("nil-bound owner invoked")
	}
}

type nonbindingServiceState struct{ calls int }

func (f *nonbindingServiceState) ApplyServiceInstanceState(context.Context, bizcap.ServiceInstanceStateTransition, string, *common.DataScopeReq) error {
	f.calls++
	return nil
}

func TestServiceTransactionNonbindingRefusedBeforeMutation(t *testing.T) {
	for _, mode := range []string{"owned", "manual"} {
		t.Run(mode, func(t *testing.T) {
			db, s, task, host, _ := linkedServiceFixture(t, false)
			fake := &nonbindingServiceState{}
			s.SetServiceInstanceStateApplier(fake)
			if mode == "owned" {
				s, _ = ownedClaim(t, s, task, host, "nonbinding")
			}
			before := linkedServiceFacts(t, db)
			var err error
			if mode == "owned" {
				err = s.completeOwnedAttempt("success", nil, "test", false)
			} else {
				_, err = s.MarkHostResult(host.ID, MarkHostResultRequest{Status: TaskHostStatusSuccess, ExecutionVersion: taskExecutionVersion(&task)}, "test", nil)
			}
			if err == nil || fake.calls != 0 {
				t.Fatalf("unknown owner reached mutation: err=%v calls=%d", err, fake.calls)
			}
			if linkedServiceFacts(t, db) != before {
				t.Fatal("refused capability committed projections")
			}
		})
	}
}

func TestServiceTransactionFactoryRefusesInvalidOwnerBeforeMutation(t *testing.T) {
	for _, mode := range []string{"owned", "manual"} {
		for _, fault := range []string{"missing-factory", "nil-bound", "typednil-bound", "typednil-owner", "unknown-replacement"} {
			t.Run(mode+"/"+fault, func(t *testing.T) {
				runInvalidOwnerFactoryRefusalCase(t, mode, fault)
			})
		}
	}
}

func runInvalidOwnerFactoryRefusalCase(t *testing.T, mode, fault string) {
	db, s, task, host, _ := linkedServiceFixture(t, false)
	owner, originalFactory := s.serviceState, s.serviceStateTransaction
	fake := &nonbindingServiceState{}
	oldFactoryCalls := 0
	trackedFactory := func(tx *gorm.DB) bizcap.ServiceInstanceStateApplier {
		oldFactoryCalls++
		return originalFactory(tx)
	}
	configureInvalidOwnerStateFactory(s, owner, trackedFactory, fake, fault)
	if mode == "owned" {
		s, _ = ownedClaim(t, s, task, host, "invalid-owner-factory")
	}
	before := linkedServiceFacts(t, db)
	err := completeLinkedServiceTaskMode(s, mode, task, host.ID)
	if err == nil || err.Error() != "deploy.serviceState.transactionNotSupported" {
		t.Fatalf("invalid owner/factory did not return fixed rejection: %v", err)
	}
	if fake.calls != 0 || oldFactoryCalls != 0 || linkedServiceFacts(t, db) != before {
		t.Fatalf("invalid owner/factory escaped caller transaction: unknownCalls=%d oldFactoryCalls=%d", fake.calls, oldFactoryCalls)
	}
}

func configureInvalidOwnerStateFactory(s *DeployService, owner bizcap.ServiceInstanceStateApplier, trackedFactory func(*gorm.DB) bizcap.ServiceInstanceStateApplier, fake *nonbindingServiceState, fault string) {
	s.SetServiceInstanceStateApplierWithTransaction(owner, trackedFactory)
	switch fault {
	case "missing-factory":
		s.SetServiceInstanceStateApplier(owner)
	case "nil-bound":
		s.SetServiceInstanceStateApplierWithTransaction(owner, func(*gorm.DB) bizcap.ServiceInstanceStateApplier { return nil })
	case "typednil-bound":
		s.SetServiceInstanceStateApplierWithTransaction(owner, func(*gorm.DB) bizcap.ServiceInstanceStateApplier { return (*nonbindingServiceState)(nil) })
	case "typednil-owner":
		s.SetServiceInstanceStateApplierWithTransaction((*nonbindingServiceState)(nil), trackedFactory)
	case "unknown-replacement":
		s.SetServiceInstanceStateApplier(fake)
	}
}

func TestServiceTransactionFactoryPreservesClonesAndCallerTransaction(t *testing.T) {
	for _, mode := range []string{"owned", "manual"} {
		t.Run(mode, func(t *testing.T) {
			runFactoryPreservesCallerTxCase(t, mode)
		})
	}
}

func runFactoryPreservesCallerTxCase(t *testing.T, mode string) {
	db, s, task, host, _ := linkedServiceFixture(t, true)
	received, factoryCalls := installTrackingStateFactory(t, s)
	request := s.targetRequestService(context.Background())
	discovery := s.targetDiscoveryService(context.Background())
	if request.serviceStateTransaction == nil || discovery.serviceStateTransaction == nil || *factoryCalls != 0 {
		t.Fatal("request/discovery clone lost factory or bound it before a transaction")
	}
	verifyCallerTxPassedToFactory(t, request, received)
	if mode == "owned" {
		s, _ = ownedClaim(t, request, task, host, "same-transaction-factory")
		if s.serviceStateTransaction == nil {
			t.Fatal("owned execution clone lost the owner transaction factory")
		}
	} else {
		s = request
	}
	ownerWrites := registerFactoryOwnerTxCallback(t, db, received)
	err := completeLinkedServiceTaskMode(s, mode, task, host.ID)
	if err != nil || *ownerWrites != 2 || *factoryCalls < 2 {
		t.Fatalf("actual uninstall/retire factory binding: err=%v ownerWrites=%d factoryCalls=%d", err, *ownerWrites, *factoryCalls)
	}
}

func installTrackingStateFactory(t *testing.T, s *DeployService) (**gorm.DB, *int) {
	t.Helper()
	owner, factory := s.serviceState, s.serviceStateTransaction
	var received *gorm.DB
	factoryCalls := 0
	s.SetServiceInstanceStateApplierWithTransaction(owner, func(tx *gorm.DB) bizcap.ServiceInstanceStateApplier {
		received = tx
		factoryCalls++
		if _, ok := tx.Statement.ConnPool.(gorm.TxCommitter); !ok {
			t.Error("factory received a nontransaction DB")
		}
		return factory(tx)
	})
	return &received, &factoryCalls
}

func verifyCallerTxPassedToFactory(t *testing.T, request *DeployService, received **gorm.DB) {
	t.Helper()
	injected := errors.New("identity-only caller rollback")
	err := request.db.Transaction(func(tx *gorm.DB) error {
		clone := request.targetTransactionService(tx, request.cmdbCapability)
		if *received != tx || clone.serviceStateTransaction == nil {
			t.Fatal("factory did not receive exact caller transaction or clone dropped it")
		}
		return injected
	})
	if !errors.Is(err, injected) {
		t.Fatalf("identity-only transaction: %v", err)
	}
}

func registerFactoryOwnerTxCallback(t *testing.T, db *gorm.DB, received **gorm.DB) *int {
	t.Helper()
	ownerWrites := 0
	if err := db.Callback().Update().Before("gorm:update").Register("factory_owner_transaction", func(operation *gorm.DB) {
		if operation.Statement.Table != "biz_service_instance" {
			return
		}
		ownerWrites++
		if *received == nil || operation.Statement.ConnPool != (*received).Statement.ConnPool {
			t.Error("actual owner command used a different SQL transaction")
		}
		if !operation.SkipDefaultTransaction {
			t.Error("actual owner command started its own default transaction")
		}
	}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Callback().Update().Remove("factory_owner_transaction") })
	return &ownerWrites
}

func TestServiceTransactionNilReplacementClearsOldOwnerFactory(t *testing.T) {
	db, s, task, host, instance := linkedServiceFixture(t, false)
	owner, factory := s.serviceState, s.serviceStateTransaction
	factoryCalls := 0
	s.SetServiceInstanceStateApplierWithTransaction(owner, func(tx *gorm.DB) bizcap.ServiceInstanceStateApplier {
		factoryCalls++
		return factory(tx)
	})
	// Even an explicit nil-owner pair cannot retain the former owner's factory.
	s.SetServiceInstanceStateApplierWithTransaction(nil, s.serviceStateTransaction)
	if s.serviceStateTransaction != nil {
		t.Fatal("nil owner replacement kept former owner's factory")
	}
	before := linkedServiceFacts(t, db)
	if _, err := s.MarkHostResult(host.ID, MarkHostResultRequest{Status: TaskHostStatusSuccess, ExecutionVersion: taskExecutionVersion(&task)}, "test", nil); err == nil {
		t.Fatal("linked completion without owner accepted")
	}
	if linkedServiceFacts(t, db) != before {
		t.Fatal("missing owner committed completion")
	}
	var after serviceowner.ServiceInstance
	if err := db.First(&after, instance.ID).Error; err != nil {
		t.Fatal(err)
	}
	if factoryCalls != 0 || after.ObservedState != instance.ObservedState || after.LifecycleVersion != instance.LifecycleVersion {
		t.Fatal("nil owner replacement wrote through the old owner")
	}
	if err := db.First(&task, task.ID).Error; err != nil || task.Status != TaskStatusRunning {
		t.Fatalf("missing owner task changed: %v status=%s", err, task.Status)
	}
}
