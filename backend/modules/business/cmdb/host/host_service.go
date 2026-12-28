package host

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"net"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"golang.org/x/crypto/ssh"
	"gorm.io/datatypes"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	idWhereClause                   = "id = ?"
	stateVersionIncrementExpr       = "state_version + 1"
	collectExecutionFailedKey       = "business.cmdb.collect.executionFailed"
	defaultSSHCollectCommandTimeout = 30 * time.Second
	errHostNotFound                 = "business.cmdb.host.notFound"
	maxAgentReportComponents        = 100
)

// ResolvedSSHCredential holds decrypted SSH credentials resolved from a
// credential store for a single host collection request.
type ResolvedSSHCredential struct {
	Username   string
	AuthMode   string
	Password   string
	PrivateKey string
}

// CredentialResolver resolves an optional credential reference by ID within the
// caller's tenant and DataScope.
type CredentialResolver interface {
	ResolveHostCredential(ctx context.Context, credentialID, hostBusinessScopeID uint64, dataScope *common.DataScopeReq) (ResolvedSSHCredential, error)
}

func hostKeyCallback(expectedFingerprint string) ssh.HostKeyCallback {
	return func(hostname string, remote net.Addr, key ssh.PublicKey) error {
		if strings.TrimSpace(ssh.FingerprintSHA256(key)) != strings.TrimSpace(expectedFingerprint) {
			return errors.New("business.cmdb.collect.sshHostKeyMismatch")
		}
		return nil
	}
}

type HostService struct {
	tenant.Scoper
	db                 *gorm.DB
	bizScopeReader     bizcap.BizScopeReader
	serviceRefs        bizcap.ServiceInstanceReferenceReader
	credentialResolver CredentialResolver
	// configReader is the injected platform config seam for SSH-collect settings
	// (design §11.2). A nil reader disables externalization and falls back to the
	// documented defaults (10s / 22) — identical to the pre-configuration
	// behavior. It must be a tenant-scoped view consistent with the host's
	// owning tenant; see SetConfigReader.
	configReader ConfigReader
	// integrationEnabled is the optional composition-root gate for optional
	// integrations such as cmdb.bizscope.ownership. Nil means enabled.
	integrationEnabled func(string) bool
}

// NewHostService creates the CMDB host service with its optional BizScope reader.
func NewHostService(db *gorm.DB, readers ...bizcap.BizScopeReader) *HostService {
	service := &HostService{db: db}
	if len(readers) > 0 {
		service.bizScopeReader = readers[0]
	}
	return service
}

// WithTenantContext binds the request tenant to a shallow clone. The receiver
// is shared by every request, so the context is never set on it directly.
func (s *HostService) WithTenantContext(ctx *tenant.Context) *HostService {
	clone := *s
	clone.Scoper = tenant.Scoper{TenantCtx: ctx}
	return &clone
}

// SetConfigReader injects the platform config reader used to externalize
// SSH-collect settings (cmdb.ssh.collect_timeout / cmdb.ssh.default_port). The
// reader should be a tenant-scoped setting view so config resolution stays
// consistent with the host's owning tenant. A nil reader keeps the documented
// defaults. Wiring it at assembly is the business-owner's seam, outside cmdb.
func (s *HostService) SetConfigReader(reader ConfigReader) {
	s.configReader = reader
}

// SetServiceInstanceReferenceReader configures the owner-module reader used before host retirement.
func (s *HostService) SetServiceInstanceReferenceReader(reader bizcap.ServiceInstanceReferenceReader) {
	s.serviceRefs = reader
}

// SetCredentialResolver configures the optional credential resolver used when Collect passes credentialId.
func (s *HostService) SetCredentialResolver(resolver CredentialResolver) {
	s.credentialResolver = resolver
}

// SetIntegrationEnabledChecker installs the composition-root integration gate.
func (s *HostService) SetIntegrationEnabledChecker(checker func(string) bool) {
	s.integrationEnabled = checker
}

func (s *HostService) ownershipIntegrationEnabled() bool {
	if s.integrationEnabled == nil {
		return true
	}
	return s.integrationEnabled("cmdb.bizscope.ownership")
}

func (s *HostService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.AutoMigrate(&Host{}, &CollectionRun{})
}

func (s *HostService) hostQuery(dataScope *common.DataScopeReq) *gorm.DB {
	return s.Scoped(s.db.Model(&Host{})).Scopes(database.WithDataScope(dataScope))
}

// LookupHosts satisfies bizcap.HostLookupReader for optional integrations that
// need host existence and minimal identity instead of holding HostService.
func (s *HostService) LookupHosts(ctx context.Context, req bizcap.HostLookupQuery) (bizcap.HostPage, error) {
	owner := s
	if req.TenantCtx != nil {
		owner = s.WithTenantContext(req.TenantCtx)
	}
	page := req.Page
	if page <= 0 {
		page = 1
	}
	pageSize := req.PageSize
	if pageSize <= 0 {
		pageSize = 1
	}
	resp, err := owner.List(HostListQuery{Keyword: req.Keyword, Page: page, PageSize: pageSize}, req.DataScope)
	if err != nil {
		return bizcap.HostPage{}, err
	}
	items := make([]bizcap.HostRef, 0, len(resp.Items))
	for _, row := range resp.Items {
		items = append(items, bizcap.HostRef{
			ID: row.ID, Hostname: row.Hostname, IP: row.IP, SSHPort: row.SSHPort,
			OS: row.OS, Status: row.Status, BusinessScopeID: row.BusinessScopeID, DeptID: row.DeptID,
		})
	}
	return bizcap.HostPage{Items: items, Total: resp.Total}, nil
}

var _ bizcap.HostLookupReader = (*HostService)(nil)

func (s *HostService) List(query HostListQuery, dataScope *common.DataScopeReq) (*HostListResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if query.Page <= 0 {
		query.Page = 1
	}
	if query.PageSize <= 0 || query.PageSize > 100 {
		query.PageSize = 10
	}

	db, err := s.filteredHostQuery(query, dataScope)
	if err != nil {
		return nil, err
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}

	ordered, err := applyHostListOrder(db, query)
	if err != nil {
		return nil, err
	}
	var hosts []Host
	offset := (query.Page - 1) * query.PageSize
	if err := ordered.Offset(offset).Limit(query.PageSize).Find(&hosts).Error; err != nil {
		return nil, err
	}

	groupIndex, err := s.loadGroupIndex()
	if err != nil {
		return nil, err
	}
	items := make([]HostResponse, len(hosts))
	for i, h := range hosts {
		items[i] = hostToResponse(&h, groupIndex)
	}

	// 更新主机状态统计 metrics
	UpdateHostStatusMetrics(hosts)

	return &HostListResponse{Items: items, Total: total, Page: query.Page, PageSize: query.PageSize}, nil
}

// filteredHostQuery applies the tenant/DataScope predicates plus every
// server-side list filter. Filtering never widens the caller's visible set.
func (s *HostService) filteredHostQuery(query HostListQuery, dataScope *common.DataScopeReq) (*gorm.DB, error) {
	db := applyHostListFilters(s.hostQuery(dataScope), query)
	if query.GroupID == 0 {
		return db, nil
	}
	memberIDs, err := s.resolveGroupMemberIDs(query, dataScope)
	if err != nil {
		return nil, err
	}
	if len(memberIDs) == 0 {
		return db.Where("1 = 0"), nil
	}
	return db.Where("id IN ?", memberIDs), nil
}

