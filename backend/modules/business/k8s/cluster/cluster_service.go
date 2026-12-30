package cluster

import (
	"context"
	"errors"
	"fmt"
	"net"
	"strings"
	"time"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	k8spkg "github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/pkg"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/api/resource"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/dynamic"
	"k8s.io/client-go/kubernetes"
)

const (
	idWhereClause = "id = ?"
	syncTimeout   = 30 * time.Second
	// credentialStatusActive is the only status a usable kubeconfig credential
	// ref carries; writes set it and reads compare against it.
	credentialStatusActive = "active"
) // ClusterService manages registered Kubernetes clusters and their clients.
//
//nolint:revive // retained as the public service name for this package.
type ClusterService struct {
	tenant.Scoper
	db                 *gorm.DB
	referenceChecker   ReferenceChecker
	bizScopeReader     bizcap.BizScopeReader
	integrationEnabled func(string) bool
	clientPool         *k8spkg.ClientPool // Thread-safe client pool
}

// WithTenantContext binds the request tenant to a shallow service clone.
func (s *ClusterService) WithTenantContext(ctx *tenant.Context) *ClusterService {
	clone := *s
	clone.Scoper = tenant.Scoper{TenantCtx: ctx}
	return &clone
}

// scoped applies the tenant read filter to cluster-owned rows.
func (s *ClusterService) scoped(db *gorm.DB) *gorm.DB { return s.Scoped(db) }

// ReferenceChecker checks whether a cluster is referenced by another business resource.
type ReferenceChecker interface {
	HasReferences(ctx context.Context, tx *gorm.DB, clusterID uint64) (bool, error)
}

// NewClusterService creates the Kubernetes cluster service.
func NewClusterService(db *gorm.DB, readers ...bizcap.BizScopeReader) *ClusterService {
	service := &ClusterService{
		db:         db,
		clientPool: k8spkg.NewClientPool(30 * time.Second), // Initialize client pool
	}
	if len(readers) > 0 {
		service.bizScopeReader = readers[0]
	}
	return service
}

// SetReferenceChecker configures the owner-module reference checker used before deletion.
func (s *ClusterService) SetReferenceChecker(checker ReferenceChecker) {
	s.referenceChecker = checker
}

// SetBizScopeReader configures the business-scope reader used during cluster updates.
func (s *ClusterService) SetBizScopeReader(reader bizcap.BizScopeReader) {
	s.bizScopeReader = reader
}

// HasBusinessScopeReferences reports whether a live K8s cluster still points
// at a business scope. The table read remains owned by the K8s module.
func (s *ClusterService) HasBusinessScopeReferences(ctx context.Context, businessScopeID uint64) (bool, error) {
	if s == nil || s.db == nil {
		return false, errors.New("business.k8s.reference_reader_not_configured")
	}
	owner := s.WithTenantContext(tenantcontext.From(ctx))
	var count int64
	err := owner.scoped(owner.db.WithContext(ctx)).Model(&Cluster{}).
		Where("business_scope_id = ?", businessScopeID).
		Count(&count).Error
	return count > 0, err
}

// CountUnhealthyClusters exposes the K8s dashboard aggregate through the
// cluster owner module.
func (s *ClusterService) CountUnhealthyClusters(ctx context.Context, tc *tenant.Context) (int64, error) {
	if s == nil || s.db == nil {
		return 0, nil
	}
	owner := s.WithTenantContext(tc)
	var count int64
	err := owner.scoped(owner.db.WithContext(ctx)).Model(&Cluster{}).
		Where("status != ?", "online").Count(&count).Error
	return count, err
}

// SetIntegrationEnabledChecker installs the composition-root integration gate.
func (s *ClusterService) SetIntegrationEnabledChecker(checker func(string) bool) {
	s.integrationEnabled = checker
}

func (s *ClusterService) bizScopeIntegrationEnabled() bool {
	if s.integrationEnabled == nil {
		return true
	}
	return s.integrationEnabled("k8s.bizscope.scope")
}

// SetClientDialOverride injects a custom dialer into the underlying client pool
// for test fixtures routing validated API server addresses to a local server.
func (s *ClusterService) SetClientDialOverride(dial func(ctx context.Context, network, addr string) (net.Conn, error)) {
	if s.clientPool != nil {
		s.clientPool.SetDialOverride(dial)
	}
}

// Migrate creates or upgrades the Kubernetes cluster schema.
func (s *ClusterService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.AutoMigrate(&Cluster{}, &ClusterCredentialRef{})
}

