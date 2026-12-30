package applications

import (
	"context"
	"database/sql"
	"errors"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"maps"
	"slices"
	"strings"
	"time"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	biztx "github.com/duanxldragon/pantheon-base/backend/modules/business/shared/transaction"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	errNotInitialized       = "business.service.database_not_initialized"
	errApplicationNotFound  = "business.service.application_not_found"
	errApplicationCodeExist = "business.service.application_code_exists"
	errApplicationInUse     = "business.service.application_in_use"
	errServiceNotFound      = "business.service.service_not_found"
	errServiceCodeExist     = "business.service.service_code_exists"
	errServiceInUse         = "business.service.service_in_use"
	errInstanceInUse        = "business.service.instance_in_use"
	errInstanceNotFound     = "business.service.instance_not_found"
	errTargetInvalid        = "business.service.target_invalid"
	errTargetNotFound       = "business.service.target_not_found"
	errTargetConflict       = "business.service.target_conflict"
	errScopeInvalid         = "business.service.scope_invalid"
	errEnvironmentInvalid   = "business.service.environment_invalid"
)

const (
	whereStatusEq          = "status = ?"
	whereApplicationIDEq   = "application_id = ?"
	whereServiceIDEq       = "service_id = ?"
	whereBusinessScopeIDEq = "business_scope_id = ?"
	whereApplicationIDIn   = "application_id IN (?)"
	whereServiceIDIn       = "service_id IN (?)"
	orderIDDesc            = "id DESC"
)

// Manager owns application, service, and service-instance persistence operations.
type Manager struct {
	// Scoper carries the request tenant. It is nil for platform-internal
	// callers, which keeps the unfiltered service they already had; a bound
	// request pins tenant_id = 0 in compat mode and tenant_id = ctx.TenantID in
	// multi mode, so compat data stays invisible after a downgrade.
	tenant.Scoper
	db                          *gorm.DB
	bizScope                    bizcap.BizScopeReader
	cmdbReader                  bizcap.CMDBHostReader
	k8sReader                   bizcap.K8sTargetReader
	environmentReader           EnvironmentReader
	integrationEnabled          func(string) bool
	lockReads                   bool
	deploymentReader            bizcap.DeploymentReferenceReader
	deploymentReaderTransaction func(*gorm.DB) bizcap.DeploymentReferenceReader
}

// NewManager creates the service domain manager with its cross-module readers.
func NewManager(db *gorm.DB, deps Dependencies) *Manager {
	return &Manager{
		db:                db,
		bizScope:          deps.BizScopeReader,
		cmdbReader:        deps.CMDBReader,
		k8sReader:         deps.K8sReader,
		environmentReader: deps.EnvironmentReader,
	}
}

// SetIntegrationEnabledChecker installs the composition-root integration gate.
func (m *Manager) SetIntegrationEnabledChecker(checker func(string) bool) {
	if m == nil {
		return
	}
	m.integrationEnabled = checker
}

func (m *Manager) integrationOn(integrationID string) bool {
	if m == nil || m.integrationEnabled == nil {
		return true
	}
	return m.integrationEnabled(integrationID)
}

// WithTenantContext binds the request tenant to a shallow clone. The receiver
// is shared by every request, so the context must never be set on it directly.
func (m *Manager) WithTenantContext(ctx *tenant.Context) *Manager {
	clone := *m
	clone.TenantCtx = ctx
	return &clone
}

// root is the query root every read and write goes through. Leaving one call
// site on m.db would silently drop the tenant filter for that operation, so the
// scope lives here rather than being repeated per method.
func (m *Manager) root() *gorm.DB {
	return m.Scoped(m.db)
}

// Migrate creates or upgrades the service domain schema.
func (m *Manager) Migrate() error {
	if m.db == nil {
		return errors.New(errNotInitialized)
	}
	return m.db.AutoMigrate(&Application{}, &Service{}, &ServiceInstance{})
}