func applyHostListFilters(db *gorm.DB, query HostListQuery) *gorm.DB {
	if keyword := strings.TrimSpace(query.Keyword); keyword != "" {
		like := "%" + common.EscapeLikePattern(keyword) + "%"
		db = db.Where("(hostname LIKE ? OR ip LIKE ?)", like, like)
	}
	if status := strings.TrimSpace(query.Status); status != "" {
		db = db.Where("status = ?", status)
	}
	if lifecycle := strings.TrimSpace(query.LifecycleState); lifecycle != "" {
		db = db.Where("lifecycle_state = ?", lifecycle)
	}
	if connectivity := strings.TrimSpace(query.ConnectivityState); connectivity != "" {
		db = db.Where("connectivity_state = ?", connectivity)
	}
	if source := strings.TrimSpace(query.SourceType); source != "" {
		db = db.Where("source_type = ?", source)
	}
	if osName := strings.ToLower(strings.TrimSpace(query.OS)); osName != "" {
		db = db.Where("os = ?", osName)
	}
	if query.BusinessScopeID > 0 {
		db = db.Where("business_scope_id = ?", query.BusinessScopeID)
	}
	if query.DeptID > 0 {
		db = db.Where("dept_id = ?", query.DeptID)
	}
	if labelKey := strings.TrimSpace(query.LabelKey); labelKey != "" {
		candidate := map[string]string{"key": labelKey}
		if labelValue := strings.TrimSpace(query.LabelValue); labelValue != "" {
			candidate["val"] = labelValue
		}
		payload, _ := json.Marshal(candidate)
		db = db.Where("JSON_CONTAINS(label_values, ?)", string(payload))
	}
	return db
}

const (
	hostOrderIDAsc                    = "id ASC"
	hostOrderIDDesc                   = "id DESC"
	hostOrderHostnameAsc              = "hostname ASC, id DESC"
	hostOrderHostnameDesc             = "hostname DESC, id DESC"
	hostOrderIPAsc                    = "ip ASC, id DESC"
	hostOrderIPDesc                   = "ip DESC, id DESC"
	hostOrderOSAsc                    = "os ASC, id DESC"
	hostOrderOSDesc                   = "os DESC, id DESC"
	hostOrderStatusAsc                = "status ASC, id DESC"
	hostOrderStatusDesc               = "status DESC, id DESC"
	hostOrderLifecycleStateAsc        = "lifecycle_state ASC, id DESC"
	hostOrderLifecycleStateDesc       = "lifecycle_state DESC, id DESC"
	hostOrderConnectivityStateAsc     = "connectivity_state ASC, id DESC"
	hostOrderConnectivityStateDesc    = "connectivity_state DESC, id DESC"
	hostOrderSourceTypeAsc            = "source_type ASC, id DESC"
	hostOrderSourceTypeDesc           = "source_type DESC, id DESC"
	hostOrderSSHPortAsc               = "ssh_port ASC, id DESC"
	hostOrderSSHPortDesc              = "ssh_port DESC, id DESC"
	hostOrderCPUCoresAsc              = "cpu_cores ASC, id DESC"
	hostOrderCPUCoresDesc             = "cpu_cores DESC, id DESC"
	hostOrderMemoryGbAsc              = "memory_gb ASC, id DESC"
	hostOrderMemoryGbDesc             = "memory_gb DESC, id DESC"
	hostOrderDiskGbAsc                = "disk_gb ASC, id DESC"
	hostOrderDiskGbDesc               = "disk_gb DESC, id DESC"
	hostOrderBusinessScopeNameAsc     = "business_scope_name ASC, id DESC"
	hostOrderBusinessScopeNameDesc    = "business_scope_name DESC, id DESC"
	hostOrderConnectivityObservedAsc  = "connectivity_observed_at ASC, id DESC"
	hostOrderConnectivityObservedDesc = "connectivity_observed_at DESC, id DESC"
	hostOrderCreatedAtAsc             = "created_at ASC, id DESC"
	hostOrderCreatedAtDesc            = "created_at DESC, id DESC"
	hostOrderUpdatedAtAsc             = "updated_at ASC, id DESC"
	hostOrderUpdatedAtDesc            = "updated_at DESC, id DESC"
)

func orderHostListPrimary(db *gorm.DB, key string) (*gorm.DB, bool) {
	switch key {
	case "id:asc":
		return db.Order(hostOrderIDAsc), true
	case "id:desc":
		return db.Order(hostOrderIDDesc), true
	case "hostname:asc":
		return db.Order(hostOrderHostnameAsc), true
	case "hostname:desc":
		return db.Order(hostOrderHostnameDesc), true
	case "ip:asc":
		return db.Order(hostOrderIPAsc), true
	case "ip:desc":
		return db.Order(hostOrderIPDesc), true
	case "os:asc":
		return db.Order(hostOrderOSAsc), true
	case "os:desc":
		return db.Order(hostOrderOSDesc), true
	case "status:asc":
		return db.Order(hostOrderStatusAsc), true
	case "status:desc":
		return db.Order(hostOrderStatusDesc), true
	case "lifecycleState:asc":
		return db.Order(hostOrderLifecycleStateAsc), true
	case "lifecycleState:desc":
		return db.Order(hostOrderLifecycleStateDesc), true
	case "connectivityState:asc":
		return db.Order(hostOrderConnectivityStateAsc), true
	case "connectivityState:desc":
		return db.Order(hostOrderConnectivityStateDesc), true
	case "sourceType:asc":
		return db.Order(hostOrderSourceTypeAsc), true
	case "sourceType:desc":
		return db.Order(hostOrderSourceTypeDesc), true
	case "sshPort:asc":
		return db.Order(hostOrderSSHPortAsc), true
	case "sshPort:desc":
		return db.Order(hostOrderSSHPortDesc), true
	case "cpuCores:asc":
		return db.Order(hostOrderCPUCoresAsc), true
	case "cpuCores:desc":
		return db.Order(hostOrderCPUCoresDesc), true
	case "memoryGb:asc":
		return db.Order(hostOrderMemoryGbAsc), true
	case "memoryGb:desc":
		return db.Order(hostOrderMemoryGbDesc), true
	case "diskGb:asc":
		return db.Order(hostOrderDiskGbAsc), true
	case "diskGb:desc":
		return db.Order(hostOrderDiskGbDesc), true
	default:
		return nil, false
	}
}

func orderHostListSecondary(db *gorm.DB, key string) (*gorm.DB, bool) {
	switch key {
	case "businessScopeName:asc":
		return db.Order(hostOrderBusinessScopeNameAsc), true
	case "businessScopeName:desc":
		return db.Order(hostOrderBusinessScopeNameDesc), true
	case "connectivityObserved:asc":
		return db.Order(hostOrderConnectivityObservedAsc), true
	case "connectivityObserved:desc":
		return db.Order(hostOrderConnectivityObservedDesc), true
	case "createdAt:asc":
		return db.Order(hostOrderCreatedAtAsc), true
	case "createdAt:desc":
		return db.Order(hostOrderCreatedAtDesc), true
	case "updatedAt:asc":
		return db.Order(hostOrderUpdatedAtAsc), true
	case "updatedAt:desc":
		return db.Order(hostOrderUpdatedAtDesc), true
	default:
		return nil, false
	}
}

func applyHostListOrder(db *gorm.DB, query HostListQuery) (*gorm.DB, error) {
	sortBy := strings.TrimSpace(query.SortBy)
	if sortBy == "" {
		return db.Order(hostOrderIDDesc), nil
	}
	order := strings.ToLower(strings.TrimSpace(query.SortOrder))
	if order == "" {
		order = "asc"
	}
	if order != "asc" && order != "desc" {
		return nil, errors.New("common.param_invalid")
	}
	key := sortBy + ":" + order
	if result, ok := orderHostListPrimary(db, key); ok {
		return result, nil
	}
	if result, ok := orderHostListSecondary(db, key); ok {
		return result, nil
	}
	return nil, errors.New("common.param_invalid")
}