func (s *ClusterService) clusterQuery(dataScope *common.DataScopeReq) *gorm.DB {
	return s.scoped(s.db.Model(&Cluster{})).Scopes(database.WithDataScope(dataScope))
}

// List returns Kubernetes clusters visible in the supplied data scope.
func (s *ClusterService) List(query ClusterListQuery, dataScope *common.DataScopeReq) (*ClusterListResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if query.Page <= 0 {
		query.Page = 1
	}
	if query.PageSize <= 0 || query.PageSize > 100 {
		query.PageSize = 10
	}

	db := s.clusterQuery(dataScope)
	if query.Keyword != "" {
		like := "%" + query.Keyword + "%"
		db = db.Where("code LIKE ? OR name LIKE ?", like, like)
	}
	if query.Environment != "" {
		db = db.Where("environment = ?", query.Environment)
	}
	if query.Status != "" {
		db = db.Where("status = ?", query.Status)
	}
	if query.BusinessScopeID > 0 {
		db = db.Where("business_scope_id = ?", query.BusinessScopeID)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}

	var clusters []Cluster
	offset := (query.Page - 1) * query.PageSize
	if err := db.Order("id DESC").Offset(offset).Limit(query.PageSize).Find(&clusters).Error; err != nil {
		return nil, err
	}

	items := make([]ClusterResponse, len(clusters))
	for i, c := range clusters {
		items[i] = toResponse(&c)
		s.enrichCredentialMetadata(&items[i], c.KubeconfigCredentialRefID)
	}

	// 更新集群状态统计 metrics
	UpdateClusterStatusMetrics(clusters)

	return &ClusterListResponse{Items: items, Total: total, Page: query.Page, PageSize: query.PageSize}, nil
}

// GetByID returns one Kubernetes cluster visible in the supplied data scope.
func (s *ClusterService) GetByID(id uint64, dataScope *common.DataScopeReq) (*ClusterResponse, error) {
	return s.GetByIDWithContext(context.Background(), id, dataScope)
}

// GetByIDWithContext preserves the request deadline for scoped identity and
// credential metadata reads used by other Kubernetes owners.
func (s *ClusterService) GetByIDWithContext(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*ClusterResponse, error) {
	if s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if ctx == nil {
		ctx = context.Background()
	}
	reader := *s
	reader.db = s.db.WithContext(ctx)
	cluster, err := reader.findClusterWithContext(ctx, id, dataScope)
	if err != nil {
		return nil, err
	}
	resp := toResponse(cluster)
	reader.enrichCredentialMetadata(&resp, cluster.KubeconfigCredentialRefID)
	return &resp, nil
}

// Create registers a Kubernetes cluster after validating and encrypting its kubeconfig.
func (s *ClusterService) Create(req CreateClusterRequest, createdBy string, deptID uint64, scopes ...*common.DataScopeReq) (*ClusterResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if s.codeExists(req.Code, 0) {
		return nil, errors.New("k8s.cluster.code_exists")
	}

	// Validate the kubeconfig before persisting so registration fails fast.
	if _, err := k8spkg.NewClientFromKubeconfig(req.Kubeconfig); err != nil {
		return nil, err
	}
	encrypted, err := k8spkg.EncryptKubeconfig(req.Kubeconfig)
	if err != nil {
		return nil, err
	}

	var dataScope *common.DataScopeReq
	if len(scopes) > 0 {
		dataScope = scopes[0]
	}

	businessScopeName := ""
	if req.BusinessScopeID > 0 {
		scope, err := s.getBusinessScope(req.BusinessScopeID, dataScope)
		if err != nil {
			return nil, err
		}
		businessScopeName = scope.Name
	}

	cluster := Cluster{
		TenantID:          s.TenantOwnerID(),
		Code:              req.Code,
		Name:              req.Name,
		Environment:       req.Environment,
		BusinessScopeID:   req.BusinessScopeID,
		BusinessScopeName: businessScopeName,
		DeptID:            deptID,
		APIServer:         k8spkg.ExtractAPIServer(req.Kubeconfig),
		Status:            "unknown",
		Remark:            req.Remark,
		CreatedBy:         createdBy,
		UpdatedBy:         createdBy,
	}

	if err := s.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&cluster).Error; err != nil {
			return err
		}
		ref := ClusterCredentialRef{TenantID: cluster.TenantID, ClusterID: cluster.ID, Encrypted: encrypted, Version: 1, Status: credentialStatusActive, CreatedAt: time.Now(), UpdatedAt: time.Now()}
		if err := tx.Create(&ref).Error; err != nil {
			return err
		}
		cluster.KubeconfigCredentialRefID = ref.ID
		return tx.Model(&cluster).Update("kubeconfig_credential_ref_id", ref.ID).Error
	}); err != nil {
		return nil, err
	}

	// 记录集群创建 metrics
	RecordClusterMetrics(&cluster)

	resp := toResponse(&cluster)
	s.enrichCredentialMetadata(&resp, cluster.KubeconfigCredentialRefID)
	return &resp, nil
}