// ListApplications returns applications visible in the supplied data scope.
func (m *Manager) ListApplications(q ApplicationQuery, scope *common.DataScopeReq) (*ApplicationListResponse, error) {
	if m.db == nil {
		return nil, errors.New(errNotInitialized)
	}
	q.Page, q.PageSize = normalizePage(q.Page, q.PageSize)
	db := m.root().Model(&Application{}).Scopes(database.WithDataScope(scope))
	if key := strings.TrimSpace(q.Keyword); key != "" {
		like := "%" + key + "%"
		db = db.Where("code LIKE ? OR name LIKE ?", like, like)
	}
	if q.Status != "" {
		db = db.Where(whereStatusEq, q.Status)
	}
	if q.BusinessScopeID > 0 {
		db = db.Where(whereBusinessScopeIDEq, q.BusinessScopeID)
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	var rows []Application
	if err := db.Order(orderIDDesc).Offset((q.Page - 1) * q.PageSize).Limit(q.PageSize).Find(&rows).Error; err != nil {
		return nil, err
	}
	items := make([]ApplicationResponse, 0, len(rows))
	for i := range rows {
		item, err := m.applicationResponse(&rows[i])
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return &ApplicationListResponse{Items: items, Total: total, Page: q.Page, PageSize: q.PageSize}, nil
}

// ListApplicationOptions returns active application options visible in the supplied data scope.
func (m *Manager) ListApplicationOptions(scope *common.DataScopeReq) ([]OptionItem, error) {
	var rows []Application
	if err := m.root().Model(&Application{}).Scopes(database.WithDataScope(scope)).
		Where(whereStatusEq, StatusActive).Order("name ASC").Find(&rows).Error; err != nil {
		return nil, err
	}
	items := make([]OptionItem, 0, len(rows))
	for _, row := range rows {
		items = append(items, OptionItem{ID: row.ID, Code: row.Code, Name: row.Name, Label: row.Name, Value: row.ID})
	}
	return items, nil
}

// CreateApplication creates an application under an active business scope.
func (m *Manager) CreateApplication(req CreateApplicationRequest, actor string, scope *common.DataScopeReq) (*ApplicationResponse, error) {
	if m.db == nil {
		return nil, errors.New(errNotInitialized)
	}
	req.Code = strings.TrimSpace(req.Code)
	req.Name = strings.TrimSpace(req.Name)
	if req.Code == "" || req.Name == "" || req.BusinessScopeID == 0 {
		return nil, errors.New(errTargetInvalid)
	}
	if !m.integrationOn("applications.bizscope.scope") || m.bizScope == nil {
		return nil, errors.New("business.module_governance.integration_disabled")
	}
	biz, err := m.bizScope.GetActive(tenantcontext.With(context.Background(), m.TenantCtx), req.BusinessScopeID, scope)
	if err != nil {
		return nil, errors.New(errScopeInvalid)
	}
	var count int64
	if err := m.root().Model(&Application{}).Where("code = ?", req.Code).Count(&count).Error; err != nil {
		return nil, err
	}
	if count > 0 {
		return nil, errors.New(errApplicationCodeExist)
	}
	status := req.Status
	if status == "" {
		status = StatusActive
	}
	row := Application{
		TenantID: m.TenantOwnerID(),
		Code:     req.Code, Name: req.Name, BusinessScopeID: biz.ID, BusinessScopeName: biz.Name,
		DeptID: bizScopeDeptID(biz, scope), Status: status, Owner: strings.TrimSpace(req.Owner),
		Remark: req.Remark, CreatedBy: actor, UpdatedBy: actor,
	}
	if err := m.root().Create(&row).Error; err != nil {
		return nil, err
	}
	resp, err := m.applicationResponse(&row)
	return &resp, err
}

// GetApplication returns an application reference visible in the supplied data scope.
func (m *Manager) GetApplication(ctx context.Context, id uint64, scope *common.DataScopeReq) (ApplicationRef, error) {
	owner := *m
	owner.db = m.db.WithContext(ctx)
	if owner.TenantCtx == nil {
		owner.TenantCtx = tenantcontext.From(ctx)
	}
	row, err := owner.findApplication(id, scope)
	if err != nil {
		return ApplicationRef{}, err
	}
	return ApplicationRef{ID: row.ID, Code: row.Code, Name: row.Name, BusinessScopeID: row.BusinessScopeID, DeptID: row.DeptID, Status: row.Status}, nil
}

// UpdateApplication updates an application visible in the supplied data scope.
func (m *Manager) UpdateApplication(id uint64, req UpdateApplicationRequest, actor string, scope *common.DataScopeReq) (*ApplicationResponse, error) {
	row, err := m.findApplication(id, scope)
	if err != nil {
		return nil, err
	}
	updates := map[string]any{"updated_by": actor, "updated_at": time.Now()}
	if req.Name != nil {
		updates["name"] = strings.TrimSpace(*req.Name)
	}
	if req.Status != nil {
		updates["status"] = strings.TrimSpace(*req.Status)
	}
	if req.Owner != nil {
		updates["owner"] = strings.TrimSpace(*req.Owner)
	}
	if req.Remark != nil {
		updates["remark"] = *req.Remark
	}
	if err := m.root().Model(row).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	updated, err := m.findApplication(id, scope)
	if err != nil {
		return nil, err
	}
	resp, err := m.applicationResponse(updated)
	return &resp, err
}

// DeleteApplication deletes an application when it is not referenced by a service.
func (m *Manager) DeleteApplication(id uint64, scope *common.DataScopeReq) error {
	row, err := m.findApplication(id, scope)
	if err != nil {
		return err
	}
	var count int64
	if err := m.root().Model(&Service{}).Where(whereApplicationIDEq, row.ID).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return errors.New(errApplicationInUse)
	}
	if result := m.root().Delete(row); result.Error != nil {
		return result.Error
	} else if result.RowsAffected == 0 {
		return errors.New(errApplicationNotFound)
	}
	return nil
}

// ListServices returns services visible in the supplied data scope.
func (m *Manager) ListServices(q ServiceQuery, scope *common.DataScopeReq) (*ServiceListResponse, error) {
	if m.db == nil {
		return nil, errors.New(errNotInitialized)
	}
	q.Page, q.PageSize = normalizePage(q.Page, q.PageSize)
	db := m.serviceQuery(scope)
	if q.ApplicationID > 0 {
		db = db.Where(whereApplicationIDEq, q.ApplicationID)
	}
	if q.Keyword != "" {
		like := "%" + strings.TrimSpace(q.Keyword) + "%"
		db = db.Where("code LIKE ? OR name LIKE ?", like, like)
	}
	if q.Status != "" {
		db = db.Where(whereStatusEq, q.Status)
	}
	if q.BusinessScopeID > 0 {
		db = db.Where(whereApplicationIDIn, m.applicationsUnderScope(q.BusinessScopeID, scope).Select("id"))
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	var rows []Service
	if err := db.Order(orderIDDesc).Offset((q.Page - 1) * q.PageSize).Limit(q.PageSize).Find(&rows).Error; err != nil {
		return nil, err
	}
	items := make([]ServiceResponse, 0, len(rows))
	for i := range rows {
		item, err := m.serviceResponse(&rows[i], scope)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return &ServiceListResponse{Items: items, Total: total, Page: q.Page, PageSize: q.PageSize}, nil
}

// ListServiceOptions returns active service options for an application.
func (m *Manager) ListServiceOptions(applicationID uint64, scope *common.DataScopeReq) ([]OptionItem, error) {
	db := m.serviceQuery(scope).Where(whereStatusEq, StatusActive)
	if applicationID > 0 {
		db = db.Where(whereApplicationIDEq, applicationID)
	}
	var rows []Service
	if err := db.Order("name ASC").Find(&rows).Error; err != nil {
		return nil, err
	}
	items := make([]OptionItem, 0, len(rows))
	for _, row := range rows {
		items = append(items, OptionItem{ID: row.ID, Code: row.Code, Name: row.Name, Label: row.Name, Value: row.ID})
	}
	return items, nil
}

// CreateService creates a service for an application.
func (m *Manager) CreateService(req CreateServiceRequest, actor string, scope *common.DataScopeReq) (*ServiceResponse, error) {
	req.Code, req.Name, req.RuntimeType = strings.TrimSpace(req.Code), strings.TrimSpace(req.Name), strings.TrimSpace(req.RuntimeType)
	if req.ApplicationID == 0 || req.Code == "" || req.Name == "" || !validRuntimeType(req.RuntimeType) {
		return nil, errors.New(errTargetInvalid)
	}
	app, err := m.findApplication(req.ApplicationID, scope)
	if err != nil {
		return nil, err
	}
	var count int64
	if err := m.root().Model(&Service{}).Where("application_id = ? AND code = ?", app.ID, req.Code).Count(&count).Error; err != nil {
		return nil, err
	}
	if count > 0 {
		return nil, errors.New(errServiceCodeExist)
	}
	status := req.Status
	if status == "" {
		status = StatusActive
	}
	row := Service{TenantID: m.TenantOwnerID(), ApplicationID: app.ID, Code: req.Code, Name: req.Name, RuntimeType: req.RuntimeType, Description: req.Description, Status: status, CreatedBy: actor, UpdatedBy: actor}
	if err := m.root().Create(&row).Error; err != nil {
		return nil, err
	}
	resp, err := m.serviceResponse(&row, scope)
	return &resp, err
}

// GetService returns a service reference visible in the supplied data scope.
func (m *Manager) GetService(ctx context.Context, id uint64, scope *common.DataScopeReq) (ServiceRef, error) {
	owner := *m
	owner.db = m.db.WithContext(ctx)
	if owner.TenantCtx == nil {
		owner.TenantCtx = tenantcontext.From(ctx)
	}
	row, err := owner.findService(id, scope)
	if err != nil {
		return ServiceRef{}, err
	}
	app, err := owner.findApplication(row.ApplicationID, scope)
	if err != nil {
		return ServiceRef{}, err
	}
	return ServiceRef{ID: row.ID, ApplicationID: row.ApplicationID, Code: row.Code, Name: row.Name, RuntimeType: row.RuntimeType, BusinessScopeID: app.BusinessScopeID, DeptID: app.DeptID, Status: row.Status}, nil
}

// GetServiceDetail returns the catalog response within the caller's data scope.
func (m *Manager) GetServiceDetail(ctx context.Context, id uint64, scope *common.DataScopeReq) (*ServiceResponse, error) {
	if m.db == nil {
		return nil, errors.New(errNotInitialized)
	}
	owner := *m
	owner.db = m.db.WithContext(ctx)
	if owner.TenantCtx == nil {
		owner.TenantCtx = tenantcontext.From(ctx)
	}
	row, err := owner.findService(id, scope)
	if err != nil {
		return nil, err
	}
	response, err := owner.serviceResponse(row, scope)
	return &response, err
}

// UpdateService updates a service visible in the supplied data scope.
func (m *Manager) UpdateService(id uint64, req UpdateServiceRequest, actor string, scope *common.DataScopeReq) (*ServiceResponse, error) {
	ctx := context.Background()
	if m.db != nil && m.db.Statement != nil {
		ctx = m.db.Statement.Context
	}
	return m.UpdateServiceWithContext(ctx, id, req, actor, scope)
}

// UpdateServiceWithContext validates runtime compatibility after acquiring the
// Service owner lock shared by creation and target rebinding. Instance counts
// stay nonlocking so this path never reverses instance -> service lock order.
func (m *Manager) UpdateServiceWithContext(ctx context.Context, id uint64, req UpdateServiceRequest, actor string, scope *common.DataScopeReq) (*ServiceResponse, error) {
	if m.db == nil {
		return nil, errors.New(errNotInitialized)
	}
	var response *ServiceResponse
	err := m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		owner, err := m.transactionManager(ctx, tx)
		if err != nil {
			return err
		}
		response, err = owner.updateService(id, req, actor, scope)
		return err
	}, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	return response, err
}

func (m *Manager) updateService(id uint64, req UpdateServiceRequest, actor string, scope *common.DataScopeReq) (*ServiceResponse, error) {
	row, err := m.findService(id, scope)
	if err != nil {
		return nil, err
	}
	updates := map[string]any{"updated_by": actor, "updated_at": time.Now()}
	if req.Name != nil {
		updates["name"] = strings.TrimSpace(*req.Name)
	}
	if req.RuntimeType != nil {
		runtimeType := strings.TrimSpace(*req.RuntimeType)
		if !validRuntimeType(runtimeType) {
			return nil, errors.New(errTargetInvalid)
		}
		if runtimeType != RuntimeTypeHybrid {
			var incompatible int64
			if err := m.root().Model(&ServiceInstance{}).Where("service_id = ? AND target_type != ?", row.ID, runtimeType).Count(&incompatible).Error; err != nil {
				return nil, err
			}
			if incompatible > 0 {
				return nil, errors.New(errTargetInvalid)
			}
		}
		updates["runtime_type"] = runtimeType
	}
	if req.Description != nil {
		updates["description"] = *req.Description
	}
	if req.Status != nil {
		updates["status"] = strings.TrimSpace(*req.Status)
	}
	if err := m.root().Model(row).Updates(updates).Error; err != nil {
		return nil, err
	}
	updated, err := m.findService(id, scope)
	if err != nil {
		return nil, err
	}
	resp, err := m.serviceResponse(updated, scope)
	return &resp, err
}

// DeleteService deletes a service when it has no service instances.
func (m *Manager) DeleteService(id uint64, scope *common.DataScopeReq) error {
	return m.deleteServiceWithReferences(id, scope)
}

// ListInstances returns service instances visible in the supplied data scope.
func (m *Manager) ListInstances(q InstanceQuery, scope *common.DataScopeReq) (*InstanceListResponse, error) {
	if m.db == nil {
		return nil, errors.New(errNotInitialized)
	}
	q.Page, q.PageSize = normalizePage(q.Page, q.PageSize)
	db := m.instanceQuery(scope)
	if q.ServiceID > 0 {
		db = db.Where(whereServiceIDEq, q.ServiceID)
	}
	if q.HostID > 0 {
		db = db.Where("host_id = ?", q.HostID)
	}
	if env := strings.TrimSpace(q.Environment); env != "" {
		db = db.Where("environment = ?", env)
	}
	if q.TargetType != "" {
		db = db.Where("target_type = ?", q.TargetType)
	}
	if q.Status != "" {
		db = db.Where(whereStatusEq, q.Status)
	}
	if q.BusinessScopeID > 0 {
		db = db.Where(whereServiceIDIn, m.serviceQuery(scope).
			Where(whereApplicationIDIn, m.applicationsUnderScope(q.BusinessScopeID, scope).Select("id")).Select("id"))
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	var rows []ServiceInstance
	if err := db.Order(orderIDDesc).Offset((q.Page - 1) * q.PageSize).Limit(q.PageSize).Find(&rows).Error; err != nil {
		return nil, err
	}
	hostsByID := m.loadInstanceHostRefs(context.Background(), rows, scope)
	items := make([]InstanceResponse, 0, len(rows))
	for i := range rows {
		item, err := m.instanceResponseWithHosts(context.Background(), &rows[i], scope, hostsByID)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return &InstanceListResponse{Items: items, Total: total, Page: q.Page, PageSize: q.PageSize}, nil
}

// ScopeSummary counts the catalog rows under one business scope. The caller's
// data scope is applied to every count, so the totals never include rows the
// caller cannot read.
func (m *Manager) ScopeSummary(ctx context.Context, scopeID uint64, scope *common.DataScopeReq) (ScopeSummaryResponse, error) {
	if m.db == nil {
		return ScopeSummaryResponse{}, errors.New(errNotInitialized)
	}
	if scopeID == 0 {
		return ScopeSummaryResponse{}, errors.New("business.service.businessScopeRequired")
	}
	db := m.root().WithContext(ctx)
	var summary ScopeSummaryResponse
	if err := db.Model(&Application{}).Scopes(database.WithDataScope(scope)).
		Where(whereBusinessScopeIDEq, scopeID).Count(&summary.Applications).Error; err != nil {
		return summary, err
	}
	scopeApplications := m.root().Model(&Application{}).Scopes(database.WithDataScope(scope)).
		Where(whereBusinessScopeIDEq, scopeID).Select("id")
	if err := db.Model(&Service{}).
		Where(whereApplicationIDIn, scopeApplications).Count(&summary.Services).Error; err != nil {
		return summary, err
	}
	if err := m.instanceQuery(scope).WithContext(ctx).
		Where(whereServiceIDIn, m.root().Model(&Service{}).Where(whereApplicationIDIn, scopeApplications).Select("id")).
		Count(&summary.Instances).Error; err != nil {
		return summary, err
	}
	return summary, nil
}

// CreateInstance creates a VM or Kubernetes-targeted service instance.
func (m *Manager) CreateInstance(ctx context.Context, req CreateInstanceRequest, actor string, scope *common.DataScopeReq) (InstanceRef, error) {
	if m.db == nil {
		return InstanceRef{}, errors.New(errNotInitialized)
	}
	var result InstanceRef
	err := m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		owner, err := m.transactionManager(ctx, tx)
		if err != nil {
			return err
		}
		result, err = owner.createInstance(ctx, req, actor, scope)
		return err
	})
	return result, err
}

func (m *Manager) createInstance(ctx context.Context, req CreateInstanceRequest, actor string, scope *common.DataScopeReq) (InstanceRef, error) {
	serviceRef, err := m.GetService(ctx, req.ServiceID, scope)
	if err != nil {
		return InstanceRef{}, err
	}
	if serviceRef.Status != StatusActive {
		return InstanceRef{}, errors.New("business.service.service_inactive")
	}
	if serviceRef.RuntimeType != RuntimeTypeHybrid && serviceRef.RuntimeType != strings.ToLower(strings.TrimSpace(req.TargetType)) {
		return InstanceRef{}, errors.New(errTargetInvalid)
	}
	req.Environment = strings.TrimSpace(req.Environment)
	if req.Environment == "" {
		return InstanceRef{}, errors.New(errTargetInvalid)
	}
	if err := m.validateInstanceEnvironment(ctx, req.Environment, serviceRef.BusinessScopeID); err != nil {
		return InstanceRef{}, err
	}
	row := ServiceInstance{
		TenantID:  m.TenantOwnerID(),
		ServiceID: req.ServiceID, Environment: req.Environment, TargetType: strings.TrimSpace(req.TargetType),
		HostID: req.HostID, K8sClusterID: req.K8sClusterID, Namespace: strings.TrimSpace(req.Namespace),
		WorkloadKind: strings.TrimSpace(req.WorkloadKind), WorkloadName: strings.TrimSpace(req.WorkloadName),
		DesiredVersion: req.DesiredVersion, Status: req.Status, CreatedBy: actor, UpdatedBy: actor,
	}
	if row.Status == "" {
		row.Status = InstanceStatusActive
	}
	row.DesiredState = DesiredStateStopped
	row.ObservedState = ObservedStateUnknown
	row.HealthState = HealthStateUnknown
	if err := m.validateAndNormalizeTarget(ctx, &row, serviceRef.BusinessScopeID, scope); err != nil {
		return InstanceRef{}, err
	}
	if err := m.ensureTargetUnique(&row); err != nil {
		return InstanceRef{}, err
	}
	if err := m.root().Create(&row).Error; err != nil {
		return InstanceRef{}, err
	}
	return m.instanceRef(&row, serviceRef), nil
}

// validateInstanceEnvironment requires a code from the service scope's active
// environment definitions. Inactive and foreign-scope codes are absent from
// that list. Scopes without definitions keep the legacy dev/test/prod
// vocabulary; existing instances are never re-validated.
func (m *Manager) validateInstanceEnvironment(ctx context.Context, code string, scopeID uint64) error {
	var codes []string
	defined := false
	if m.environmentReader != nil {
		var err error
		codes, defined, err = m.environmentReader.EnvironmentCodes(tenantcontext.With(ctx, m.TenantCtx), scopeID)
		if err != nil {
			return err
		}
	}
	if !defined {
		switch code {
		case "dev", "test", "prod":
			return nil
		}
		return errors.New(errEnvironmentInvalid)
	}
	if slices.Contains(codes, code) {
		return nil
	}
	return errors.New(errEnvironmentInvalid)
}

func validRuntimeType(runtimeType string) bool {
	switch runtimeType {
	case RuntimeTypeVM, RuntimeTypeK8s, RuntimeTypeHybrid:
		return true
	default:
		return false
	}
}

// UpdateInstance updates a service instance visible in the supplied data scope.
func (m *Manager) UpdateInstance(id uint64, req UpdateInstanceRequest, actor string, scope *common.DataScopeReq) (*InstanceResponse, error) {
	return m.UpdateInstanceWithContext(context.Background(), id, req, actor, scope)
}

// UpdateInstanceWithContext serializes catalog edits with owner transitions and
// deployment admission. A supplied lifecycle version is exact, including zero.
func (m *Manager) UpdateInstanceWithContext(ctx context.Context, id uint64, req UpdateInstanceRequest, actor string, scope *common.DataScopeReq) (*InstanceResponse, error) {
	if m.db == nil {
		return nil, errors.New(errNotInitialized)
	}
	var result *InstanceResponse
	err := biztx.ReadCommittedTransaction(ctx, m.db, func(tx *gorm.DB) error {
		owner, err := m.transactionManager(ctx, tx)
		if err != nil {
			return err
		}
		result, err = owner.updateInstance(ctx, id, req, actor, scope)
		return err
	}, nil)
	return result, err
}

func (m *Manager) updateInstance(ctx context.Context, id uint64, req UpdateInstanceRequest, actor string, scope *common.DataScopeReq) (*InstanceResponse, error) {
	row, err := m.findInstance(id, scope)
	if err != nil {
		return nil, err
	}
	if req.ExpectedLifecycleVersion != nil && row.LifecycleVersion != *req.ExpectedLifecycleVersion {
		return nil, errors.New(errStateStale)
	}
	updates := map[string]any{"updated_by": actor, "updated_at": time.Now(), "lifecycle_version": gorm.Expr("lifecycle_version + 1")}
	if req.DesiredVersion != nil {
		updates["desired_version"] = *req.DesiredVersion
	}
	if req.CurrentVersion != nil {
		updates["current_version"] = *req.CurrentVersion
	}
	if req.Status != nil {
		updates["status"] = *req.Status
	}
	if req.Target != nil {
		targetUpdates, err := m.instanceTargetUpdates(ctx, row, *req.Target, scope)
		if err != nil {
			return nil, err
		}
		maps.Copy(updates, targetUpdates)
	}
	result := m.root().Model(row).Where("lifecycle_version = ?", row.LifecycleVersion).Updates(updates)
	if result.Error != nil {
		return nil, result.Error
	}
	if result.RowsAffected != 1 {
		return nil, errors.New(errStateStale)
	}
	updated, err := m.findInstance(id, scope)
	if err != nil {
		return nil, err
	}
	resp, err := m.instanceResponseWithContext(ctx, updated, scope)
	return &resp, err
}

func (m *Manager) instanceTargetUpdates(ctx context.Context, row *ServiceInstance, req InstanceTargetRequest, scope *common.DataScopeReq) (map[string]any, error) {
	svc, err := m.GetService(ctx, row.ServiceID, scope)
	if err != nil {
		return nil, err
	}
	if svc.Status != StatusActive {
		return nil, errors.New("business.service.service_inactive")
	}
	target := *row
	target.TargetType = strings.ToLower(strings.TrimSpace(req.TargetType))
	target.HostID = req.HostID
	target.K8sClusterID = req.K8sClusterID
	target.Namespace = strings.TrimSpace(req.Namespace)
	target.WorkloadKind = strings.TrimSpace(req.WorkloadKind)
	target.WorkloadName = strings.TrimSpace(req.WorkloadName)
	if svc.RuntimeType != RuntimeTypeHybrid && svc.RuntimeType != target.TargetType {
		return nil, errors.New(errTargetInvalid)
	}
	// These owner reads validate the current target projection. The capability
	// does not hold the target owner's lifetime lock through this transaction.
	if err := m.validateAndNormalizeTarget(ctx, &target, svc.BusinessScopeID, scope); err != nil {
		return nil, err
	}
	changed := target.TargetType != row.TargetType || target.HostID != row.HostID || target.K8sClusterID != row.K8sClusterID || target.Namespace != row.Namespace || target.WorkloadKind != row.WorkloadKind || target.WorkloadName != row.WorkloadName
	if changed {
		if row.DesiredState == DesiredStateRunning || row.DesiredState == DesiredStateRetired {
			return nil, errors.New(errTargetConflict)
		}
		switch row.ObservedState {
		case ObservedStateRunning, ObservedStateInstalling, ObservedStateStarting, ObservedStateStopping, ObservedStateUpgrading, ObservedStateRetired:
			return nil, errors.New(errTargetConflict)
		}
		if err := m.checkDeploymentReferences(ctx, row.ServiceID, row.ID, errTargetConflict); err != nil {
			return nil, err
		}
	}
	if err := m.ensureTargetUnique(&target); err != nil {
		return nil, err
	}
	return map[string]any{
		"target_type": target.TargetType, "host_id": target.HostID, "k8s_cluster_id": target.K8sClusterID,
		"namespace": target.Namespace, "workload_kind": target.WorkloadKind, "workload_name": target.WorkloadName,
	}, nil
}

// GetInstance returns a service instance reference visible in the supplied data scope.
func (m *Manager) GetInstance(ctx context.Context, id uint64, scope *common.DataScopeReq) (InstanceRef, error) {
	owner := *m
	owner.db = m.db.WithContext(ctx)
	if owner.TenantCtx == nil {
		owner.TenantCtx = tenantcontext.From(ctx)
	}
	row, err := owner.findInstance(id, scope)
	if err != nil {
		return InstanceRef{}, err
	}
	svc, err := owner.GetService(ctx, row.ServiceID, scope)
	if err != nil {
		return InstanceRef{}, err
	}
	return m.instanceRef(row, svc), nil
}

// DeleteInstance deletes a service instance visible in the supplied data scope.
func (m *Manager) DeleteInstance(id uint64, scope *common.DataScopeReq) error {
	return m.deleteInstanceWithReferences(id, scope)
}

func (m *Manager) validateAndNormalizeTarget(ctx context.Context, row *ServiceInstance, scopeID uint64, dataScope *common.DataScopeReq) error {
	row.TargetType = strings.ToLower(strings.TrimSpace(row.TargetType))
	switch row.TargetType {
	case TargetTypeVM:
		return m.validateVMTarget(ctx, row, scopeID, dataScope)
	case TargetTypeK8s:
		return m.validateK8sTarget(ctx, row, scopeID, dataScope)
	default:
		return errors.New(errTargetInvalid)
	}
}

func (m *Manager) validateVMTarget(ctx context.Context, row *ServiceInstance, scopeID uint64, dataScope *common.DataScopeReq) error {
	if row.HostID == 0 || row.K8sClusterID != 0 || row.Namespace != "" || row.WorkloadKind != "" || row.WorkloadName != "" {
		return errors.New(errTargetInvalid)
	}
	if !m.integrationOn("applications.cmdb.host") || m.cmdbReader == nil {
		return errors.New("business.module_governance.integration_disabled")
	}
	hosts, err := m.cmdbReader.GetByIDs(tenantcontext.With(ctx, m.TenantCtx), bizcap.HostIDsQuery{HostIDs: []uint64{row.HostID}, DataScope: dataScope})
	if err != nil {
		return err
	}
	if len(hosts.Items) != 1 || hosts.Items[0].ID != row.HostID || hosts.Items[0].BusinessScopeID != scopeID {
		return errors.New(errTargetNotFound)
	}
	switch strings.ToLower(strings.TrimSpace(hosts.Items[0].Status)) {
	case "retired", "deleted":
		return errors.New(errTargetNotFound)
	}
	return nil
}

func (m *Manager) validateK8sTarget(ctx context.Context, row *ServiceInstance, scopeID uint64, dataScope *common.DataScopeReq) error {
	if row.K8sClusterID == 0 || row.Namespace == "" || row.WorkloadKind == "" || row.WorkloadName == "" || row.HostID != 0 {
		return errors.New(errTargetInvalid)
	}
	if !m.integrationOn("applications.k8s.target") || m.k8sReader == nil {
		return errors.New("business.module_governance.integration_disabled")
	}
	target, err := m.k8sReader.ResolveTarget(tenantcontext.With(ctx, m.TenantCtx), bizcap.K8sTargetQuery{
		ClusterID: row.K8sClusterID, Namespace: row.Namespace, WorkloadKind: row.WorkloadKind,
		WorkloadName: row.WorkloadName, DataScope: dataScope,
	})
	if err != nil {
		if err.Error() == "business.service.k8s_target_not_found" {
			return errors.New(errTargetNotFound)
		}
		return err
	}
	if target.BusinessScopeID != scopeID || target.ClusterID != row.K8sClusterID || target.Namespace != row.Namespace || !strings.EqualFold(target.WorkloadKind, row.WorkloadKind) || target.WorkloadName != row.WorkloadName {
		return errors.New(errTargetNotFound)
	}
	row.WorkloadKind = target.WorkloadKind
	return nil
}

func (m *Manager) ensureTargetUnique(row *ServiceInstance) error {
	db := m.root().Model(&ServiceInstance{}).Where(whereServiceIDEq, row.ServiceID)
	if row.ID != 0 {
		db = db.Where("id <> ?", row.ID)
	}
	switch row.TargetType {
	case TargetTypeVM:
		db = db.Where("target_type = ? AND host_id = ?", TargetTypeVM, row.HostID)
	case TargetTypeK8s:
		db = db.Where("target_type = ? AND k8s_cluster_id = ? AND namespace = ? AND workload_kind = ? AND workload_name = ?",
			TargetTypeK8s, row.K8sClusterID, row.Namespace, row.WorkloadKind, row.WorkloadName)
	}
	var count int64
	if err := db.Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return errors.New(errTargetConflict)
	}
	return nil
}

func (m *Manager) applicationsUnderScope(scopeID uint64, scope *common.DataScopeReq) *gorm.DB {
	return m.root().Model(&Application{}).Scopes(database.WithDataScope(scope)).Where(whereBusinessScopeIDEq, scopeID)
}

func (m *Manager) serviceQuery(scope *common.DataScopeReq) *gorm.DB {
	db := m.root().Model(&Service{}).Where(whereApplicationIDIn,
		m.root().Model(&Application{}).Scopes(database.WithDataScope(scope)).Select("id"))
	return db
}

func (m *Manager) instanceQuery(scope *common.DataScopeReq) *gorm.DB {
	return m.root().Model(&ServiceInstance{}).Where(whereServiceIDIn,
		m.serviceQuery(scope).Select("id"))
}

func (m *Manager) findApplication(id uint64, scope *common.DataScopeReq) (*Application, error) {
	var row Application
	query := m.root().Model(&Application{}).Scopes(database.WithDataScope(scope))
	if m.lockReads {
		query = query.Clauses(clause.Locking{Strength: "UPDATE"})
	}
	// gosec S3649: use an explicit ? placeholder instead of the First(dest, pk)
	// shorthand so the parameterized form is evident to static analysis.
	if err := query.Where("id = ?", id).First(&row).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New(errApplicationNotFound)
		}
		return nil, err
	}
	return &row, nil
}