func (s *HostService) resolveGroupMemberIDs(query HostListQuery, dataScope *common.DataScopeReq) ([]uint64, error) {
	index, err := s.loadGroupIndex()
	if err != nil {
		return nil, err
	}
	group, ok := index.groupsByID[query.GroupID]
	if !ok {
		return nil, errors.New("business.cmdb.group.notFound")
	}
	candidateQuery := applyHostListFilters(s.hostQuery(dataScope), HostListQuery{
		Keyword:           query.Keyword,
		Status:            query.Status,
		LifecycleState:    query.LifecycleState,
		ConnectivityState: query.ConnectivityState,
		SourceType:        query.SourceType,
		OS:                query.OS,
		BusinessScopeID:   query.BusinessScopeID,
		DeptID:            query.DeptID,
		LabelKey:          query.LabelKey,
		LabelValue:        query.LabelValue,
	})
	var candidates []Host
	if err := candidateQuery.Select("id, label_values").Find(&candidates).Error; err != nil {
		return nil, err
	}
	memberIDs := make([]uint64, 0, len(candidates))
	for _, candidate := range candidates {
		if hostGroupConditionChainMatchesLabel(group, index.groupsByID, candidate.LabelValues) {
			memberIDs = append(memberIDs, candidate.ID)
		}
	}
	return memberIDs, nil
}

func (s *HostService) GetByID(id uint64, dataScope *common.DataScopeReq) (*HostResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var host Host
	if err := s.hostQuery(dataScope).First(&host, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New(errHostNotFound)
		}
		return nil, err
	}
	groupIndex, err := s.loadGroupIndex()
	if err != nil {
		return nil, err
	}
	resp := hostToResponse(&host, groupIndex)
	return &resp, nil
}

func firstHostDataScope(dataScopes []*common.DataScopeReq) *common.DataScopeReq {
	if len(dataScopes) == 0 {
		return nil
	}
	return dataScopes[0]
}

func validateHostDept(requested uint64, dataScope *common.DataScopeReq) (uint64, error) {
	if isUnrestrictedHostDataScope(dataScope) {
		return requested, nil
	}
	allowed := allowedHostDeptIDs(dataScope)
	if len(allowed) == 0 {
		return 0, errors.New("permission.denied")
	}
	target := requested
	if target == 0 {
		target = dataScope.DeptID
	}
	if target > 0 && slices.Contains(allowed, target) {
		return target, nil
	}
	return 0, errors.New("permission.denied")
}

func isUnrestrictedHostDataScope(dataScope *common.DataScopeReq) bool {
	return dataScope == nil || dataScope.IsAdmin || dataScope.Mode == "" || dataScope.Mode == common.DataScopeModeAll
}

func allowedHostDeptIDs(dataScope *common.DataScopeReq) []uint64 {
	if len(dataScope.DeptIDs) == 0 && dataScope.DeptID > 0 {
		return []uint64{dataScope.DeptID}
	}
	return dataScope.DeptIDs
}

// Create registers a new CMDB host within the caller's tenant and data scope.
func (s *HostService) Create(req CreateHostRequest, createdBy string, dataScopes ...*common.DataScopeReq) (*HostResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	normalizeHostCreateRequest(&req)
	if err := validateHostCreateRequest(req); err != nil {
		return nil, err
	}
	dataScope := firstHostDataScope(dataScopes)
	deptID, err := validateHostDept(req.DeptID, dataScope)
	if err != nil {
		return nil, err
	}
	if s.ipExists(req.IP, 0) {
		return nil, errors.New("business.cmdb.host.ipExists")
	}

	labelsJSON, _ := json.Marshal(req.Labels)
	businessScopeID := req.BusinessScopeID
	businessScopeCode := ""
	businessScopeName := ""
	status := "pending"
	if businessScopeID > 0 {
		scopeRecord, err := s.getBusinessScope(businessScopeID, dataScope)
		if err != nil {
			return nil, err
		}
		businessScopeCode = scopeRecord.Code
		businessScopeName = scopeRecord.Name
		status = "assigned"
	}
	if err := s.validateDefaultCredential(req.DefaultCredentialRefID, businessScopeID, dataScope); err != nil {
		return nil, err
	}
	host := Host{
		TenantID:               s.TenantOwnerID(),
		Hostname:               req.Hostname,
		IP:                     req.IP,
		SSHPort:                req.SSHPort,
		DefaultCredentialRefID: req.DefaultCredentialRefID,
		OS:                     req.OS,
		OSVersion:              req.OSVersion,
		CPUCores:               req.CPUCores,
		MemoryGB:               req.MemoryGB,
		DiskGB:                 req.DiskGB,
		LabelValues:            datatypes.JSON(labelsJSON),
		BusinessScopeID:        businessScopeID,
		BusinessScopeCode:      businessScopeCode,
		BusinessScopeName:      businessScopeName,
		DeptID:                 deptID,
		Owner:                  req.Owner,
		Remark:                 req.Remark,
		Status:                 status,
		LifecycleState:         status,
		ConnectivityState:      HostConnectivityUnknown,
		SourceType:             HostSourceManual,
		StateVersion:           1,
		CreatedBy:              createdBy,
		UpdatedBy:              createdBy,
	}
	if host.SSHPort == 0 {
		// No explicit port: persist the platform-configured default (fallback 22)
		// so the externalized cmdb.ssh.default_port actually reaches the host's
		// dial address. A persisted port is always >0, which effectiveSSHPort
		// defers to, so materializing the default here is the only path that
		// makes the config default take effect at runtime.
		host.SSHPort = s.defaultSSHPort()
	}

	if err := s.db.Create(&host).Error; err != nil {
		RecordHostOperation("create", "failed")
		return nil, err
	}

	// 记录创建成功和主机指标
	RecordHostOperation("create", "success")
	RecordHostMetrics(&host)

	groupIndex, err := s.loadGroupIndex()
	if err != nil {
		return nil, err
	}
	resp := hostToResponse(&host, groupIndex)
	return &resp, nil
}

func (s *HostService) Update(id uint64, req UpdateHostRequest, updatedBy string, dataScope *common.DataScopeReq) (*HostResponse, error) {
	if req.BusinessScopeID != nil {
		return nil, errors.New("business.cmdb.host.ownershipCommandRequired")
	}
	normalizeHostUpdateRequest(&req)
	if err := validateHostUpdateRequest(req); err != nil {
		return nil, err
	}
	host, err := s.findHostForUpdate(id, dataScope)
	if err != nil {
		return nil, err
	}
	if req.ExpectedStateVersion > 0 && host.StateVersion != req.ExpectedStateVersion {
		return nil, errors.New(errHostStateStale)
	}
	updates, err := s.buildHostUpdates(id, req, host, dataScope)
	if err != nil {
		return nil, err
	}
	updates["updated_by"] = updatedBy
	updates["updated_at"] = time.Now()
	updates["state_version"] = gorm.Expr(stateVersionIncrementExpr)

	query := s.hostQuery(dataScope).Where(idWhereClause, id)
	if req.ExpectedStateVersion > 0 {
		query = query.Where("state_version = ?", req.ExpectedStateVersion)
	}
	result := query.Updates(updates)
	if result.Error != nil {
		return nil, result.Error
	}
	if result.RowsAffected != 1 {
		return nil, errors.New(errHostStateStale)
	}
	return s.finishHostResponse(host, id, dataScope)
}

func (s *HostService) findHostForUpdate(id uint64, dataScope *common.DataScopeReq) (*Host, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var host Host
	if err := s.hostQuery(dataScope).First(&host, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New(errHostNotFound)
		}
		return nil, err
	}
	return &host, nil
}

func (s *HostService) buildHostUpdates(id uint64, req UpdateHostRequest, current *Host, dataScope *common.DataScopeReq) (map[string]interface{}, error) {
	updates := map[string]interface{}{}
	if err := s.applyHostIPUpdate(updates, req, id); err != nil {
		return nil, err
	}
	if err := s.applyHostScopeUpdate(updates, req, current.Status, dataScope); err != nil {
		return nil, err
	}
	effectiveScopeID := current.BusinessScopeID
	if req.BusinessScopeID != nil {
		effectiveScopeID = *req.BusinessScopeID
	}
	if req.DefaultCredentialRefID != nil {
		if err := s.validateDefaultCredential(*req.DefaultCredentialRefID, effectiveScopeID, dataScope); err != nil {
			return nil, err
		}
	}
	if err := applyHostScalarUpdates(updates, req, dataScope); err != nil {
		return nil, err
	}
	return updates, nil
}