// Update changes a Kubernetes cluster registration.
func (s *ClusterService) Update(id uint64, req UpdateClusterRequest, updatedBy string, dataScope *common.DataScopeReq) (*ClusterResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}

	encryptedCredential, err := encryptKubeconfigUpdate(req)
	if err != nil {
		return nil, err
	}

	if err := s.WithClusterLock(id, dataScope, func(tx *gorm.DB, cluster *Cluster) error {
		updates, err := s.buildClusterUpdates(tx, cluster, req, updatedBy, encryptedCredential, dataScope)
		if err != nil {
			return err
		}
		return tx.Model(cluster).Updates(updates).Error
	}); err != nil {
		return nil, err
	}
	// Evict only after the transaction committed: a failed transaction leaves
	// the previous credential active, so its warmed client stays valid.
	if encryptedCredential != "" {
		s.clientPool.Evict(id)
	}
	return s.GetByID(id, dataScope)
}

// encryptKubeconfigUpdate validates and encrypts a replacement kubeconfig; an
// empty result means the request carries no new credential.
func encryptKubeconfigUpdate(req UpdateClusterRequest) (string, error) {
	if req.Kubeconfig == nil || *req.Kubeconfig == "" {
		return "", nil
	}
	if _, err := k8spkg.NewClientFromKubeconfig(*req.Kubeconfig); err != nil {
		return "", err
	}
	return k8spkg.EncryptKubeconfig(*req.Kubeconfig)
}

// buildClusterUpdates assembles the columns of an Update inside the caller's
// transaction, rotating the stored credential when a new kubeconfig arrived.
func (s *ClusterService) buildClusterUpdates(tx *gorm.DB, cluster *Cluster, req UpdateClusterRequest, updatedBy, encryptedCredential string, dataScope *common.DataScopeReq) (map[string]interface{}, error) {
	updates := map[string]interface{}{"updated_by": updatedBy, "updated_at": time.Now()}
	if req.Name != nil {
		updates["name"] = *req.Name
	}
	if req.Environment != nil {
		updates["environment"] = *req.Environment
	}
	if req.Remark != nil {
		updates["remark"] = *req.Remark
	}
	if req.BusinessScopeID != nil {
		if err := s.applyBusinessScopeUpdate(updates, *req.BusinessScopeID, dataScope); err != nil {
			return nil, err
		}
	}
	if encryptedCredential != "" {
		updates["api_server"] = k8spkg.ExtractAPIServer(*req.Kubeconfig)
		if err := s.rotateCredentialInTransaction(tx, cluster, encryptedCredential, updates); err != nil {
			return nil, err
		}
	}
	return updates, nil
}

// applyBusinessScopeUpdate resolves the target business scope, or clears the
// scope columns when the caller asks for scope id 0.
func (s *ClusterService) applyBusinessScopeUpdate(updates map[string]interface{}, businessScopeID uint64, dataScope *common.DataScopeReq) error {
	if businessScopeID == 0 {
		updates["business_scope_id"] = uint64(0)
		updates["business_scope_name"] = ""
		return nil
	}
	scope, err := s.getBusinessScope(businessScopeID, dataScope)
	if err != nil {
		return err
	}
	updates["business_scope_id"] = scope.ID
	updates["business_scope_name"] = scope.Name
	updates["dept_id"] = scope.DeptID
	return nil
}

// Delete removes a Kubernetes cluster when no owner-module references remain.
func (s *ClusterService) Delete(id uint64, dataScope *common.DataScopeReq) error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	err := s.WithClusterLock(id, dataScope, func(tx *gorm.DB, _ *Cluster) error {
		if s.referenceChecker != nil {
			hasReferences, err := s.referenceChecker.HasReferences(context.Background(), tx, id)
			if err != nil {
				return err
			}
			if hasReferences {
				return errors.New("k8s.cluster.has_references")
			}
		}
		result := s.scoped(tx).Where(idWhereClause, id).Delete(&Cluster{})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return errors.New("k8s.cluster.not_found")
		}
		return nil
	})
	if err == nil && s.clientPool != nil {
		s.clientPool.Evict(id)
	}
	return err
}