func (m *Manager) findService(id uint64, scope *common.DataScopeReq) (*Service, error) {
	var row Service
	query := m.serviceQuery(scope)
	if m.lockReads {
		// Do not authorize through a snapshot subquery after waiting on an owner
		// lock. Read the parent with its current scoped row below.
		query = m.root().Model(&Service{}).Clauses(clause.Locking{Strength: "UPDATE"})
	}
	if err := query.First(&row, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New(errServiceNotFound)
		}
		return nil, err
	}
	if m.lockReads {
		if _, err := m.findApplication(row.ApplicationID, scope); err != nil {
			if err.Error() == errApplicationNotFound {
				return nil, errors.New(errServiceNotFound)
			}
			return nil, err
		}
	}
	return &row, nil
}

func (m *Manager) findInstance(id uint64, scope *common.DataScopeReq) (*ServiceInstance, error) {
	var row ServiceInstance
	query := m.instanceQuery(scope)
	if m.lockReads {
		query = m.root().Model(&ServiceInstance{}).Clauses(clause.Locking{Strength: "UPDATE"})
	}
	if err := query.First(&row, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New(errInstanceNotFound)
		}
		return nil, err
	}
	if m.lockReads {
		if _, err := m.findService(row.ServiceID, scope); err != nil {
			if err.Error() == errServiceNotFound {
				return nil, errors.New(errInstanceNotFound)
			}
			return nil, err
		}
	}
	return &row, nil
}