func (s *HostService) validateDefaultCredential(credID, businessScopeID uint64, dataScope *common.DataScopeReq) error {
	if credID == 0 {
		return nil
	}
	if s.credentialResolver == nil {
		return errors.New("business.cmdb.collect.credentialResolverNotConfigured")
	}
	_, err := s.credentialResolver.ResolveHostCredential(
		tenantcontext.With(context.Background(), s.TenantCtx),
		credID,
		businessScopeID,
		dataScope,
	)
	return err
}

func (s *HostService) applyHostIPUpdate(updates map[string]interface{}, req UpdateHostRequest, id uint64) error {
	if req.IP == nil {
		return nil
	}
	if s.ipExists(*req.IP, id) {
		return errors.New("business.cmdb.host.ipExists")
	}
	updates["ip"] = *req.IP
	return nil
}

func (s *HostService) applyHostScopeUpdate(updates map[string]interface{}, req UpdateHostRequest, currentStatus string, dataScope *common.DataScopeReq) error {
	if req.BusinessScopeID == nil {
		return nil
	}
	if *req.BusinessScopeID == 0 {
		updates["business_scope_id"] = uint64(0)
		updates["business_scope_code"] = ""
		updates["business_scope_name"] = ""
		updates["default_credential_ref_id"] = uint64(0)
		if currentStatus == "assigned" {
			updates["status"] = "pending"
		}
		return nil
	}
	scopeRecord, err := s.getBusinessScope(*req.BusinessScopeID, dataScope)
	if err != nil {
		return err
	}
	updates["business_scope_id"] = scopeRecord.ID
	updates["business_scope_code"] = scopeRecord.Code
	updates["business_scope_name"] = scopeRecord.Name
	if currentStatus == "pending" || currentStatus == "" {
		updates["status"] = "assigned"
	}
	return nil
}

func applyHostScalarUpdates(updates map[string]interface{}, req UpdateHostRequest, dataScope *common.DataScopeReq) error {
	if req.Hostname != nil {
		updates["hostname"] = *req.Hostname
	}
	if req.SSHPort != nil {
		updates["ssh_port"] = *req.SSHPort
	}
	if req.DefaultCredentialRefID != nil {
		updates["default_credential_ref_id"] = *req.DefaultCredentialRefID
	}
	if req.OS != nil {
		updates["os"] = *req.OS
	}
	if req.OSVersion != nil {
		updates["os_version"] = *req.OSVersion
	}
	if req.CPUCores != nil {
		updates["cpu_cores"] = *req.CPUCores
	}
	if req.MemoryGB != nil {
		updates["memory_gb"] = *req.MemoryGB
	}
	if req.DiskGB != nil {
		updates["disk_gb"] = *req.DiskGB
	}
	if req.Labels != nil {
		labelsJSON, _ := json.Marshal(*req.Labels)
		updates["label_values"] = datatypes.JSON(labelsJSON)
	}
	if req.DeptID != nil {
		deptID, err := validateHostDept(*req.DeptID, dataScope)
		if err != nil {
			return err
		}
		updates["dept_id"] = deptID
	}
	if req.Owner != nil {
		updates["owner"] = *req.Owner
	}
	if req.Remark != nil {
		updates["remark"] = *req.Remark
	}
	return nil
}

func (s *HostService) finishHostResponse(host *Host, id uint64, dataScope *common.DataScopeReq) (*HostResponse, error) {
	if err := s.hostQuery(dataScope).First(host, id).Error; err != nil {
		return nil, err
	}
	groupIndex, err := s.loadGroupIndex()
	if err != nil {
		return nil, err
	}
	resp := hostToResponse(host, groupIndex)
	return &resp, nil
}

func (s *HostService) Delete(id uint64, dataScope *common.DataScopeReq) error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	if s.serviceRefs != nil {
		active, err := s.serviceRefs.HasActiveHostReferences(tenantcontext.With(context.Background(), s.TenantCtx), id, dataScope)
		if err != nil {
			return err
		}
		if active {
			return errors.New("business.cmdb.host.activeServiceReference")
		}
	}
	result := s.hostQuery(dataScope).Where(idWhereClause, id).Delete(&Host{})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errors.New(errHostNotFound)
	}
	return nil
}

func effectiveCollectCredentialID(req CollectRequest, host *Host) uint64 {
	if req.CredentialID > 0 {
		return req.CredentialID
	}
	if strings.TrimSpace(req.SSHUser) == "" && host != nil && host.DefaultCredentialRefID > 0 {
		return host.DefaultCredentialRefID
	}
	return 0
}

func (s *HostService) resolveCollectAuth(req CollectRequest, host *Host, dataScope *common.DataScopeReq) (string, []ssh.AuthMethod, error) {
	effectiveCredID := effectiveCollectCredentialID(req, host)
	if effectiveCredID > 0 {
		if s.credentialResolver == nil {
			return "", nil, errors.New("business.cmdb.collect.credentialResolverNotConfigured")
		}
		cred, err := s.credentialResolver.ResolveHostCredential(
			tenantcontext.With(context.Background(), s.TenantCtx),
			effectiveCredID,
			host.BusinessScopeID,
			dataScope,
		)
		if err != nil {
			return "", nil, err
		}
		return buildSSHAuth(cred.Username, cred.AuthMode, cred.Password, cred.PrivateKey)
	}
	return buildSSHAuth(req.SSHUser, req.AuthMode, req.SSHPassword, req.SSHPrivateKey)
}

func buildSSHAuth(username, authMode, password, privateKey string) (string, []ssh.AuthMethod, error) {
	user := strings.TrimSpace(username)
	mode := strings.TrimSpace(authMode)
	if user == "" {
		return "", nil, errors.New("common.param_invalid")
	}
	switch mode {
	case "private_key":
		signer, err := ssh.ParsePrivateKey([]byte(privateKey))
		if err != nil {
			return "", nil, errors.New("business.cmdb.collect.sshAuthFailed")
		}
		return user, []ssh.AuthMethod{ssh.PublicKeys(signer)}, nil
	case "password":
		return user, []ssh.AuthMethod{ssh.Password(password)}, nil
	default:
		return "", nil, errors.New("common.param_invalid")
	}
}

func resolveCollectFingerprint(req CollectRequest, host *Host) (string, error) {
	fingerprint := strings.TrimSpace(req.HostFingerprint)
	if fingerprint == "" && host != nil {
		fingerprint = strings.TrimSpace(host.SSHHostFingerprint)
	}
	if fingerprint == "" {
		if req.AutoPinHostKey || req.TrustNewHostKey {
			return "", nil
		}
		return "", errors.New("business.cmdb.collect.sshHostKeyRequired")
	}
	return fingerprint, nil
}

func collectHostKeyCallback(expectedFingerprint string, autoPin, trustNew bool, captured *string) (ssh.HostKeyCallback, error) {
	expected := strings.TrimSpace(expectedFingerprint)
	if expected != "" && !trustNew {
		return func(hostname string, remote net.Addr, key ssh.PublicKey) error {
			observed := strings.TrimSpace(ssh.FingerprintSHA256(key))
			if observed != expected {
				return errors.New("business.cmdb.collect.sshHostKeyMismatch")
			}
			if captured != nil {
				*captured = observed
			}
			return nil
		}, nil
	}
	if !autoPin && !trustNew {
		return nil, errors.New("business.cmdb.collect.sshHostKeyRequired")
	}
	return func(hostname string, remote net.Addr, key ssh.PublicKey) error {
		observed := strings.TrimSpace(ssh.FingerprintSHA256(key))
		if observed == "" {
			return errors.New("business.cmdb.collect.sshHostKeyRequired")
		}
		if captured != nil {
			*captured = observed
		}
		return nil
	}, nil
}

func (s *HostService) collectCommandTimeout() time.Duration {
	if configured := s.collectTimeout(); configured > defaultSSHCollectCommandTimeout {
		return configured
	}
	return defaultSSHCollectCommandTimeout
}