// WithClusterLock serializes operations that mutate a cluster or create
// cluster-owned history. MySQL uses an advisory lock; all dialects also take
// a row lock inside the transaction.
func (s *ClusterService) WithClusterLock(id uint64, dataScope *common.DataScopeReq, action func(tx *gorm.DB, cluster *Cluster) error) error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.Transaction(func(tx *gorm.DB) error {
		item, err := s.lockClusterRow(tx, id, dataScope)
		if err != nil {
			return err
		}

		lockName := fmt.Sprintf("pantheon:k8s:cluster:%d", id)
		locked := false
		if tx.Name() == "mysql" {
			var acquired int
			if err := tx.Raw("SELECT GET_LOCK(?, 10)", lockName).Scan(&acquired).Error; err != nil {
				return err
			}
			if acquired != 1 {
				return errors.New("k8s.cluster.lock_timeout")
			}
			locked = true
			defer func() {
				_ = tx.Exec("SELECT RELEASE_LOCK(?)", lockName).Error
			}()
		}
		_ = locked
		return action(tx, item)
	})
}

// WithClientsetLockWithContext holds the scoped registration row while an
// owner dispatches an operation. Credential reads share the transaction's
// connection. The row fence also serializes older WithClusterLock writers;
// this cancellable path does not acquire a session-scoped advisory lock.
func (s *ClusterService) WithClientsetLockWithContext(ctx context.Context, id uint64, dataScope *common.DataScopeReq, action func(*gorm.DB, *Cluster, kubernetes.Interface) error) error {
	if s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	if action == nil {
		return common.NewBadRequest("common.param_invalid")
	}
	if ctx == nil {
		ctx = context.Background()
	}
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		item, err := s.lockClusterRow(tx, id, dataScope)
		if err != nil {
			return err
		}
		reader := *s
		reader.db = tx
		clientset, err := reader.clientsetForClusterWithContext(ctx, item)
		if err != nil {
			return err
		}
		return action(tx, item, clientset)
	})
}

func (s *ClusterService) lockClusterRow(tx *gorm.DB, id uint64, dataScope *common.DataScopeReq) (*Cluster, error) {
	var item Cluster
	query := s.scoped(tx).Model(&Cluster{}).Scopes(database.WithDataScope(dataScope)).
		Clauses(clause.Locking{Strength: "UPDATE"}).Where(idWhereClause, id)
	if err := query.First(&item).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("k8s.cluster.not_found")
		}
		return nil, err
	}
	return &item, nil
}

// Sync reconnects to the cluster, refreshes its version, node and pod counts,
// and aggregate resource capacity. On any failure the cluster status is marked
// unreachable but the cluster record itself is preserved.
func (s *ClusterService) Sync(id uint64, dataScope *common.DataScopeReq) (*ClusterResponse, error) {
	startTime := time.Now()
	cluster, err := s.findCluster(id, dataScope)
	if err != nil {
		return nil, err
	}

	ctx, cancel := context.WithTimeout(context.Background(), syncTimeout)
	defer cancel()

	clientset, err := s.clientsetForCluster(cluster)
	if err != nil {
		s.markUnreachable(cluster)
		k8sClusterSyncErrors.WithLabelValues(cluster.Code, "connection_failed").Inc()
		k8sClusterSyncDuration.WithLabelValues(cluster.Code, "failed").Observe(time.Since(startTime).Seconds())
		return nil, err
	}

	info, err := collectClusterInfo(ctx, clientset)
	if err != nil {
		s.markUnreachable(cluster)
		k8sClusterSyncErrors.WithLabelValues(cluster.Code, "collect_failed").Inc()
		k8sClusterSyncDuration.WithLabelValues(cluster.Code, "failed").Observe(time.Since(startTime).Seconds())
		return nil, errors.New("k8s.cluster.sync_failed")
	}

	now := time.Now()
	updates := map[string]interface{}{
		"status":             "healthy",
		"version":            info.Version,
		"total_nodes":        info.TotalNodes,
		"ready_nodes":        info.ReadyNodes,
		"total_pods":         info.TotalPods,
		"running_pods":       info.RunningPods,
		"cpu_capacity":       info.CPUCapacity,
		"cpu_allocatable":    info.CPUAllocatable,
		"memory_capacity":    info.MemoryCapacity,
		"memory_allocatable": info.MemoryAllocatable,
		"last_synced_at":     &now,
		"updated_at":         now,
	}
	if err := s.db.Model(cluster).Updates(updates).Error; err != nil {
		return nil, err
	}

	// 更新集群的最新指标
	cluster.Status = "healthy"
	cluster.TotalNodes = info.TotalNodes
	cluster.TotalPods = info.TotalPods
	cluster.CPUCapacity = info.CPUCapacity
	cluster.MemoryCapacity = info.MemoryCapacity
	RecordClusterMetrics(cluster)

	// 记录同步成功
	k8sClusterSyncDuration.WithLabelValues(cluster.Code, "success").Observe(time.Since(startTime).Seconds())

	return s.GetByID(id, dataScope)
}