func (m *Manager) applicationResponse(row *Application) (ApplicationResponse, error) {
	var count int64
	if err := m.root().Model(&Service{}).Where(whereApplicationIDEq, row.ID).Count(&count).Error; err != nil {
		return ApplicationResponse{}, err
	}
	return ApplicationResponse{ID: row.ID, Code: row.Code, Name: row.Name, BusinessScopeID: row.BusinessScopeID, BusinessScopeName: row.BusinessScopeName, DeptID: row.DeptID, Status: row.Status, Owner: row.Owner, Remark: row.Remark, ServiceCount: count, CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt}, nil
}

func (m *Manager) serviceResponse(row *Service, scope *common.DataScopeReq) (ServiceResponse, error) {
	app, err := m.findApplication(row.ApplicationID, scope)
	if err != nil {
		return ServiceResponse{}, err
	}
	var count int64
	if err := m.root().Model(&ServiceInstance{}).Where(whereServiceIDEq, row.ID).Count(&count).Error; err != nil {
		return ServiceResponse{}, err
	}
	return ServiceResponse{ID: row.ID, ApplicationID: row.ApplicationID, ApplicationCode: app.Code, ApplicationName: app.Name, BusinessScopeID: app.BusinessScopeID, Code: row.Code, Name: row.Name, RuntimeType: row.RuntimeType, Description: row.Description, Status: row.Status, InstanceCount: count, CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt}, nil
}