func dialSSHWithTimeout(addr string, config *ssh.ClientConfig, timeout time.Duration) (*ssh.Client, error) {
	if timeout <= 0 {
		timeout = defaultSSHCollectTTL
	}
	connectCtx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	conn, err := (&net.Dialer{Timeout: timeout}).DialContext(connectCtx, "tcp", addr)
	if err != nil {
		return nil, err
	}
	cancelJoined := make(chan struct{})
	stopCancel := context.AfterFunc(connectCtx, func() {
		defer close(cancelJoined)
		_ = conn.Close()
	})
	sshConn, chans, reqs, err := ssh.NewClientConn(conn, addr, config)
	if !stopCancel() {
		<-cancelJoined
		if connectCtx.Err() != nil {
			err = connectCtx.Err()
		}
	}
	if err != nil {
		_ = conn.Close()
		return nil, err
	}
	return ssh.NewClient(sshConn, chans, reqs), nil
}

// Collect connects to a host over SSH, refreshes its inventory fields, and
// records the run outcome for later detail-page inspection.
func (s *HostService) Collect(id uint64, req CollectRequest, dataScope *common.DataScopeReq, actors ...string) (*HostResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	started := time.Now()
	actor := ""
	if len(actors) > 0 {
		actor = actors[0]
	}
	var host Host
	if err := s.hostQuery(dataScope).First(&host, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New(errHostNotFound)
		}
		return nil, err
	}
	failRun := func(err error, fallback string) (*HostResponse, error) {
		s.recordCollectionRun(&host, HostCollectionStatusFailed, collectionErrorKey(err, fallback), time.Since(started), actor, req.TrustNewHostKey)
		return nil, err
	}
	if strings.EqualFold(strings.TrimSpace(host.OS), "windows") {
		resp, err := s.collectWindowsHost(&host, req, dataScope, failRun)
		if err != nil {
			return nil, err
		}
		s.recordCollectionRun(&host, HostCollectionStatusSuccess, "", time.Since(started), actor, req.TrustNewHostKey)
		return resp, nil
	}

	fingerprint, err := resolveCollectFingerprint(req, &host)
	if err != nil {
		return failRun(err, "business.cmdb.collect.sshHostKeyRequired")
	}
	var capturedFingerprint string
	keyCallback, err := collectHostKeyCallback(fingerprint, req.AutoPinHostKey, req.TrustNewHostKey, &capturedFingerprint)
	if err != nil {
		return failRun(err, "business.cmdb.collect.sshHostKeyRequired")
	}
	effectiveCredID := effectiveCollectCredentialID(req, &host)
	sshUser, authMethods, err := s.resolveCollectAuth(req, &host, dataScope)
	if err != nil {
		return failRun(err, collectExecutionFailedKey)
	}

	addr := collectDialAddress(host.IP, s.effectiveSSHPort(host.SSHPort))
	config := &ssh.ClientConfig{
		User:            sshUser,
		Auth:            authMethods,
		HostKeyCallback: keyCallback,
		Timeout:         s.collectTimeout(),
	}

	client, err := dialSSHWithTimeout(addr, config, s.collectTimeout())
	if err != nil {
		key := "business.cmdb.collect.sshConnectFailed"
		if strings.Contains(err.Error(), "business.cmdb.collect.sshHostKeyMismatch") {
			key = "business.cmdb.collect.sshHostKeyMismatch"
		}
		mapped := errors.New(key)
		return failRun(mapped, key)
	}
	defer client.Close()

	cmdCtx, cancel := context.WithTimeout(context.Background(), s.collectCommandTimeout())
	defer cancel()
	info, err := collectSystemInfoWithContext(cmdCtx, client)
	if err != nil {
		mapped := errors.New(collectExecutionFailedKey)
		return failRun(mapped, collectExecutionFailedKey)
	}

	pinnedFingerprint := strings.TrimSpace(capturedFingerprint)
	if pinnedFingerprint == "" {
		pinnedFingerprint = fingerprint
	}
	normalizeHostState(&host)
	now := time.Now()
	nextStatus := hostStatusFromState(host.LifecycleState, HostConnectivityReachable)
	updates := map[string]interface{}{
		"os":                       info.OS,
		"os_version":               info.OSVersion,
		"cpu_cores":                info.CPUCores,
		"memory_gb":                info.MemoryGB,
		"disk_gb":                  info.DiskGB,
		"connectivity_state":       HostConnectivityReachable,
		"connectivity_observed_at": &now,
		"status":                   nextStatus,
		"ssh_host_fingerprint":     pinnedFingerprint,
		"state_version":            gorm.Expr(stateVersionIncrementExpr),
		"updated_at":               now,
	}
	if effectiveCredID > 0 && (req.SaveDefaultCredential || host.DefaultCredentialRefID == 0) {
		updates["default_credential_ref_id"] = effectiveCredID
	}
	if err := s.db.Model(&host).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return failRun(err, collectExecutionFailedKey)
	}
	if err := s.hostQuery(dataScope).First(&host, id).Error; err != nil {
		return failRun(err, collectExecutionFailedKey)
	}
	s.recordCollectionRun(&host, HostCollectionStatusSuccess, "", time.Since(started), actor, req.TrustNewHostKey)
	groupIndex, err := s.loadGroupIndex()
	if err != nil {
		return nil, err
	}
	resp := hostToResponse(&host, groupIndex)
	return &resp, nil
}

func collectionErrorKey(err error, fallback string) string {
	if err == nil {
		return ""
	}
	key := strings.TrimSpace(common.ErrMessage(err))
	if key != "" && (strings.HasPrefix(key, "business.") || strings.HasPrefix(key, "common.") || strings.HasPrefix(key, "param.")) {
		return key
	}
	return fallback
}

func (s *HostService) recordCollectionRun(host *Host, status, errorKey string, duration time.Duration, actor string, trusted bool) {
	if s.db == nil || host == nil || host.ID == 0 {
		return
	}
	tenantID := host.TenantID
	if tenantID == 0 {
		tenantID = tenant.OwnerTenantID(s.TenantCtx)
	}
	run := CollectionRun{
		TenantID:          tenantID,
		HostID:            host.ID,
		Status:            status,
		ErrorKey:          errorKey,
		DurationMs:        duration.Milliseconds(),
		Actor:             strings.TrimSpace(actor),
		TrustedNewHostKey: trusted,
		CollectedAt:       time.Now(),
	}
	_ = s.db.Create(&run).Error
}

// ListCollectionRuns returns recent redacted collection runs for one visible host.
func (s *HostService) ListCollectionRuns(id uint64, limit int, dataScope *common.DataScopeReq) ([]CollectionRunResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var host Host
	if err := s.hostQuery(dataScope).First(&host, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New(errHostNotFound)
		}
		return nil, err
	}
	if limit <= 0 {
		limit = 5
	}
	if limit > 20 {
		limit = 20
	}
	var runs []CollectionRun
	if err := s.Scoped(s.db.Model(&CollectionRun{})).Where("host_id = ?", id).Order("collected_at DESC, id DESC").Limit(limit).Find(&runs).Error; err != nil {
		return nil, err
	}
	items := make([]CollectionRunResponse, 0, len(runs))
	for _, run := range runs {
		items = append(items, CollectionRunResponse{
			ID:                run.ID,
			HostID:            run.HostID,
			Status:            run.Status,
			ErrorKey:          run.ErrorKey,
			DurationMs:        run.DurationMs,
			Actor:             run.Actor,
			TrustedNewHostKey: run.TrustedNewHostKey,
			CollectedAt:       run.CollectedAt.Format(time.RFC3339),
		})
	}
	return items, nil
}

