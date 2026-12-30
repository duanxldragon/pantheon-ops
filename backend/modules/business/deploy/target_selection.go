package deploy

import (
	"context"
	"encoding/json"
	"errors"
	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"gorm.io/datatypes"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"reflect"
	"time"
)

// ResolveTargetSelection resolves a target selection through the CMDB capability.
func (s *DeployService) ResolveTargetSelection(ctx context.Context, req bizcap.TargetSelection, scope *common.DataScopeReq) (*bizcap.TargetSelectionResult, error) {
	provider, ok := s.cmdbCapability.(bizcap.TargetSelectionCapability)
	if !ok {
		return nil, errors.New("business.cmdb.selection.notConfigured")
	}
	return provider.ResolveTargetSelection(s.ownerContext(ctx), req, scope, false)
}

// CreateTask creates a deployment task from the caller session.
func (s *DeployService) CreateTask(req CreateTaskRequest, actor string, scope *common.DataScopeReq) (*TaskResponse, error) {
	return s.CreateTaskContext(context.Background(), req, actor, scope)
}

// CreateTaskContext runs the full create admission path with an explicit context.
func (s *DeployService) CreateTaskContext(ctx context.Context, req CreateTaskRequest, actor string, scope *common.DataScopeReq) (*TaskResponse, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return s.taskMutationTransaction(ctx, 0, func(inner *DeployService) (*TaskResponse, error) {
		return inner.createSelectedTask(req, actor, scope)
	}, scope)
}
func (s *DeployService) createSelectedTaskTx(tx *gorm.DB, provider bizcap.TargetSelectionCapability, req CreateTaskRequest, actor string, scope *common.DataScopeReq) (uint64, error) {
	owner := provider.WithTargetTransaction(tx)
	selection, err := owner.ResolveTargetSelection(tx.Statement.Context, *req.TargetSelection, scope, true)
	if err != nil {
		return 0, err
	}
	if req.ScopeVersion == "" || selection.ScopeVersion != req.ScopeVersion {
		return 0, bizcap.ErrTargetSelectionConflict
	}
	if selection.UnavailableCount > 0 || selection.IneligibleCount > 0 || len(selection.Hosts) == 0 {
		return 0, bizcap.ErrTargetSelectionInvalid
	}
	req.BusinessScopeID = selection.Selection.BusinessScopeID
	req.TargetType = TargetTypeHost
	req.TargetIDs = make([]uint64, 0, len(selection.Hosts))
	for _, host := range selection.Hosts {
		req.TargetIDs = append(req.TargetIDs, host.ID)
	}
	capability, ok := owner.(bizcap.DeployCMDBCapability)
	if !ok {
		return 0, errors.New("business.cmdb.selection.notConfigured")
	}
	inner := s.targetTransactionService(tx, capability)
	task, err := inner.createTask(req, actor, scope)
	if err != nil {
		return 0, err
	}
	snapshot := deployTargetSnapshot{Selection: &selection.Selection, ScopeVersion: selection.ScopeVersion, Sources: selection.Sources, ResolvedAt: time.Now().UTC().Format(time.RFC3339Nano), TargetType: TargetTypeHost}
	bytes, err := json.Marshal(snapshot)
	if err != nil {
		return 0, err
	}
	if err := tx.Model(&DeployTask{}).Where(idWhereClause, task.ID).UpdateColumn("target_snapshot", datatypes.JSON(bytes)).Error; err != nil {
		return 0, err
	}
	return task.ID, nil
}

func (s *DeployService) createSelectedTask(req CreateTaskRequest, actor string, scope *common.DataScopeReq) (*TaskResponse, error) {
	if req.TargetSelection == nil {
		return s.createTask(req, actor, scope)
	}
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	provider, ok := s.cmdbCapability.(bizcap.TargetSelectionCapability)
	if !ok {
		return nil, errors.New("business.cmdb.selection.notConfigured")
	}
	var taskID uint64
	err := s.db.Transaction(func(tx *gorm.DB) error {
		id, txErr := s.createSelectedTaskTx(tx, provider, req, actor, scope)
		if txErr != nil {
			return txErr
		}
		taskID = id
		return nil
	})
	if err != nil {
		return nil, err
	}
	return s.GetTask(taskID, scope)
}

// UpdateTask updates a deployment task from the caller session.
func (s *DeployService) UpdateTask(id uint64, req UpdateTaskRequest, actor string, scope *common.DataScopeReq) (*TaskResponse, error) {
	return s.UpdateTaskContext(context.Background(), id, req, actor, scope)
}