func (m *Manager) instanceResponse(row *ServiceInstance, scope *common.DataScopeReq) (InstanceResponse, error) {
	return m.instanceResponseWithContext(context.Background(), row, scope)
}

func (m *Manager) instanceResponseWithContext(ctx context.Context, row *ServiceInstance, scope *common.DataScopeReq) (InstanceResponse, error) {
	hostsByID := m.loadInstanceHostRefs(ctx, []ServiceInstance{*row}, scope)
	return m.instanceResponseWithHosts(ctx, row, scope, hostsByID)
}

func (m *Manager) instanceResponseWithHosts(ctx context.Context, row *ServiceInstance, scope *common.DataScopeReq, hostsByID map[uint64]bizcap.HostRef) (InstanceResponse, error) {
	normalizeInstanceState(row)
	svc, err := m.GetService(ctx, row.ServiceID, scope)
	if err != nil {
		return InstanceResponse{}, err
	}
	hostName := ""
	hostIP := ""
	if row.TargetType == TargetTypeVM && row.HostID > 0 {
		if h, ok := hostsByID[row.HostID]; ok {
			hostName = h.Hostname
			hostIP = h.IP
		}
	}
	return InstanceResponse{ID: row.ID, ServiceID: row.ServiceID, ServiceCode: svc.Code, ServiceName: svc.Name, ApplicationID: svc.ApplicationID, BusinessScopeID: svc.BusinessScopeID, DeptID: svc.DeptID, Environment: row.Environment, TargetType: row.TargetType, HostID: row.HostID, HostName: hostName, HostIP: hostIP, K8sClusterID: row.K8sClusterID, Namespace: row.Namespace, WorkloadKind: row.WorkloadKind, WorkloadName: row.WorkloadName, DesiredVersion: row.DesiredVersion, CurrentVersion: row.CurrentVersion, RollbackVersion: row.RollbackVersion, DesiredState: row.DesiredState, ObservedState: row.ObservedState, HealthState: row.HealthState, HealthObservedAt: row.HealthObservedAt, HealthMessage: row.HealthMessage, HealthRevision: row.HealthRevision, LastTransitionID: row.LastTransitionID, LastTransitionAt: row.LastTransitionAt, LifecycleVersion: row.LifecycleVersion, Status: row.Status, CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt}, nil
}