// BatchUpdateLabels applies add/remove label operations to hosts inside the
// caller's tenant/DataScope and reports each host outcome independently.
func (s *HostService) BatchUpdateLabels(req BatchLabelRequest, actor string, dataScope *common.DataScopeReq) (*BatchLabelResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if len(req.HostIDs) == 0 || len(req.HostIDs) > 200 {
		return nil, errors.New("common.param_invalid")
	}
	addLabels := normalizeLabelEntries(req.AddLabels)
	if err := validateHostLabels(addLabels); err != nil {
		return nil, err
	}
	removeKeys := make([]string, 0, len(req.RemoveKeys))
	for _, key := range req.RemoveKeys {
		if trimmed := strings.TrimSpace(key); trimmed != "" {
			removeKeys = append(removeKeys, trimmed)
		}
	}
	resp := &BatchLabelResponse{Items: make([]BatchLabelItem, 0, len(req.HostIDs))}
	for _, hostID := range req.HostIDs {
		item := BatchLabelItem{HostID: hostID}
		var host Host
		if err := s.hostQuery(dataScope).First(&host, hostID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				item.ErrorKey = errHostNotFound
			} else {
				item.ErrorKey = "request.failed"
			}
			resp.FailedCount++
			resp.Items = append(resp.Items, item)
			continue
		}
		updated, err := s.applyBatchLabels(&host, addLabels, removeKeys, actor, dataScope)
		if err != nil {
			item.ErrorKey = "request.failed"
			resp.FailedCount++
			resp.Items = append(resp.Items, item)
			continue
		}
		if !updated {
			item.ErrorKey = "business.cmdb.host.stateStale"
			resp.FailedCount++
			resp.Items = append(resp.Items, item)
			continue
		}
		item.Success = true
		item.StateVersion = host.StateVersion + 1
		resp.SuccessCount++
		resp.Items = append(resp.Items, item)
	}
	return resp, nil
}

// applyBatchLabels writes merged labels only when the caller's
// expectedStateVersion still matches, returning false on a concurrent update.
func (s *HostService) applyBatchLabels(host *Host, add []LabelEntry, removeKeys []string, actor string, dataScope *common.DataScopeReq) (bool, error) {
	labels := mergeHostLabels(host, add, removeKeys)
	labelsJSON, _ := json.Marshal(labels)
	result := s.hostQuery(dataScope).Where("id = ? AND state_version = ?", host.ID, host.StateVersion).Updates(map[string]any{
		"label_values":  datatypes.JSON(labelsJSON),
		"state_version": gorm.Expr(stateVersionIncrementExpr),
		"updated_by":    actor,
		"updated_at":    time.Now(),
	})
	if result.Error != nil {
		return false, result.Error
	}
	return result.RowsAffected == 1, nil
}

func hostRemoveLabelSet(removeKeys []string) map[string]struct{} {
	removeSet := make(map[string]struct{}, len(removeKeys))
	for _, key := range removeKeys {
		removeSet[key] = struct{}{}
	}
	return removeSet
}

func hostAddLabelMap(add []LabelEntry) (map[string]string, []string) {
	addByKey := make(map[string]string, len(add))
	addOrder := make([]string, 0, len(add))
	for _, label := range add {
		if _, exists := addByKey[label.Key]; !exists {
			addOrder = append(addOrder, label.Key)
		}
		addByKey[label.Key] = label.Val
	}
	return addByKey, addOrder
}

func mergeExistingHostLabels(existing []LabelEntry, addByKey map[string]string, removeSet, seen map[string]struct{}) []LabelEntry {
	merged := make([]LabelEntry, 0, len(existing)+len(addByKey))
	for _, label := range existing {
		if _, removed := removeSet[label.Key]; removed {
			continue
		}
		if val, replaced := addByKey[label.Key]; replaced {
			merged = append(merged, LabelEntry{Key: label.Key, Val: val})
		} else {
			merged = append(merged, label)
		}
		seen[label.Key] = struct{}{}
	}
	return merged
}

func mergeHostLabels(host *Host, add []LabelEntry, removeKeys []string) []LabelEntry {
	var existing []LabelEntry
	if host != nil && len(host.LabelValues) > 0 {
		_ = json.Unmarshal(host.LabelValues, &existing)
	}
	removeSet := hostRemoveLabelSet(removeKeys)
	addByKey, addOrder := hostAddLabelMap(add)
	seen := make(map[string]struct{}, len(existing)+len(add))
	merged := mergeExistingHostLabels(existing, addByKey, removeSet, seen)
	for _, key := range addOrder {
		if _, already := seen[key]; already {
			continue
		}
		if _, removed := removeSet[key]; removed {
			continue
		}
		merged = append(merged, LabelEntry{Key: key, Val: addByKey[key]})
	}
	return merged
}

func collectDialAddress(ip string, port int) string {
	return net.JoinHostPort(ip, strconv.Itoa(port))
}

func (s *HostService) UpdateStatus(id uint64, status string, dataScope *common.DataScopeReq) error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	status = strings.TrimSpace(status)
	// retired is intentionally rejected here: retiring a host must go through
	// TransitionState (HostTransitionRetire) which enforces the active
	// service-instance reference check. Direct status writes must not bypass
	// the lifecycle state machine.
	if !oneOfHostState(status, "pending", "assigned", "online", "offline", "maintenance") {
		return errors.New(errHostStateInvalid)
	}
	var row Host
	if err := s.hostQuery(dataScope).First(&row, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return errors.New(errHostNotFound)
		}
		return err
	}
	normalizeHostState(&row)
	lifecycle, connectivity := row.LifecycleState, row.ConnectivityState
	switch status {
	case HostLifecyclePending:
		lifecycle, connectivity = HostLifecyclePending, HostConnectivityUnknown
	case HostLifecycleAssigned:
		lifecycle, connectivity = HostLifecycleAssigned, HostConnectivityUnknown
	case hostStatusOnline:
		lifecycle, connectivity = HostLifecycleAssigned, HostConnectivityReachable
	case hostStatusOffline:
		lifecycle = HostLifecycleAssigned
		connectivity = HostConnectivityUnreachable
	case HostLifecycleMaintenance:
		lifecycle = HostLifecycleMaintenance
		connectivity = HostConnectivityUnknown
	}
	result := s.hostQuery(dataScope).Where(idWhereClause, id).Updates(map[string]any{
		"status":             status,
		"lifecycle_state":    lifecycle,
		"connectivity_state": connectivity,
		"state_version":      gorm.Expr(stateVersionIncrementExpr),
		"updated_at":         time.Now(),
	})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return errors.New(errHostNotFound)
	}
	return nil
}

func (s *HostService) ipExists(ip string, excludeID uint64) bool {
	var count int64
	// Soft-deleted hosts no longer occupy an address in the active CMDB. The
	// composite database index includes deleted_at, so a cleared host can be
	// recreated with the same experiment-machine IP. The check is tenant-scoped:
	// two tenants may use the same address, and one must not see the other's.
	q := s.Scoped(s.db.Model(&Host{})).Where("ip = ? AND deleted_at IS NULL", ip)
	if excludeID > 0 {
		q = q.Where("id != ?", excludeID)
	}
	q.Count(&count)
	return count > 0
}

type systemInfo struct {
	OS        string
	OSVersion string
	CPUCores  int
	MemoryGB  float64
	DiskGB    float64
}

const collectSystemInfoCommand = `os="$(uname -s 2>/dev/null | tr '[:upper:]' '[:lower:]')"
if [ "$os" = "linux" ] && [ -r /etc/os-release ]; then
  . /etc/os-release
  os_version="${PRETTY_NAME:-${NAME:-}}"
fi
if [ -z "$os_version" ]; then
  os_version="$(uname -sr 2>/dev/null)"
fi
cpu_cores="$(nproc 2>/dev/null || getconf _NPROCESSORS_ONLN)"
memory_gb="$(awk '/MemTotal/ {printf "%.1f", $2/1024/1024}' /proc/meminfo)"
disk_gb="$(lsblk -b -d -n -o SIZE,TYPE 2>/dev/null | awk '$2=="disk"{sum+=$1} END {if (sum > 0) printf "%.0f", sum/1024/1024/1024}')"
if [ -z "$disk_gb" ]; then
  disk_gb="$(df -BG -x tmpfs -x devtmpfs -x overlay --total 2>/dev/null | awk 'END {gsub(/G/, "", $2); print $2 + 0}')"
fi
printf 'os=%s\n' "$os"
printf 'os_version=%s\n' "$os_version"
printf 'cpu_cores=%s\n' "$cpu_cores"
printf 'memory_gb=%s\n' "$memory_gb"
printf 'disk_gb=%s\n' "$disk_gb"`