// UpdateTaskContext runs the full update admission path with an explicit context.
func (s *DeployService) UpdateTaskContext(ctx context.Context, id uint64, req UpdateTaskRequest, actor string, scope *common.DataScopeReq) (*TaskResponse, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return s.taskMutationTransaction(ctx, id, func(inner *DeployService) (*TaskResponse, error) {
		return inner.updateSelectedTask(id, req, actor, scope)
	}, scope)
}
func (s *DeployService) updateSelectedTask(id uint64, req UpdateTaskRequest, actor string, scope *common.DataScopeReq) (*TaskResponse, error) {
	if req.TargetSelection == nil {
		return s.updateTaskWithoutSelection(id, req, actor, scope)
	}
	provider, ok := s.cmdbCapability.(bizcap.TargetSelectionCapability)
	if !ok {
		return nil, bizcap.ErrTargetSelectionInvalid
	}
	err := s.db.Transaction(func(tx *gorm.DB) error {
		return s.updateSelectedTaskTx(tx, provider, id, req, actor, scope)
	})
	if err != nil {
		return nil, err
	}
	return s.GetTask(id, scope)
}

func (s *DeployService) updateTaskWithoutSelection(id uint64, req UpdateTaskRequest, actor string, scope *common.DataScopeReq) (*TaskResponse, error) {
	current, err := s.loadVisibleTask(id, scope)
	if err != nil {
		return nil, err
	}
	var snapshot deployTargetSnapshot
	if len(current.TargetSnapshot) > 0 && json.Unmarshal(current.TargetSnapshot, &snapshot) != nil {
		return nil, bizcap.ErrTargetSelectionConflict
	}
	if snapshot.Selection != nil && (req.TargetIDs != nil || req.TargetType != nil || req.BusinessScopeID != nil) {
		return nil, bizcap.ErrTargetSelectionInvalid
	}
	return s.updateTask(id, req, actor, scope)
}

func (s *DeployService) updateSelectedTaskTx(tx *gorm.DB, provider bizcap.TargetSelectionCapability, id uint64, req UpdateTaskRequest, actor string, scope *common.DataScopeReq) error {
	var current DeployTask
	if err := s.scoped(tx.Clauses(clause.Locking{Strength: "UPDATE"})).First(&current, id).Error; err != nil {
		return err
	}
	owner := provider.WithTargetTransaction(tx)
	result, err := owner.ResolveTargetSelection(tx.Statement.Context, *req.TargetSelection, scope, true)
	if err != nil {
		return err
	}
	if err := validateResolvedTargetUpdate(req.ScopeVersion, result); err != nil {
		return err
	}
	req.BusinessScopeID = &result.Selection.BusinessScopeID
	targetType := TargetTypeHost
	req.TargetType = &targetType
	req.TargetIDs = make([]uint64, 0, len(result.Hosts))
	for _, host := range result.Hosts {
		req.TargetIDs = append(req.TargetIDs, host.ID)
	}
	capability, ok := owner.(bizcap.DeployCMDBCapability)
	if !ok {
		return bizcap.ErrTargetSelectionInvalid
	}
	inner := s.targetTransactionService(tx, capability)
	if _, err := inner.updateTask(id, req, actor, scope); err != nil {
		return err
	}
	snapshot := deployTargetSnapshot{Selection: &result.Selection, ScopeVersion: result.ScopeVersion, Sources: result.Sources, ResolvedAt: time.Now().UTC().Format(time.RFC3339Nano), TargetType: TargetTypeHost}
	raw, err := json.Marshal(snapshot)
	if err != nil {
		return err
	}
	return tx.Model(&DeployTask{}).Where(idWhereClause, id).UpdateColumn("target_snapshot", datatypes.JSON(raw)).Error
}

func validateResolvedTargetUpdate(scopeVersion string, result *bizcap.TargetSelectionResult) error {
	if scopeVersion == "" || scopeVersion != result.ScopeVersion {
		return bizcap.ErrTargetSelectionConflict
	}
	if result.UnavailableCount > 0 || result.IneligibleCount > 0 || len(result.Hosts) == 0 {
		return bizcap.ErrTargetSelectionInvalid
	}
	return nil
}

// Preserve provider ownership and transaction-bound scope reads in both paths.
func (s *DeployService) targetTransactionService(tx *gorm.DB, provider bizcap.DeployCMDBCapability) *DeployService {
	reader := s.bizScopeReader
	if owner, ok := reader.(interface {
		WithBizScopeTransaction(*gorm.DB) bizcap.BizScopeReader
	}); ok {
		reader = owner.WithBizScopeTransaction(tx)
	}
	inner := s.inheritTenant(NewDeployService(tx, provider, reader))
	inner.bizScopeReader = reader
	inner.serviceState = s.serviceState
	inner.serviceStateTransaction = s.serviceStateTransaction
	inner.serviceReader = s.serviceReader
	inner.serviceReaderTransaction = s.serviceReaderTransaction
	if _, transaction := tx.Statement.ConnPool.(gorm.TxCommitter); transaction && !nilServiceCapability(s.serviceReader) {
		inner.serviceReader = unboundServiceReader{}
		if s.serviceReaderTransaction != nil {
			if bound := s.serviceReaderTransaction(tx); !nilServiceCapability(bound) {
				inner.serviceReader = bound
			}
		}
	}
	if _, transaction := tx.Statement.ConnPool.(gorm.TxCommitter); transaction && s.serviceState != nil {
		// Unknown injected owners must never escape the transaction through a
		// fallback to their original DB. Refuse at invocation so unlinked tasks
		// retain their existing nil/no-service compatibility.
		inner.serviceState = unboundServiceInstanceState{}
		if s.serviceStateTransaction != nil {
			if bound := s.serviceStateTransaction(tx); !nilServiceInstanceState(bound) {
				inner.serviceState = bound
			}
		}
	}
	inner.ownership = s.ownership
	inner.leaseTiming = s.leaseTiming
	inner.executionRoot = s.executionRoot
	return inner
}