// GetNodes returns a live view of the cluster's nodes. It is not persisted.
func (s *ClusterService) GetNodes(parent context.Context, id uint64, dataScope *common.DataScopeReq) (*NodeListResponse, error) {
	cluster, err := s.findCluster(id, dataScope)
	if err != nil {
		return nil, err
	}

	ctx, cancel := context.WithTimeout(parent, syncTimeout)
	defer cancel()

	clientset, err := s.clientsetForCluster(cluster)
	if err != nil {
		return nil, err
	}

	nodeList, err := clientset.CoreV1().Nodes().List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil, errors.New("k8s.cluster.sync_failed")
	}

	items := make([]NodeSnapshot, 0, len(nodeList.Items))
	for _, node := range nodeList.Items {
		items = append(items, toNodeSnapshot(&node))
	}
	return &NodeListResponse{Items: items, Total: len(items)}, nil
}

// GetClientset returns a live kubernetes clientset for a cluster after
// validating data scope access. Other k8s submodules (namespace, workload,
// release) reuse this to operate on the cluster without re-implementing
// kubeconfig decryption and access control.
func (s *ClusterService) GetClientset(id uint64, dataScope *common.DataScopeReq) (*kubernetes.Clientset, error) {
	return s.GetClientsetWithContext(context.Background(), id, dataScope)
}

// GetClientsetWithContext returns a live Kubernetes clientset while preserving
// the caller's cancellation and database query deadline.
func (s *ClusterService) GetClientsetWithContext(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*kubernetes.Clientset, error) {
	cluster, err := s.findClusterWithContext(ctx, id, dataScope)
	if err != nil {
		return nil, err
	}
	return s.clientsetForClusterWithContext(ctx, cluster)
}

// GetClientsetForIdentity returns a pooled Kubernetes clientset configured to
// impersonate the server-derived identity, along with its DualIdentityAudit.
func (s *ClusterService) GetClientsetForIdentity(ctx context.Context, id uint64, identity k8spkg.ImpersonationIdentity, dataScope *common.DataScopeReq) (*kubernetes.Clientset, k8spkg.DualIdentityAudit, error) {
	cluster, err := s.findClusterWithContext(ctx, id, dataScope)
	if err != nil {
		return nil, k8spkg.DualIdentityAudit{}, err
	}
	kubeconfig, err := s.decryptClusterKubeconfig(ctx, cluster)
	if err != nil {
		return nil, k8spkg.DualIdentityAudit{}, err
	}
	clientset, audit, err := s.clientPool.GetOrCreateForIdentity(cluster.ID, kubeconfig, identity)
	if err != nil {
		return nil, k8spkg.DualIdentityAudit{}, err
	}
	k8spkg.RecordDualIdentityAudit(ctx, audit)
	return clientset, audit, nil
}

func (s *ClusterService) decryptClusterKubeconfig(ctx context.Context, cluster *Cluster) (string, error) {
	var encrypted string
	if cluster.KubeconfigCredentialRefID > 0 {
		var ref ClusterCredentialRef
		if err := s.scoped(s.db.WithContext(ctx)).First(&ref, cluster.KubeconfigCredentialRefID).Error; err == nil && ref.Status == credentialStatusActive {
			encrypted = ref.Encrypted
		}
	}
	if encrypted == "" {
		encrypted = cluster.KubeconfigEncrypted
	}
	if strings.TrimSpace(encrypted) == "" {
		return "", errors.New("k8s.cluster.credential_not_found")
	}
	return k8spkg.DecryptKubeconfig(encrypted)
}