func collectSystemInfo(client *ssh.Client) (*systemInfo, error) {
	ctx, cancel := context.WithTimeout(context.Background(), defaultSSHCollectCommandTimeout)
	defer cancel()
	return collectSystemInfoWithContext(ctx, client)
}

func collectSystemInfoWithContext(ctx context.Context, client *ssh.Client) (*systemInfo, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	session, err := client.NewSession()
	if err != nil {
		return nil, err
	}
	defer session.Close()

	type commandResult struct {
		output []byte
		err    error
	}
	done := make(chan commandResult, 1)
	go func() {
		out, runErr := session.CombinedOutput(collectSystemInfoCommand)
		done <- commandResult{output: out, err: runErr}
	}()

	select {
	case <-ctx.Done():
		_ = session.Close()
		_ = client.Close()
		<-done
		return nil, ctx.Err()
	case res := <-done:
		if res.err != nil {
			return nil, res.err
		}
		return parseSystemInfoOutput(res.output)
	}
}

func parseSystemInfoOutput(output []byte) (*systemInfo, error) {
	lines := strings.Split(strings.TrimSpace(string(output)), "\n")
	fields := map[string]string{}
	for _, line := range lines {
		key, val, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		fields[strings.TrimSpace(key)] = strings.TrimSpace(val)
	}
	if len(fields) > 0 {
		return parseSystemInfoFields(fields)
	}

	info := &systemInfo{}
	if len(lines) < 5 {
		return nil, fmt.Errorf("incomplete system info output: got %d lines", len(lines))
	}

	info.OS = strings.ToLower(strings.TrimSpace(lines[0]))
	info.OSVersion = strings.TrimSpace(lines[1])
	cpuCores, err := strconv.Atoi(strings.TrimSpace(lines[2]))
	if err != nil {
		return nil, err
	}
	memoryGB, err := strconv.ParseFloat(strings.TrimSpace(lines[3]), 64)
	if err != nil {
		return nil, err
	}
	diskGB, err := strconv.ParseFloat(strings.TrimSpace(lines[4]), 64)
	if err != nil {
		return nil, err
	}
	if info.OS == "" || info.OSVersion == "" || cpuCores <= 0 || memoryGB <= 0 || diskGB <= 0 {
		return nil, errors.New("incomplete system info values")
	}

	info.CPUCores = cpuCores
	info.MemoryGB = memoryGB
	info.DiskGB = diskGB
	return info, nil
}

func parseSystemInfoFields(fields map[string]string) (*systemInfo, error) {
	info := &systemInfo{
		OS:        strings.ToLower(strings.TrimSpace(fields["os"])),
		OSVersion: strings.TrimSpace(fields["os_version"]),
	}
	cpuCores, err := strconv.Atoi(strings.TrimSpace(fields["cpu_cores"]))
	if err != nil {
		return nil, err
	}
	memoryGB, err := strconv.ParseFloat(strings.TrimSpace(fields["memory_gb"]), 64)
	if err != nil {
		return nil, err
	}
	diskGB, err := strconv.ParseFloat(strings.TrimSpace(fields["disk_gb"]), 64)
	if err != nil {
		return nil, err
	}
	if info.OS == "" || info.OSVersion == "" || cpuCores <= 0 || memoryGB <= 0 || diskGB <= 0 {
		return nil, errors.New("incomplete system info values")
	}

	info.CPUCores = cpuCores
	info.MemoryGB = memoryGB
	info.DiskGB = diskGB
	return info, nil
}

type hostGroupSnapshot struct {
	ID         uint64         `gorm:"column:id"`
	ParentID   uint64         `gorm:"column:parent_id"`
	Name       string         `gorm:"column:name"`
	Conditions datatypes.JSON `gorm:"column:conditions"`
}

type hostGroupIndex struct {
	groups     []hostGroupSnapshot
	groupsByID map[uint64]hostGroupSnapshot
}

func hostToResponse(h *Host, groupIndex hostGroupIndex) HostResponse {
	normalizeHostState(h)
	var labels []LabelEntry
	if len(h.LabelValues) > 0 {
		json.Unmarshal(h.LabelValues, &labels)
	}
	if labels == nil {
		labels = []LabelEntry{}
	}
	var components []ComponentEntry
	if len(h.InstalledComponents) > 0 {
		json.Unmarshal(h.InstalledComponents, &components)
	}
	if components == nil {
		components = []ComponentEntry{}
	}
	matchedGroups := resolveMatchedGroups(h.LabelValues, groupIndex)
	return HostResponse{
		ID:                     h.ID,
		Hostname:               h.Hostname,
		IP:                     h.IP,
		SSHPort:                h.SSHPort,
		SSHHostFingerprint:     h.SSHHostFingerprint,
		DefaultCredentialRefID: h.DefaultCredentialRefID,
		OS:                     h.OS,
		OSVersion:              h.OSVersion,
		CPUCores:               h.CPUCores,
		MemoryGB:               h.MemoryGB,
		DiskGB:                 h.DiskGB,
		LabelValues:            labels,
		InstalledComponents:    components,
		MatchedGroups:          matchedGroups,
		MatchedGroupCount:      len(matchedGroups),
		Status:                 h.Status,
		LifecycleState:         h.LifecycleState,
		ConnectivityState:      h.ConnectivityState,
		ConnectivityObservedAt: formatOptionalTime(h.ConnectivityObservedAt),
		SourceType:             normalizedHostSource(h.SourceType),
		StateVersion:           h.StateVersion,
		BusinessScopeID:        h.BusinessScopeID,
		BusinessScopeCode:      h.BusinessScopeCode,
		BusinessScopeName:      h.BusinessScopeName,
		DeptID:                 h.DeptID,
		Owner:                  h.Owner,
		Remark:                 h.Remark,
		CreatedAt:              h.CreatedAt.Format(time.RFC3339),
		UpdatedAt:              h.UpdatedAt.Format(time.RFC3339),
		CreatedBy:              h.CreatedBy,
		UpdatedBy:              h.UpdatedBy,
	}
}

func (s *HostService) loadGroupIndex() (hostGroupIndex, error) {
	index := hostGroupIndex{
		groups:     []hostGroupSnapshot{},
		groupsByID: map[uint64]hostGroupSnapshot{},
	}
	if s.db == nil {
		return index, errors.New("database.not_initialized")
	}
	var groups []hostGroupSnapshot
	if err := s.Scoped(s.db.Table("biz_cmdb_group")).Where("deleted_at IS NULL").Order("parent_id ASC, id ASC").Find(&groups).Error; err != nil {
		return index, err
	}
	index.groups = groups
	index.groupsByID = make(map[uint64]hostGroupSnapshot, len(groups))
	for _, group := range groups {
		index.groupsByID[group.ID] = group
	}
	return index, nil
}

func resolveMatchedGroups(labelJSON datatypes.JSON, groupIndex hostGroupIndex) []MatchedGroupEntry {
	if len(groupIndex.groups) == 0 {
		return []MatchedGroupEntry{}
	}
	matched := make([]MatchedGroupEntry, 0)
	for _, group := range groupIndex.groups {
		if !hostGroupConditionChainMatchesLabel(group, groupIndex.groupsByID, labelJSON) {
			continue
		}
		matched = append(matched, MatchedGroupEntry{
			ID:       group.ID,
			ParentID: group.ParentID,
			Name:     group.Name,
			FullPath: hostGroupPath(group, groupIndex.groupsByID),
		})
	}
	sort.SliceStable(matched, func(i, j int) bool {
		if matched[i].FullPath == matched[j].FullPath {
			return matched[i].ID < matched[j].ID
		}
		return matched[i].FullPath < matched[j].FullPath
	})
	return matched
}