func nilServiceInstanceState(applier bizcap.ServiceInstanceStateApplier) bool {
	return nilServiceCapability(applier)
}

func nilServiceCapability(capability any) bool {
	if capability == nil {
		return true
	}
	value := reflect.ValueOf(capability)
	switch value.Kind() {
	case reflect.Chan, reflect.Func, reflect.Interface, reflect.Map, reflect.Pointer, reflect.Slice:
		return value.IsNil()
	default:
		return false
	}
}

type unboundServiceInstanceState struct{}

func (unboundServiceInstanceState) ApplyServiceInstanceState(context.Context, bizcap.ServiceInstanceStateTransition, string, *common.DataScopeReq) error {
	return errors.New("deploy.serviceState.transactionNotSupported")
}

// Request wrappers do not copy worker maps or replace the long-lived dispatcher.
func (s *DeployService) targetRequestService(ctx context.Context) *DeployService {
	if s.db == nil {
		return s
	}
	db := s.db.WithContext(s.ownerContext(ctx))
	provider := s.cmdbCapability
	if owner, ok := provider.(bizcap.TargetSelectionCapability); ok {
		if bound, ok := owner.WithTargetTransaction(db).(bizcap.DeployCMDBCapability); ok {
			provider = bound
		}
	}
	return s.targetTransactionService(db, provider)
}

// Discovery has no ownership locks. WithTargetTransaction enables locking even
// for a request DB, so use the existing read capability here and retain the
// configured provider for final validation inside the admission transaction.
func (s *DeployService) targetDiscoveryService(ctx context.Context) *DeployService {
	if s.db == nil {
		return s
	}
	db := s.db.WithContext(s.ownerContext(ctx))
	provider := s.cmdbCapability
	if provider != nil {
		if binder, ok := provider.(bizcap.DeployReadCapabilityBinder); ok {
			if bound := binder.BindReadDatabase(db); bound != nil {
				provider = bound
			}
		}
	}
	inner := s.inheritTenant(NewDeployService(db, provider, s.bizScopeReader))
	// Preserve explicit missing-owner failure, rather than constructor fallback.
	inner.bizScopeReader = s.bizScopeReader
	inner.hostReader = s.hostReader
	inner.serviceState = s.serviceState
	inner.serviceStateTransaction = s.serviceStateTransaction
	inner.serviceReader = s.serviceReader
	inner.serviceReaderTransaction = s.serviceReaderTransaction
	return inner
}

// Plain and selection mutations share an outer transaction. Any nested owner
// selection savepoint stays on this transaction and cannot commit separately.
func (s *DeployService) taskMutationTransaction(ctx context.Context, id uint64, write func(*DeployService) (*TaskResponse, error), scope *common.DataScopeReq) (*TaskResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var taskID uint64
	err := s.db.WithContext(s.ownerContext(ctx)).Transaction(func(tx *gorm.DB) error {
		if id != 0 {
			var task DeployTask
			if err := s.scoped(tx.Clauses(clause.Locking{Strength: "UPDATE"})).First(&task, id).Error; err != nil {
				return err
			}
		}
		provider := s.cmdbCapability
		if owner, ok := provider.(bizcap.TargetSelectionCapability); ok {
			bound, ok := owner.WithTargetTransaction(tx).(bizcap.DeployCMDBCapability)
			if !ok {
				return errors.New("business.cmdb.selection.notConfigured")
			}
			provider = bound
		}
		task, err := write(s.targetTransactionService(tx, provider))
		if err != nil {
			return err
		}
		taskID = task.ID
		return nil
	})
	if err != nil {
		return nil, err
	}
	return s.targetRequestService(ctx).GetTask(taskID, scope)
}
func (s *DeployService) ownerContext(ctx context.Context) context.Context {
	return tenantcontext.With(ctx, s.TenantCtx)
}

func (s *DeployService) requestContext() context.Context {
	if s.db != nil && s.db.Statement != nil && s.db.Statement.Context != nil {
		return s.ownerContext(s.db.Statement.Context)
	}
	return s.ownerContext(context.Background())
}