func (s *ClusterService) clientsetForCluster(cluster *Cluster) (*kubernetes.Clientset, error) {
	return s.clientsetForClusterWithContext(context.Background(), cluster)
}

func (s *ClusterService) clientsetForClusterWithContext(ctx context.Context, cluster *Cluster) (*kubernetes.Clientset, error) {
	kubeconfig, err := s.decryptClusterKubeconfig(ctx, cluster)
	if err != nil {
		return nil, err
	}
	if identity, ok := k8spkg.ImpersonationIdentityFromContext(ctx); ok {
		clientset, audit, err := s.clientPool.GetOrCreateForIdentity(cluster.ID, kubeconfig, identity)
		if err != nil {
			return nil, err
		}
		k8spkg.RecordDualIdentityAudit(ctx, audit)
		return clientset, nil
	}
	return s.clientPool.GetOrCreate(cluster.ID, kubeconfig)
}

// GetDynamicClient returns a dynamic client for accessing CRDs (e.g., Velero resources).
func (s *ClusterService) GetDynamicClient(id uint64, dataScope *common.DataScopeReq) (dynamic.Interface, error) {
	return s.GetDynamicClientWithContext(context.Background(), id, dataScope)
}

// GetDynamicClientWithContext returns a dynamic client with context support.
func (s *ClusterService) GetDynamicClientWithContext(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (dynamic.Interface, error) {
	cluster, err := s.findClusterWithContext(ctx, id, dataScope)
	if err != nil {
		return nil, err
	}
	return s.dynamicClientForClusterWithContext(ctx, cluster)
}

func (s *ClusterService) dynamicClientForClusterWithContext(ctx context.Context, cluster *Cluster) (dynamic.Interface, error) {
	kubeconfig, err := s.decryptClusterKubeconfig(ctx, cluster)
	if err != nil {
		return nil, err
	}
	if identity, ok := k8spkg.ImpersonationIdentityFromContext(ctx); ok {
		restConfig, audit, err := k8spkg.RESTConfigForIdentity(cluster.ID, kubeconfig, identity)
		if err != nil {
			return nil, err
		}
		k8spkg.RecordDualIdentityAudit(ctx, audit)
		return dynamic.NewForConfig(restConfig)
	}
	restConfig, err := k8spkg.RESTConfigFromKubeconfig(kubeconfig)
	if err != nil {
		return nil, err
	}
	return dynamic.NewForConfig(restConfig)
}

func clusterCredentialResponse(ref *ClusterCredentialRef) ClusterCredentialResponse {
	return ClusterCredentialResponse{ID: ref.ID, ClusterID: ref.ClusterID, Version: ref.Version, Status: ref.Status}
}

// GetCredential returns redacted credential reference metadata for an authorized cluster.
func (s *ClusterService) GetCredential(id uint64, dataScope *common.DataScopeReq) (*ClusterCredentialResponse, error) {
	cluster, err := s.findCluster(id, dataScope)
	if err != nil {
		return nil, err
	}
	if cluster.KubeconfigCredentialRefID == 0 {
		return nil, errors.New("k8s.cluster.credential_not_found")
	}
	var ref ClusterCredentialRef
	if err := s.scoped(s.db).First(&ref, cluster.KubeconfigCredentialRefID).Error; err != nil {
		return nil, errors.New("k8s.cluster.credential_not_found")
	}
	result := clusterCredentialResponse(&ref)
	return &result, nil
}

// RotateCredential replaces encrypted kubeconfig material for an authorized cluster.
func (s *ClusterService) RotateCredential(id uint64, req RotateClusterCredentialRequest, actor string, dataScope *common.DataScopeReq) (*ClusterCredentialResponse, error) {
	if _, err := k8spkg.NewClientFromKubeconfig(req.Kubeconfig); err != nil {
		return nil, err
	}
	encrypted, err := k8spkg.EncryptKubeconfig(req.Kubeconfig)
	if err != nil {
		return nil, err
	}
	var response ClusterCredentialResponse
	err = s.WithClusterLock(id, dataScope, func(tx *gorm.DB, cluster *Cluster) error {
		updates := map[string]interface{}{"api_server": k8spkg.ExtractAPIServer(req.Kubeconfig), "updated_by": actor, "updated_at": time.Now()}
		if err := s.rotateCredentialInTransaction(tx, cluster, encrypted, updates); err != nil {
			return err
		}
		if err := tx.Model(cluster).Updates(updates).Error; err != nil {
			return err
		}
		var ref ClusterCredentialRef
		if err := s.scoped(tx).First(&ref, cluster.KubeconfigCredentialRefID).Error; err != nil {
			return err
		}
		response = clusterCredentialResponse(&ref)
		return nil
	})
	if err != nil {
		return nil, err
	}
	// The credential replaced in the committed transaction invalidates every
	// warmed client for this cluster; drop them now that the new material is
	// durable. Digest-keyed lookups would already miss the old entry, so this
	// is prompt cache hygiene rather than the correctness mechanism.
	s.clientPool.Evict(id)
	return &response, nil
}

func (s *ClusterService) rotateCredentialInTransaction(tx *gorm.DB, cluster *Cluster, encrypted string, updates map[string]interface{}) error {
	// Update is wrapped by the caller's transaction. The active reference is
	// versioned in place so queued operations can detect a rotated credential.
	var ref ClusterCredentialRef
	if cluster.KubeconfigCredentialRefID > 0 && s.scoped(tx).First(&ref, cluster.KubeconfigCredentialRefID).Error == nil {
		return tx.Model(&ref).Updates(map[string]any{"encrypted": encrypted, "version": ref.Version + 1, "status": credentialStatusActive, "updated_at": time.Now()}).Error
	}
	ref = ClusterCredentialRef{TenantID: cluster.TenantID, ClusterID: cluster.ID, Encrypted: encrypted, Version: 1, Status: credentialStatusActive, CreatedAt: time.Now(), UpdatedAt: time.Now()}
	if err := tx.Create(&ref).Error; err != nil {
		return err
	}
	cluster.KubeconfigCredentialRefID = ref.ID
	updates["kubeconfig_credential_ref_id"] = ref.ID
	return nil
}

// GetMeta returns the business scope and department ids for a cluster after
// validating data scope access. Release records inherit these ids so release
// history is filtered by the same boundaries as the cluster.
func (s *ClusterService) GetMeta(id uint64, dataScope *common.DataScopeReq) (businessScopeID, deptID uint64, err error) {
	cluster, err := s.findCluster(id, dataScope)
	if err != nil {
		return 0, 0, err
	}
	return cluster.BusinessScopeID, cluster.DeptID, nil
}

func (s *ClusterService) markUnreachable(cluster *Cluster) {
	_ = s.db.Model(cluster).Updates(map[string]interface{}{
		"status":     "unreachable",
		"updated_at": time.Now(),
	})
}

func (s *ClusterService) findCluster(id uint64, dataScope *common.DataScopeReq) (*Cluster, error) {
	return s.findClusterWithContext(context.Background(), id, dataScope)
}

func (s *ClusterService) findClusterWithContext(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*Cluster, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var cluster Cluster
	if err := s.clusterQuery(dataScope).WithContext(ctx).First(&cluster, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("k8s.cluster.not_found")
		}
		return nil, err
	}
	return &cluster, nil
}