func hostGroupConditionChainMatchesLabel(group hostGroupSnapshot, groupsByID map[uint64]hostGroupSnapshot, labelJSON datatypes.JSON) bool {
	chain := []datatypes.JSON{group.Conditions}
	visited := map[uint64]struct{}{group.ID: {}}
	parentID := group.ParentID
	for parentID != 0 {
		if _, ok := visited[parentID]; ok {
			break
		}
		parent, ok := groupsByID[parentID]
		if !ok {
			break
		}
		visited[parent.ID] = struct{}{}
		chain = append([]datatypes.JSON{parent.Conditions}, chain...)
		parentID = parent.ParentID
	}
	for _, conditionJSON := range chain {
		if !hostGroupMatchesLabel(conditionJSON, labelJSON) {
			return false
		}
	}
	return len(chain) > 0
}

func hostGroupMatchesLabel(conditionJSON, labelJSON datatypes.JSON) bool {
	var condition struct {
		Operator string `json:"operator"`
		Rules    []struct {
			Key string `json:"key"`
			Op  string `json:"op"`
			Val string `json:"val"`
		} `json:"rules"`
	}
	if err := json.Unmarshal(conditionJSON, &condition); err != nil || len(condition.Rules) == 0 {
		return false
	}
	var labels []LabelEntry
	_ = json.Unmarshal(labelJSON, &labels)
	labelMap := make(map[string]string, len(labels))
	for _, label := range labels {
		labelMap[label.Key] = label.Val
	}
	operator := strings.ToUpper(strings.TrimSpace(condition.Operator))
	if operator == "" {
		operator = "AND"
	}
	matched := operator == "AND"
	for _, rule := range condition.Rules {
		actual, ok := labelMap[rule.Key]
		ruleMatched := false
		if ok {
			ruleMatched = hostLabelRuleMatches(actual, rule.Op, rule.Val)
		}
		if operator == "OR" && ruleMatched {
			return true
		}
		if operator == "AND" && !ruleMatched {
			return false
		}
		matched = ruleMatched
	}
	return matched
}

func hostLabelRuleMatches(actual, op, raw string) bool {
	switch strings.TrimSpace(op) {
	case "eq":
		return actual == raw
	case "neq":
		return actual != raw
	case "in":
		for _, item := range strings.Split(raw, ",") {
			if actual == strings.TrimSpace(item) {
				return true
			}
		}
		return false
	case "notIn":
		for _, item := range strings.Split(raw, ",") {
			if actual == strings.TrimSpace(item) {
				return false
			}
		}
		return true
	default:
		return false
	}
}

func hostGroupPath(group hostGroupSnapshot, groupsByID map[uint64]hostGroupSnapshot) string {
	names := []string{group.Name}
	visited := map[uint64]struct{}{group.ID: {}}
	parentID := group.ParentID
	for parentID != 0 {
		if _, ok := visited[parentID]; ok {
			break
		}
		parent, ok := groupsByID[parentID]
		if !ok {
			break
		}
		visited[parent.ID] = struct{}{}
		names = append([]string{parent.Name}, names...)
		parentID = parent.ParentID
	}
	return strings.Join(names, " / ")
}

// AgentReportUpdate carries the bounded host configuration snapshot reported
// by a token-authenticated Agent. It never carries labels, ownership,
// lifecycle, credentials, addresses or lifecycle commands.
type AgentReportUpdate struct {
	Hostname            string
	OS                  string
	OSVersion           string
	CPUCores            int
	MemoryGB            float64
	DiskGB              float64
	InstalledComponents *[]ComponentEntry
	ObservedAt          time.Time
	Actor               string
}

// ApplyAgentReportTx applies one bounded Agent report to the bound host inside
// the caller's transaction. It locks the tenant-scoped host row, reuses the
// host scalar validation and status derivation, and updates only reported
// configuration plus reachable connectivity observation. Lifecycle, labels,
// ownership, credentials, IP/port and provenance stay untouched.
func ApplyAgentReportTx(tx *gorm.DB, tenantID, hostID uint64, update AgentReportUpdate) (*Host, error) {
	if tx == nil {
		return nil, errors.New("database.not_initialized")
	}
	update.Hostname = strings.TrimSpace(update.Hostname)
	update.OS = strings.ToLower(strings.TrimSpace(update.OS))
	update.OSVersion = strings.TrimSpace(update.OSVersion)
	update.Actor = strings.TrimSpace(update.Actor)
	validation := UpdateHostRequest{
		OS:        &update.OS,
		OSVersion: &update.OSVersion,
		CPUCores:  &update.CPUCores,
		MemoryGB:  &update.MemoryGB,
		DiskGB:    &update.DiskGB,
	}
	if update.Hostname != "" {
		name := update.Hostname
		validation.Hostname = &name
	}
	if err := validateHostUpdateRequest(validation); err != nil {
		return nil, err
	}
	if update.InstalledComponents != nil && len(*update.InstalledComponents) > maxAgentReportComponents {
		return nil, errors.New("common.param_invalid")
	}
	var row Host
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
		Where("tenant_id = ? AND id = ?", tenantID, hostID).
		First(&row).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("business.cmdb.agent.hostNotFound")
		}
		return nil, err
	}
	normalizeHostState(&row)
	if row.LifecycleState == HostLifecycleRetired {
		return nil, errors.New("business.cmdb.agent.hostRetired")
	}
	observedAt := update.ObservedAt.UTC()
	if observedAt.IsZero() {
		observedAt = time.Now().UTC()
	}
	status := hostStatusFromState(row.LifecycleState, HostConnectivityReachable)
	updates := map[string]interface{}{
		"os":                       update.OS,
		"os_version":               update.OSVersion,
		"cpu_cores":                update.CPUCores,
		"memory_gb":                update.MemoryGB,
		"disk_gb":                  update.DiskGB,
		"connectivity_state":       HostConnectivityReachable,
		"connectivity_observed_at": observedAt,
		"status":                   status,
		"state_version":            gorm.Expr(stateVersionIncrementExpr),
		"updated_by":               update.Actor,
		"updated_at":               observedAt,
	}
	if update.Hostname != "" {
		updates["hostname"] = update.Hostname
		row.Hostname = update.Hostname
	}
	if update.InstalledComponents != nil {
		raw, err := json.Marshal(*update.InstalledComponents)
		if err != nil {
			return nil, err
		}
		updates["installed_components"] = datatypes.JSON(raw)
		row.InstalledComponents = datatypes.JSON(raw)
	}
	result := tx.Model(&Host{}).Where("tenant_id = ? AND id = ?", tenantID, hostID).Updates(updates)
	if result.Error != nil {
		return nil, result.Error
	}
	if result.RowsAffected != 1 {
		return nil, errors.New("business.cmdb.agent.hostNotFound")
	}
	row.OS = update.OS
	row.OSVersion = update.OSVersion
	row.CPUCores = update.CPUCores
	row.MemoryGB = update.MemoryGB
	row.DiskGB = update.DiskGB
	row.ConnectivityState = HostConnectivityReachable
	row.ConnectivityObservedAt = &observedAt
	row.Status = status
	row.StateVersion++
	row.UpdatedBy = update.Actor
	row.UpdatedAt = observedAt
	return &row, nil
}

func (s *HostService) getBusinessScope(id uint64, dataScope *common.DataScopeReq) (bizcap.BizScopeRef, error) {
	if id == 0 {
		return bizcap.BizScopeRef{}, errors.New("business.bizscope.notFound")
	}
	if !s.ownershipIntegrationEnabled() || s.bizScopeReader == nil {
		return bizcap.BizScopeRef{}, errors.New("business.module_governance.integration_disabled")
	}
	return s.bizScopeReader.GetActive(tenantcontext.With(context.Background(), s.TenantCtx), id, dataScope)
}
