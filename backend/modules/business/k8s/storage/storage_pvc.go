package storage

import (
	"context"
	"errors"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/rbac"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/api/resource"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

// CreatePVCRequest contains fields required to create a PersistentVolumeClaim in a live cluster.
type CreatePVCRequest struct {
	ClusterID      uint64   `json:"clusterId" binding:"required"`
	Namespace      string   `json:"namespace" binding:"required"`
	Name           string   `json:"name" binding:"required"`
	StorageClass   string   `json:"storageClass"`
	RequestStorage string   `json:"requestStorage" binding:"required"`
	AccessModes    []string `json:"accessModes"`
	VolumeMode     string   `json:"volumeMode"`
}

// CreatePVC creates a PVC in the live Kubernetes cluster and records its DB snapshot.
func (s *StorageService) CreatePVC(req CreatePVCRequest, dataScope *common.DataScopeReq) (*PVC, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if req.ClusterID == 0 || strings.TrimSpace(req.Namespace) == "" || strings.TrimSpace(req.Name) == "" {
		return nil, common.NewBadRequest(msgParamInvalid)
	}
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(req.ClusterID, req.Namespace, "storage:create"); err != nil {
		return nil, err
	}
	clientset, scope, err := s.clientScope(req.ClusterID, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()

	created, err := createPVCWithClientset(ctx, clientset, req)
	if err != nil {
		return nil, err
	}
	row := PVC{
		TenantID:        s.TenantOwnerID(),
		Name:            created.Name,
		Namespace:       created.Namespace,
		ClusterID:       req.ClusterID,
		BusinessScopeID: scope.businessScopeID,
		DeptID:          scope.deptID,
		PVName:          created.Spec.VolumeName,
		StorageClass:    storageClassName(created.Spec.StorageClassName),
		RequestStorage:  quantity(created.Spec.Resources.Requests, corev1.ResourceStorage),
		AccessModes:     jsonList(accessModes(created.Spec.AccessModes)),
		VolumeMode:      volumeMode(created.Spec.VolumeMode),
		Status:          string(created.Status.Phase),
		ResourceVersion: created.ResourceVersion,
	}
	if err := s.db.Create(&row).Error; err != nil {
		return nil, err
	}
	return &row, nil
}

// DeletePVCWithResourceVersion deletes a PVC from the live cluster with RV optimistic locking and removes its snapshot row.
func (s *StorageService) DeletePVCWithResourceVersion(id uint64, expectedResourceVersion string, dataScope *common.DataScopeReq) error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	var record PVC
	if err := s.scoped(s.db).Scopes(database.WithDataScope(dataScope)).First(&record, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return common.NewNotFound(msgStorageNotFound)
		}
		return err
	}
	if s.namespaceSvc == nil {
		return errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(record.ClusterID, record.Namespace, "delete"); err != nil {
		return err
	}
	if s.clusterSvc != nil {
		clientset, err := s.clusterSvc.GetClientset(record.ClusterID, dataScope)
		if err != nil {
			return err
		}
		ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
		defer cancel()
		if err := deletePVCWithClientset(ctx, clientset, record.Namespace, record.Name, expectedResourceVersion); err != nil {
			return err
		}
	}
	return s.scoped(s.db).Delete(&PVC{}, id).Error
}

func createPVCWithClientset(ctx context.Context, clientset kubernetes.Interface, req CreatePVCRequest) (*corev1.PersistentVolumeClaim, error) {
	qty, err := resource.ParseQuantity(strings.TrimSpace(req.RequestStorage))
	if err != nil || qty.Sign() <= 0 {
		return nil, common.NewBadRequest(msgParamInvalid)
	}
	modes := parseAccessModes(req.AccessModes)
	spec := corev1.PersistentVolumeClaimSpec{
		AccessModes: modes,
		Resources: corev1.VolumeResourceRequirements{
			Requests: corev1.ResourceList{
				corev1.ResourceStorage: qty,
			},
		},
	}
	if sc := strings.TrimSpace(req.StorageClass); sc != "" {
		spec.StorageClassName = &sc
	}
	if vm := strings.TrimSpace(req.VolumeMode); vm != "" {
		mode := corev1.PersistentVolumeMode(vm)
		spec.VolumeMode = &mode
	}
	pvc := &corev1.PersistentVolumeClaim{
		ObjectMeta: metav1.ObjectMeta{
			Name:      strings.TrimSpace(req.Name),
			Namespace: strings.TrimSpace(req.Namespace),
		},
		Spec: spec,
	}
	created, err := clientset.CoreV1().PersistentVolumeClaims(pvc.Namespace).Create(ctx, pvc, metav1.CreateOptions{})
	if err != nil {
		return nil, classifyStorageK8sError(err, "k8s.storage.pvc_create_failed")
	}
	return created, nil
}

func deletePVCWithClientset(ctx context.Context, clientset kubernetes.Interface, namespace, name, expectedRV string) error {
	opts := metav1.DeleteOptions{}
	if strings.TrimSpace(expectedRV) != "" {
		rv := strings.TrimSpace(expectedRV)
		opts.Preconditions = &metav1.Preconditions{ResourceVersion: &rv}
	}
	if err := clientset.CoreV1().PersistentVolumeClaims(namespace).Delete(ctx, name, opts); err != nil {
		if apierrors.IsNotFound(err) {
			return nil
		}
		return classifyStorageK8sError(err, "k8s.storage.delete_failed")
	}
	return nil
}

func parseAccessModes(modes []string) []corev1.PersistentVolumeAccessMode {
	if len(modes) == 0 {
		return []corev1.PersistentVolumeAccessMode{corev1.ReadWriteOnce}
	}
	out := make([]corev1.PersistentVolumeAccessMode, 0, len(modes))
	for _, m := range modes {
		trimmed := strings.TrimSpace(m)
		if trimmed != "" {
			out = append(out, corev1.PersistentVolumeAccessMode(trimmed))
		}
	}
	if len(out) == 0 {
		return []corev1.PersistentVolumeAccessMode{corev1.ReadWriteOnce}
	}
	return out
}

func classifyStorageK8sError(err error, fallbackKey string) error {
	switch {
	case apierrors.IsConflict(err) || apierrors.IsAlreadyExists(err):
		return common.NewConflict(msgStorageConflict)
	case apierrors.IsNotFound(err):
		return common.NewNotFound(msgStorageNotFound)
	case apierrors.IsForbidden(err):
		return common.NewForbidden("k8s.rbac.permission_denied")
	case apierrors.IsInvalid(err) || apierrors.IsBadRequest(err):
		return common.NewBadRequest(msgParamInvalid)
	default:
		return errors.New(fallbackKey)
	}
}

func storageErrorCode(err error) int {
	if errors.Is(err, common.ErrConflict) {
		return codeConflict
	}
	code := common.CodeForError(err)
	if code != common.CodeError || err == nil {
		return code
	}
	switch err.Error() {
	case "k8s.namespace.binding_required", "k8s.namespace.binding_invalid", "k8s.namespace.action_forbidden":
		return common.CodeForbidden
	case msgStorageNotFound:
		return common.CodeNotFound
	}
	return common.CodeError
}

// CreatePVC handles live PVC creation.
func (h *StorageHandler) CreatePVC(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.storage.audit.create_pvc", common.BusinessInsert)

	var req CreatePVCRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if h.rbacSvc != nil && !h.rbacSvc.CheckHandlerPermission(c, req.ClusterID, req.Namespace, rbac.ResourceTypeStorage, rbac.ActionCreate) {
		common.Fail(c, common.CodeForbidden, "k8s.rbac.permission_denied")
		return
	}
	created, err := h.service(c).CreatePVC(req, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, storageErrorCode(err), err, "k8s.storage.pvc_create_failed")
		return
	}
	common.Success(c, created)
}