func (s *ClusterService) codeExists(code string, excludeID uint64) bool {
	var count int64
	q := s.scoped(s.db.Model(&Cluster{})).Where("code = ?", code)
	if excludeID > 0 {
		q = q.Where("id != ?", excludeID)
	}
	q.Count(&count)
	return count > 0
}

func (s *ClusterService) getBusinessScope(id uint64, dataScope *common.DataScopeReq) (bizcap.BizScopeRef, error) {
	if id == 0 {
		return bizcap.BizScopeRef{}, errors.New("business.bizscope.notFound")
	}
	if !s.bizScopeIntegrationEnabled() || s.bizScopeReader == nil {
		return bizcap.BizScopeRef{}, errors.New("business.module_governance.integration_disabled")
	}
	return s.bizScopeReader.GetActive(tenantcontext.With(context.Background(), s.TenantCtx), id, dataScope)
}

func toResponse(c *Cluster) ClusterResponse {
	lastSynced := ""
	if c.LastSyncedAt != nil {
		lastSynced = c.LastSyncedAt.Format(time.RFC3339)
	}
	response := ClusterResponse{
		ID:                c.ID,
		Code:              c.Code,
		Name:              c.Name,
		Environment:       c.Environment,
		BusinessScopeID:   c.BusinessScopeID,
		BusinessScopeName: c.BusinessScopeName,
		DeptID:            c.DeptID,
		APIServer:         c.APIServer,
		Version:           c.Version,
		Status:            c.Status,
		TotalNodes:        c.TotalNodes,
		ReadyNodes:        c.ReadyNodes,
		TotalPods:         c.TotalPods,
		RunningPods:       c.RunningPods,
		CPUCapacity:       c.CPUCapacity,
		CPUAllocatable:    c.CPUAllocatable,
		MemoryCapacity:    c.MemoryCapacity,
		MemoryAllocatable: c.MemoryAllocatable,
		LastSyncedAt:      lastSynced,
		Remark:            c.Remark,
		CreatedAt:         c.CreatedAt.Format(time.RFC3339),
		UpdatedAt:         c.UpdatedAt.Format(time.RFC3339),
		CreatedBy:         c.CreatedBy,
		UpdatedBy:         c.UpdatedBy,
		CredentialRefID:   c.KubeconfigCredentialRefID,
	}
	return response
}