func (m *Manager) loadInstanceHostRefs(ctx context.Context, rows []ServiceInstance, scope *common.DataScopeReq) map[uint64]bizcap.HostRef {
	result := make(map[uint64]bizcap.HostRef)
	if m.cmdbReader == nil || len(rows) == 0 {
		return result
	}
	hostIDs := make([]uint64, 0, len(rows))
	seen := make(map[uint64]struct{}, len(rows))
	for i := range rows {
		if rows[i].TargetType != TargetTypeVM || rows[i].HostID == 0 {
			continue
		}
		if _, ok := seen[rows[i].HostID]; ok {
			continue
		}
		seen[rows[i].HostID] = struct{}{}
		hostIDs = append(hostIDs, rows[i].HostID)
	}
	if len(hostIDs) == 0 {
		return result
	}
	page, err := m.cmdbReader.GetByIDs(tenantcontext.With(ctx, m.TenantCtx), bizcap.HostIDsQuery{
		HostIDs:   hostIDs,
		DataScope: scope,
	})
	if err != nil {
		return result
	}
	for _, h := range page.Items {
		result[h.ID] = h
	}
	return result
}

func (m *Manager) instanceRef(row *ServiceInstance, svc ServiceRef) InstanceRef {
	normalizeInstanceState(row)
	return InstanceRef{ID: row.ID, ServiceID: row.ServiceID, ApplicationID: svc.ApplicationID, BusinessScopeID: svc.BusinessScopeID, DeptID: svc.DeptID, Environment: row.Environment, TargetType: row.TargetType, HostID: row.HostID, K8sClusterID: row.K8sClusterID, Namespace: row.Namespace, WorkloadKind: row.WorkloadKind, WorkloadName: row.WorkloadName, DesiredVersion: row.DesiredVersion, CurrentVersion: row.CurrentVersion, RollbackVersion: row.RollbackVersion, DesiredState: row.DesiredState, ObservedState: row.ObservedState, HealthState: row.HealthState, HealthMessage: row.HealthMessage, HealthRevision: row.HealthRevision, LastTransitionID: row.LastTransitionID, LifecycleVersion: row.LifecycleVersion, Status: row.Status}
}

func normalizeInstanceState(row *ServiceInstance) {
	if row.DesiredState == "" {
		row.DesiredState = DesiredStateStopped
	}
	if row.ObservedState == "" {
		row.ObservedState = ObservedStateUnknown
	}
	if row.HealthState == "" {
		row.HealthState = HealthStateUnknown
	}
}

func normalizePage(page, size int) (int, int) {
	if page <= 0 {
		page = 1
	}
	if size <= 0 || size > 100 {
		size = 20
	}
	return page, size
}

func bizScopeDeptID(ref bizcap.BizScopeRef, scope *common.DataScopeReq) uint64 {
	if ref.DeptID > 0 {
		return ref.DeptID
	}
	if scope != nil && scope.DeptID > 0 && !scope.IsAdmin && scope.Mode == common.DataScopeModeDept {
		return scope.DeptID
	}
	// BizScopeRef intentionally stays a small cross-module contract. When the
	// owner does not expose dept_id, the request scope is the only safe fallback.
	if scope != nil && scope.DeptID > 0 {
		return scope.DeptID
	}
	return 0
}

var _ Reader = (*Manager)(nil)
var _ InstanceCreator = (*Manager)(nil)