func (s *ClusterService) enrichCredentialMetadata(response *ClusterResponse, refID uint64) {
	if refID == 0 || s.db == nil {
		return
	}
	var ref ClusterCredentialRef
	if s.scoped(s.db.Select("id", "version", "status")).First(&ref, refID).Error == nil {
		response.CredentialVersion = ref.Version
		response.CredentialStatus = ref.Status
	}
}

type clusterInfo struct {
	Version           string
	TotalNodes        int
	ReadyNodes        int
	TotalPods         int
	RunningPods       int
	CPUCapacity       float64
	CPUAllocatable    float64
	MemoryCapacity    float64
	MemoryAllocatable float64
}

func collectClusterInfo(ctx context.Context, clientset kubernetes.Interface) (*clusterInfo, error) {
	versionInfo, err := clientset.Discovery().ServerVersion()
	if err != nil {
		return nil, err
	}
	nodes, err := clientset.CoreV1().Nodes().List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil, err
	}
	pods, err := clientset.CoreV1().Pods("").List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil, err
	}

	info := &clusterInfo{
		Version:    versionInfo.GitVersion,
		TotalNodes: len(nodes.Items),
		TotalPods:  len(pods.Items),
	}
	for _, node := range nodes.Items {
		if isNodeReady(&node) {
			info.ReadyNodes++
		}
		info.CPUCapacity += quantityToCores(node.Status.Capacity.Cpu())
		info.CPUAllocatable += quantityToCores(node.Status.Allocatable.Cpu())
		info.MemoryCapacity += quantityToGB(node.Status.Capacity.Memory())
		info.MemoryAllocatable += quantityToGB(node.Status.Allocatable.Memory())
	}
	for _, pod := range pods.Items {
		if pod.Status.Phase == corev1.PodRunning {
			info.RunningPods++
		}
	}
	return info, nil
}

func isNodeReady(node *corev1.Node) bool {
	for _, cond := range node.Status.Conditions {
		if cond.Type == corev1.NodeReady {
			return cond.Status == corev1.ConditionTrue
		}
	}
	return false
}

func quantityToCores(q *resource.Quantity) float64 {
	if q == nil {
		return 0
	}
	return float64(q.MilliValue()) / 1000.0
}

func quantityToGB(q *resource.Quantity) float64 {
	if q == nil {
		return 0
	}
	return float64(q.Value()) / (1024 * 1024 * 1024)
}

func toNodeSnapshot(node *corev1.Node) NodeSnapshot {
	ip := ""
	os := node.Status.NodeInfo.OSImage
	for _, addr := range node.Status.Addresses {
		if addr.Type == corev1.NodeInternalIP {
			ip = addr.Address
			break
		}
	}
	status := "unknown"
	for _, cond := range node.Status.Conditions {
		if cond.Type == corev1.NodeReady {
			if cond.Status == corev1.ConditionTrue {
				status = "ready"
			} else {
				status = "not_ready"
			}
			break
		}
	}
	return NodeSnapshot{
		Name:            node.Name,
		Status:          status,
		InternalIP:      ip,
		OS:              os,
		KubeletVersion:  node.Status.NodeInfo.KubeletVersion,
		CPUCapacity:     node.Status.Capacity.Cpu().String(),
		MemoryCapacity:  node.Status.Capacity.Memory().String(),
		PodCapacity:     node.Status.Capacity.Pods().Value(),
		AllocatablePods: node.Status.Allocatable.Pods().Value(),
	}
}
