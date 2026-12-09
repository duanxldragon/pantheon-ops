package rbac

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	k8spkg "github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/pkg"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/datatypes"
	"gorm.io/gorm"
)

// RBAC grant and tenant-cluster authorization errors.
var (
	ErrTenantClusterGrantNotFound  = errors.New("k8s.rbac.tenant_cluster_grant_not_found")
	ErrTenantClusterGrantDisabled  = errors.New("k8s.rbac.tenant_cluster_grant_disabled")
	ErrTenantClusterCeilingExceed  = errors.New("k8s.rbac.role_exceeds_tenant_ceiling")
	ErrTenantClusterNamespaceDeny  = errors.New("k8s.rbac.namespace_not_authorized_for_tenant")
	ErrRBACGrantNotFound           = errors.New("k8s.rbac.grant_not_found")
	ErrRBACGrantInvalidTransition  = errors.New("k8s.rbac.grant_invalid_state_transition")
	ErrRBACDriftNotFound           = errors.New("k8s.rbac.drift_not_found")
	ErrRBACPlatformAdminSeparation = errors.New("k8s.rbac.platform_admin_not_auto_cluster_admin")
)

const (
	defaultRBACPageSize       = 20
	maxRBACPageSize           = 100
	rbacWhereID               = "id = ?"
	rbacWhereTenantID         = "tenant_id = ?"
	rbacWhereClusterID        = "cluster_id = ?"
	rbacWhereTenantAndCluster = "tenant_id = ? AND cluster_id = ?"
)

// FormatManagedBindingName produces the deterministic, DNS-1123 compliant K8s
// RoleBinding/ClusterRoleBinding name for a grant.
func FormatManagedBindingName(grantID uint64) string {
	return fmt.Sprintf("pantheon-ops-grant-%d", grantID)
}

// UpsertTenantClusterGrant creates or updates a tenant's authorized cluster
// ceiling (allowed namespaces, max role template, enabled status).
func (s *K8sRBACService) UpsertTenantClusterGrant(ctx context.Context, req UpsertTenantClusterGrantRequest, actor string) (*TenantClusterGrantResponse, error) {
	if s == nil || s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if req.ClusterID == 0 {
		return nil, errors.New("k8s.rbac.cluster_id_required")
	}
	if err := ValidateRoleTemplate(req.MaxRoleTemplate); err != nil {
		return nil, err
	}

	tenantID := s.TenantOwnerID()
	if req.TargetTenantID > 0 && s.TenantCtx == nil {
		tenantID = req.TargetTenantID
	}

	cleanNS := sanitizeNamespaces(req.AllowedNamespaces)
	rawNS, err := json.Marshal(cleanNS)
	if err != nil {
		return nil, err
	}
	enabled := true
	if req.Enabled != nil {
		enabled = *req.Enabled
	}

	var existing TenantClusterGrant
	err = s.db.WithContext(ctx).
		Where(rbacWhereTenantAndCluster, tenantID, req.ClusterID).
		First(&existing).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}

	now := time.Now().UTC()
	if errors.Is(err, gorm.ErrRecordNotFound) {
		row := TenantClusterGrant{
			TenantID:          tenantID,
			ClusterID:         req.ClusterID,
			AllowedNamespaces: datatypes.JSON(rawNS),
			MaxRoleTemplate:   strings.TrimSpace(req.MaxRoleTemplate),
			Enabled:           enabled,
			GrantedBy:         strings.TrimSpace(actor),
			Remark:            strings.TrimSpace(req.Remark),
			CreatedBy:         strings.TrimSpace(actor),
			UpdatedBy:         strings.TrimSpace(actor),
			CreatedAt:         now,
			UpdatedAt:         now,
		}
		if err := s.db.WithContext(ctx).Create(&row).Error; err != nil {
			return nil, err
		}
		resp := toTenantClusterGrantResponse(&row)
		return &resp, nil
	}

	updates := map[string]any{
		"allowed_namespaces": datatypes.JSON(rawNS),
		"max_role_template":  strings.TrimSpace(req.MaxRoleTemplate),
		"enabled":            enabled,
		"remark":             strings.TrimSpace(req.Remark),
		"updated_by":         strings.TrimSpace(actor),
		"updated_at":         now,
	}
	if err := s.db.WithContext(ctx).Model(&TenantClusterGrant{}).Where(rbacWhereID, existing.ID).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	if err := s.db.WithContext(ctx).First(&existing, existing.ID).Error; err != nil {
		return nil, err
	}
	resp := toTenantClusterGrantResponse(&existing)
	return &resp, nil
}

// ListTenantClusterGrants returns tenant-scoped cluster authorizations.
func (s *K8sRBACService) ListTenantClusterGrants(ctx context.Context, q TenantClusterGrantQuery) (*TenantClusterGrantListResponse, error) {
	if s == nil || s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	page, pageSize, offset := common.NormalizePagination(q.Page, q.PageSize, maxRBACPageSize)
	if q.PageSize <= 0 {
		pageSize = defaultRBACPageSize
		offset = (page - 1) * pageSize
	}

	db := s.Scoped(s.db.WithContext(ctx).Model(&TenantClusterGrant{}))
	if q.ClusterID > 0 {
		db = db.Where(rbacWhereClusterID, q.ClusterID)
	}
	if q.Enabled != nil {
		db = db.Where("enabled = ?", *q.Enabled)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	var rows []TenantClusterGrant
	if err := db.Order("id DESC").Offset(offset).Limit(pageSize).Find(&rows).Error; err != nil {
		return nil, err
	}
	items := make([]TenantClusterGrantResponse, 0, len(rows))
	for i := range rows {
		items = append(items, toTenantClusterGrantResponse(&rows[i]))
	}
	return &TenantClusterGrantListResponse{
		Items:    items,
		Total:    total,
		Page:     page,
		PageSize: pageSize,
	}, nil
}

// DeleteTenantClusterGrant soft-deletes a tenant-cluster authorization.
func (s *K8sRBACService) DeleteTenantClusterGrant(ctx context.Context, id uint64) error {
	if s == nil || s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	res := s.Scoped(s.db.WithContext(ctx).Model(&TenantClusterGrant{})).Where(rbacWhereID, id).Delete(&TenantClusterGrant{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrTenantClusterGrantNotFound
	}
	return nil
}

// ValidateTenantClusterAccess verifies the tenant holds an enabled cluster
// authorization whose namespace and max_role_template ceilings permit the grant.
func (s *K8sRBACService) ValidateTenantClusterAccess(ctx context.Context, tenantID, clusterID uint64, scopeType, namespace, roleTemplate string) error {
	if s == nil || s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	var tcg TenantClusterGrant
	err := s.db.WithContext(ctx).
		Where(rbacWhereTenantAndCluster, tenantID, clusterID).
		First(&tcg).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrTenantClusterGrantNotFound
		}
		return err
	}
	if !tcg.Enabled {
		return ErrTenantClusterGrantDisabled
	}
	if RoleTemplateRank(roleTemplate) > RoleTemplateRank(tcg.MaxRoleTemplate) {
		return fmt.Errorf("%w: requested %q exceeds tenant max %q", ErrTenantClusterCeilingExceed, roleTemplate, tcg.MaxRoleTemplate)
	}
	allowedNS := decodeAllowedNamespaces(tcg.AllowedNamespaces)
	if len(allowedNS) == 0 {
		return fmt.Errorf("%w: tenant cluster grant has empty allowedNamespaces allowlist (fail-closed)", ErrTenantClusterNamespaceDeny)
	}
	if !slices.Contains(allowedNS, "*") {
		if strings.EqualFold(scopeType, ScopeCluster) {
			return fmt.Errorf("%w: cluster-scoped grant requires wildcard namespace authorization", ErrTenantClusterNamespaceDeny)
		}
		if !slices.Contains(allowedNS, strings.TrimSpace(namespace)) {
			return fmt.Errorf("%w: namespace %q not in tenant allowlist", ErrTenantClusterNamespaceDeny, namespace)
		}
	}
	return nil
}

// CreateGrant creates a user RBAC grant in Pending status after validating
// template safety, scope constraints, and tenant-cluster authorization ceiling.
func (s *K8sRBACService) CreateGrant(ctx context.Context, req CreateRBACGrantRequest, actor string) (*RBACGrant, error) {
	if s == nil || s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	if req.ClusterID == 0 || req.UserID == 0 {
		return nil, errors.New("k8s.rbac.cluster_and_user_required")
	}
	scopeType := strings.ToLower(strings.TrimSpace(req.ScopeType))
	namespace := strings.TrimSpace(req.Namespace)
	roleTemplate := strings.TrimSpace(req.RoleTemplate)
	if err := ValidateScopeForTemplate(roleTemplate, scopeType, namespace); err != nil {
		return nil, err
	}

	tenantID := s.TenantOwnerID()
	if err := s.ValidateTenantClusterAccess(ctx, tenantID, req.ClusterID, scopeType, namespace, roleTemplate); err != nil {
		return nil, err
	}

	subjectName := k8spkg.FormatImpersonationSubject(tenantID, req.UserID)
	now := time.Now().UTC()
	approvalStatus := ApprovalStatusPending
	approvedBy := ""
	var approvedAt *time.Time
	// High-privilege k8s_cluster_admin grants must NEVER be auto-approved.
	if req.AutoApprove && roleTemplate != TemplateClusterAdmin {
		approvalStatus = ApprovalStatusApproved
		approvedBy = strings.TrimSpace(actor)
		approvedAt = &now
	}

	grant := RBACGrant{
		TenantID:       tenantID,
		ClusterID:      req.ClusterID,
		UserID:         req.UserID,
		Username:       strings.TrimSpace(req.Username),
		ScopeType:      scopeType,
		Namespace:      namespace,
		RoleTemplate:   roleTemplate,
		Status:         GrantStatusPending,
		ApprovalStatus: approvalStatus,
		ApprovedBy:     approvedBy,
		ApprovedAt:     approvedAt,
		K8sSubjectName: subjectName,
		ExpiresAt:      req.ExpiresAt,
		GrantedBy:      strings.TrimSpace(actor),
		Remark:         strings.TrimSpace(req.Remark),
		CreatedAt:      now,
		UpdatedAt:      now,
	}

	if err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&grant).Error; err != nil {
			return err
		}
		bindingName := FormatManagedBindingName(grant.ID)
		if err := tx.Model(&RBACGrant{}).
			Where(rbacWhereID, grant.ID).
			Updates(map[string]any{"k8s_binding_name": bindingName}).Error; err != nil {
			return err
		}
		grant.K8sBindingName = bindingName
		return nil
	}); err != nil {
		return nil, err
	}
	return &grant, nil
}

// ListGrants lists tenant-scoped user RBAC grants.
func (s *K8sRBACService) ListGrants(ctx context.Context, q RBACGrantQuery) (*RBACGrantListResponse, error) {
	if s == nil || s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	page, pageSize, offset := common.NormalizePagination(q.Page, q.PageSize, maxRBACPageSize)
	if q.PageSize <= 0 {
		pageSize = defaultRBACPageSize
		offset = (page - 1) * pageSize
	}

	db := s.Scoped(s.db.WithContext(ctx).Model(&RBACGrant{}))
	if q.ClusterID > 0 {
		db = db.Where(rbacWhereClusterID, q.ClusterID)
	}
	if q.UserID > 0 {
		db = db.Where("user_id = ?", q.UserID)
	}
	if strings.TrimSpace(q.ScopeType) != "" {
		db = db.Where("scope_type = ?", strings.ToLower(strings.TrimSpace(q.ScopeType)))
	}
	if strings.TrimSpace(q.Namespace) != "" {
		db = db.Where("namespace = ?", strings.TrimSpace(q.Namespace))
	}
	if strings.TrimSpace(q.RoleTemplate) != "" {
		db = db.Where("role_template = ?", strings.TrimSpace(q.RoleTemplate))
	}
	if strings.TrimSpace(q.Status) != "" {
		db = db.Where("status = ?", strings.TrimSpace(q.Status))
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	var rows []RBACGrant
	if err := db.Order("id DESC").Offset(offset).Limit(pageSize).Find(&rows).Error; err != nil {
		return nil, err
	}
	return &RBACGrantListResponse{
		Items:    rows,
		Total:    total,
		Page:     page,
		PageSize: pageSize,
	}, nil
}

// GetGrant fetches one tenant-scoped RBAC grant by ID.
func (s *K8sRBACService) GetGrant(ctx context.Context, id uint64) (*RBACGrant, error) {
	if s == nil || s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	var grant RBACGrant
	if err := s.Scoped(s.db.WithContext(ctx)).Where(rbacWhereID, id).First(&grant).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrRBACGrantNotFound
		}
		return nil, err
	}
	return &grant, nil
}

// UpdateGrant modifies a non-revoked grant and transitions active grants to
// Updating so the declarative reconciler converges the K8s binding.
func (s *K8sRBACService) UpdateGrant(ctx context.Context, id uint64, req UpdateRBACGrantRequest, actor string) (*RBACGrant, error) {
	grant, err := s.GetGrant(ctx, id)
	if err != nil {
		return nil, err
	}
	if grant.Status == GrantStatusRevoking || grant.Status == GrantStatusRevoked || grant.RevokedBy != "" || grant.RevokeReason != "" {
		return nil, ErrRBACGrantInvalidTransition
	}

	nextTemplate := grant.RoleTemplate
	if strings.TrimSpace(req.RoleTemplate) != "" {
		nextTemplate = strings.TrimSpace(req.RoleTemplate)
	}
	nextNamespace := grant.Namespace
	if trimmedNS := strings.TrimSpace(req.Namespace); trimmedNS != "" && trimmedNS != grant.Namespace {
		// Namespace is immutable on an existing grant so old RoleBindings are
		// never orphaned; callers must revoke and create a new grant instead.
		return nil, ErrRBACGrantInvalidTransition
	}
	if err := ValidateScopeForTemplate(nextTemplate, grant.ScopeType, nextNamespace); err != nil {
		return nil, err
	}
	if err := s.ValidateTenantClusterAccess(ctx, grant.TenantID, grant.ClusterID, grant.ScopeType, nextNamespace, nextTemplate); err != nil {
		return nil, err
	}

	escalated := RoleTemplateRank(nextTemplate) > RoleTemplateRank(grant.RoleTemplate)
	nextStatus := grant.Status
	if escalated {
		nextStatus = GrantStatusPending
	} else if grant.Status == GrantStatusActive || grant.Status == GrantStatusDrifted || grant.Status == GrantStatusFailed {
		nextStatus = GrantStatusUpdating
	}

	now := time.Now().UTC()
	updates := map[string]any{
		"role_template": nextTemplate,
		"namespace":     nextNamespace,
		"status":        nextStatus,
		"last_error":    "",
		"updated_at":    now,
	}
	if escalated {
		updates["approval_status"] = ApprovalStatusPending
		updates["approved_by"] = ""
		updates["approved_at"] = nil
		updates["granted_by"] = strings.TrimSpace(actor)
	}
	if req.ExpiresAt != nil {
		updates["expires_at"] = req.ExpiresAt
	}
	if req.Remark != "" {
		updates["remark"] = strings.TrimSpace(req.Remark)
	}
	if err := s.Scoped(s.db.WithContext(ctx).Model(&RBACGrant{})).Where(rbacWhereID, grant.ID).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	return s.GetGrant(ctx, grant.ID)
}

// ApproveGrant marks a pending grant approved so the async controller syncs it
// to Kubernetes.
func (s *K8sRBACService) ApproveGrant(ctx context.Context, id uint64, approver string) (*RBACGrant, error) {
	grant, err := s.GetGrant(ctx, id)
	if err != nil {
		return nil, err
	}
	if grant.Status == GrantStatusRevoking || grant.Status == GrantStatusRevoked || grant.RevokedBy != "" {
		return nil, ErrRBACGrantInvalidTransition
	}
	// Four-eyes separation of duties for high-privilege admin templates.
	if (grant.RoleTemplate == TemplateClusterAdmin || grant.RoleTemplate == TemplateNamespaceAdmin) &&
		strings.TrimSpace(grant.GrantedBy) != "" &&
		strings.TrimSpace(approver) != "" &&
		strings.EqualFold(strings.TrimSpace(grant.GrantedBy), strings.TrimSpace(approver)) {
		return nil, errors.New("k8s.rbac.self_approval_forbidden")
	}
	now := time.Now().UTC()
	nextStatus := grant.Status
	if nextStatus != GrantStatusActive {
		nextStatus = GrantStatusPending
	}
	updates := map[string]any{
		"approval_status": ApprovalStatusApproved,
		"approved_by":     strings.TrimSpace(approver),
		"approved_at":     &now,
		"status":          nextStatus,
		"last_error":      "",
		"updated_at":      now,
	}
	if err := s.Scoped(s.db.WithContext(ctx).Model(&RBACGrant{})).Where(rbacWhereID, grant.ID).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	return s.GetGrant(ctx, grant.ID)
}

// RevokeGrant transitions a grant into Revoking (highest priority in the async
// controller) so its managed K8s RoleBinding/ClusterRoleBinding is deleted.
func (s *K8sRBACService) RevokeGrant(ctx context.Context, id uint64, actor, reason string) (*RBACGrant, error) {
	grant, err := s.GetGrant(ctx, id)
	if err != nil {
		return nil, err
	}
	if grant.Status == GrantStatusRevoked {
		return grant, nil
	}
	now := time.Now().UTC()
	updates := map[string]any{
		"status":        GrantStatusRevoking,
		"revoked_by":    strings.TrimSpace(actor),
		"revoke_reason": strings.TrimSpace(reason),
		"last_error":    "",
		"updated_at":    now,
	}
	if err := s.Scoped(s.db.WithContext(ctx).Model(&RBACGrant{})).Where(rbacWhereID, grant.ID).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	return s.GetGrant(ctx, grant.ID)
}

// RetryGrant re-queues a Failed or Drifted grant for reconciliation.
func (s *K8sRBACService) RetryGrant(ctx context.Context, id uint64) (*RBACGrant, error) {
	grant, err := s.GetGrant(ctx, id)
	if err != nil {
		return nil, err
	}
	if grant.Status != GrantStatusFailed && grant.Status != GrantStatusDrifted {
		return nil, ErrRBACGrantInvalidTransition
	}
	nextStatus := GrantStatusUpdating
	if grant.RevokedBy != "" || grant.RevokeReason != "" {
		nextStatus = GrantStatusRevoking
	} else if grant.LastSyncedAt == nil {
		nextStatus = GrantStatusPending
	}
	updates := map[string]any{
		"status":      nextStatus,
		"last_error":  "",
		"retry_count": 0,
		"updated_at":  time.Now().UTC(),
	}
	if err := s.Scoped(s.db.WithContext(ctx).Model(&RBACGrant{})).Where(rbacWhereID, grant.ID).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	return s.GetGrant(ctx, grant.ID)
}

// RevokeUserGrants immediately transitions every active/pending/drifted/failed
// grant for a user within a tenant into Revoking. Designed for both periodic
// OwnerLifecycleReader scans and Base `contracts.RegisterUserStatusChangeHook`.
func (s *K8sRBACService) RevokeUserGrants(ctx context.Context, tenantID, userID uint64, reason string) error {
	if s == nil || s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	if userID == 0 {
		return nil
	}
	now := time.Now().UTC()
	updates := map[string]any{
		"status":        GrantStatusRevoking,
		"revoked_by":    "system:lifecycle",
		"revoke_reason": strings.TrimSpace(reason),
		"updated_at":    now,
	}
	return s.db.WithContext(ctx).Model(&RBACGrant{}).
		Where("tenant_id = ? AND user_id = ? AND status NOT IN ?", tenantID, userID, []string{GrantStatusRevoking, GrantStatusRevoked}).
		Updates(updates).Error
}

// RevokeTenantGrants immediately transitions all non-revoked grants of a
// disabled/archived tenant into Revoking.
func (s *K8sRBACService) RevokeTenantGrants(ctx context.Context, tenantID uint64, reason string) error {
	if s == nil || s.db == nil {
		return common.ErrDatabaseNotInitialized
	}
	now := time.Now().UTC()
	updates := map[string]any{
		"status":        GrantStatusRevoking,
		"revoked_by":    "system:lifecycle",
		"revoke_reason": strings.TrimSpace(reason),
		"updated_at":    now,
	}
	return s.db.WithContext(ctx).Model(&RBACGrant{}).
		Where("tenant_id = ? AND status NOT IN ?", tenantID, []string{GrantStatusRevoking, GrantStatusRevoked}).
		Updates(updates).Error
}

// EffectiveK8sAccessQuery groups the identity, target scope, and requested K8s
// resource/verb evaluated by EvaluateEffectiveK8sAccess.
type EffectiveK8sAccessQuery struct {
	TenantID         uint64
	UserID           uint64
	ClusterID        uint64
	Namespace        string
	Resource         string
	Verb             string
	PlatformRoleKeys []string
}

// EvaluateEffectiveK8sAccess enforces strict separation of duties between
// platform administration and Kubernetes resource operations:
//   - A platform `admin` role NEVER automatically grants Kubernetes
//     `cluster-admin` or any K8s resource permission.
//   - Access is granted ONLY if the user holds an `Active`, approved,
//     non-expired `RBACGrant` for the cluster (and namespace when scoped)
//     whose predefined role template explicitly allows (resource, verb).
func (s *K8sRBACService) EvaluateEffectiveK8sAccess(ctx context.Context, q EffectiveK8sAccessQuery) (bool, string, error) {
	if s == nil || s.db == nil {
		return false, "", common.ErrDatabaseNotInitialized
	}
	if q.UserID == 0 || q.ClusterID == 0 {
		return false, "", nil
	}
	now := time.Now().UTC()
	var grants []RBACGrant
	err := s.db.WithContext(ctx).
		Where("tenant_id = ? AND user_id = ? AND cluster_id = ? AND status = ? AND approval_status = ?",
			q.TenantID, q.UserID, q.ClusterID, GrantStatusActive, ApprovalStatusApproved).
		Find(&grants).Error
	if err != nil {
		return false, "", err
	}
	for _, g := range grants {
		if g.ExpiresAt != nil && !g.ExpiresAt.After(now) {
			continue
		}
		if g.ScopeType == ScopeNamespace && !strings.EqualFold(strings.TrimSpace(g.Namespace), strings.TrimSpace(q.Namespace)) {
			continue
		}
		if templateAllows(g.RoleTemplate, q.Resource, q.Verb) {
			return true, g.RoleTemplate, nil
		}
	}
	// Deliberately ignore PlatformRoleKeys (including "admin"): platform admins
	// must obtain an explicit K8s grant rather than inheriting cluster-admin.
	_ = q.PlatformRoleKeys
	return false, "", nil
}

func templateAllows(template, resource, verb string) bool {
	spec, ok := predefinedTemplates[strings.TrimSpace(template)]
	if !ok {
		return false
	}
	res := strings.ToLower(strings.TrimSpace(resource))
	v := strings.ToLower(strings.TrimSpace(verb))
	for _, rule := range spec.Rules {
		if slices.Contains(rule.Resources, res) && slices.Contains(rule.Verbs, v) {
			return true
		}
	}
	return false
}

// ListDriftEvents lists RBAC drift alerts scoped to the active tenant.
func (s *K8sRBACService) ListDriftEvents(ctx context.Context, q RBACDriftQuery) (*RBACDriftListResponse, error) {
	if s == nil || s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	page, pageSize, offset := common.NormalizePagination(q.Page, q.PageSize, maxRBACPageSize)
	if q.PageSize <= 0 {
		pageSize = defaultRBACPageSize
		offset = (page - 1) * pageSize
	}

	db := s.Scoped(s.db.WithContext(ctx).Model(&RBACDriftEvent{}))
	if q.ClusterID > 0 {
		db = db.Where(rbacWhereClusterID, q.ClusterID)
	}
	if strings.TrimSpace(q.Status) != "" {
		db = db.Where("status = ?", strings.TrimSpace(q.Status))
	}
	if strings.TrimSpace(q.Severity) != "" {
		db = db.Where("severity = ?", strings.TrimSpace(q.Severity))
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	var rows []RBACDriftEvent
	if err := db.Order("detected_at DESC, id DESC").Offset(offset).Limit(pageSize).Find(&rows).Error; err != nil {
		return nil, err
	}
	return &RBACDriftListResponse{
		Items:    rows,
		Total:    total,
		Page:     page,
		PageSize: pageSize,
	}, nil
}

// AcknowledgeDriftEvent marks an open RBAC drift alert acknowledged.
func (s *K8sRBACService) AcknowledgeDriftEvent(ctx context.Context, id uint64, actor string) (*RBACDriftEvent, error) {
	if s == nil || s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	now := time.Now().UTC()
	res := s.Scoped(s.db.WithContext(ctx).Model(&RBACDriftEvent{})).
		Where(rbacWhereID, id).
		Updates(map[string]any{
			"status":          DriftStatusAcknowledged,
			"acknowledged_by": strings.TrimSpace(actor),
			"acknowledged_at": &now,
			"updated_at":      now,
		})
	if res.Error != nil {
		return nil, res.Error
	}
	if res.RowsAffected == 0 {
		return nil, ErrRBACDriftNotFound
	}
	var event RBACDriftEvent
	if err := s.Scoped(s.db.WithContext(ctx)).Where(rbacWhereID, id).First(&event).Error; err != nil {
		return nil, err
	}
	return &event, nil
}

// UpsertOIDCConfig persists tenant/cluster OIDC federation settings.
func (s *K8sRBACService) UpsertOIDCConfig(ctx context.Context, req UpsertOIDCConfigRequest, actor string) (*k8spkg.TenantOIDCConfig, error) {
	if s == nil || s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	tenantID := s.TenantOwnerID()
	enabled := true
	if req.Enabled != nil {
		enabled = *req.Enabled
	}
	prefix := req.UsernamePrefix
	if strings.TrimSpace(prefix) == "" {
		prefix = k8spkg.DefaultOIDCUsernamePrefix
	}
	cfg := k8spkg.TenantOIDCConfig{
		TenantID:           tenantID,
		ClusterID:          req.ClusterID,
		IssuerURL:          strings.TrimSpace(req.IssuerURL),
		ClientID:           strings.TrimSpace(req.ClientID),
		UsernameClaim:      strings.TrimSpace(req.UsernameClaim),
		UsernamePrefix:     prefix,
		GroupsClaim:        strings.TrimSpace(req.GroupsClaim),
		GroupsPrefix:       strings.TrimSpace(req.GroupsPrefix),
		TokenTTLSeconds:    req.TokenTTLSeconds,
		RevocationEndpoint: strings.TrimSpace(req.RevocationEndpoint),
		AllowedAudiences:   req.AllowedAudiences,
		Enabled:            enabled,
	}
	if err := cfg.Validate(); err != nil {
		return nil, err
	}
	audRaw, err := json.Marshal(cfg.AllowedAudiences)
	if err != nil {
		return nil, err
	}

	var existing OIDCConfigModel
	err = s.db.WithContext(ctx).
		Where(rbacWhereTenantAndCluster, tenantID, req.ClusterID).
		First(&existing).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}
	now := time.Now().UTC()
	if errors.Is(err, gorm.ErrRecordNotFound) {
		model := OIDCConfigModel{
			TenantID:           tenantID,
			ClusterID:          req.ClusterID,
			IssuerURL:          cfg.IssuerURL,
			ClientID:           cfg.ClientID,
			UsernamePrefix:     cfg.UsernamePrefix,
			GroupsClaim:        cfg.GroupsClaim,
			TokenTTLSeconds:    cfg.TokenTTLSeconds,
			RevocationEndpoint: cfg.RevocationEndpoint,
			AllowedAudiences:   datatypes.JSON(audRaw),
			Enabled:            cfg.Enabled,
			UpdatedBy:          strings.TrimSpace(actor),
			CreatedAt:          now,
			UpdatedAt:          now,
		}
		if err := s.db.WithContext(ctx).Create(&model).Error; err != nil {
			return nil, err
		}
		return &cfg, nil
	}
	oidcUpdates := map[string]any{
		"issuer_url":          cfg.IssuerURL,
		"client_id":           cfg.ClientID,
		"username_prefix":     cfg.UsernamePrefix,
		"groups_claim":        cfg.GroupsClaim,
		"token_ttl_seconds":   cfg.TokenTTLSeconds,
		"revocation_endpoint": cfg.RevocationEndpoint,
		"allowed_audiences":   datatypes.JSON(audRaw),
		"enabled":             cfg.Enabled,
		"updated_by":          strings.TrimSpace(actor),
		"updated_at":          now,
	}
	if err := s.db.WithContext(ctx).Model(&OIDCConfigModel{}).Where(rbacWhereID, existing.ID).Updates(oidcUpdates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	return &cfg, nil
}

// GetOIDCConfig retrieves tenant/cluster OIDC federation settings.
func (s *K8sRBACService) GetOIDCConfig(ctx context.Context, clusterID uint64) (*k8spkg.TenantOIDCConfig, error) {
	if s == nil || s.db == nil {
		return nil, common.ErrDatabaseNotInitialized
	}
	var model OIDCConfigModel
	if err := s.Scoped(s.db.WithContext(ctx)).Where(rbacWhereClusterID, clusterID).First(&model).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, k8spkg.ErrOIDCConfigInvalid
		}
		return nil, err
	}
	var audiences []string
	if len(model.AllowedAudiences) > 0 {
		_ = json.Unmarshal(model.AllowedAudiences, &audiences)
	}
	return &k8spkg.TenantOIDCConfig{
		TenantID:           model.TenantID,
		ClusterID:          model.ClusterID,
		IssuerURL:          model.IssuerURL,
		ClientID:           model.ClientID,
		UsernameClaim:      k8spkg.DefaultOIDCUsernameClaim,
		UsernamePrefix:     model.UsernamePrefix,
		GroupsClaim:        model.GroupsClaim,
		GroupsPrefix:       k8spkg.DefaultOIDCGroupsPrefix,
		TokenTTLSeconds:    model.TokenTTLSeconds,
		RevocationEndpoint: model.RevocationEndpoint,
		AllowedAudiences:   audiences,
		Enabled:            model.Enabled,
	}, nil
}

func sanitizeNamespaces(in []string) []string {
	seen := make(map[string]struct{}, len(in))
	out := make([]string, 0, len(in))
	for _, raw := range in {
		ns := strings.TrimSpace(raw)
		if ns == "" {
			continue
		}
		if _, ok := seen[ns]; ok {
			continue
		}
		seen[ns] = struct{}{}
		out = append(out, ns)
	}
	return out
}

func decodeAllowedNamespaces(raw datatypes.JSON) []string {
	if len(raw) == 0 {
		return nil
	}
	var out []string
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil
	}
	return out
}

func toTenantClusterGrantResponse(row *TenantClusterGrant) TenantClusterGrantResponse {
	return TenantClusterGrantResponse{
		ID:                row.ID,
		TenantID:          row.TenantID,
		ClusterID:         row.ClusterID,
		AllowedNamespaces: decodeAllowedNamespaces(row.AllowedNamespaces),
		MaxRoleTemplate:   row.MaxRoleTemplate,
		Enabled:           row.Enabled,
		GrantedBy:         row.GrantedBy,
		Remark:            row.Remark,
		CreatedBy:         row.CreatedBy,
		UpdatedBy:         row.UpdatedBy,
		CreatedAt:         row.CreatedAt.Format(time.RFC3339),
		UpdatedAt:         row.UpdatedAt.Format(time.RFC3339),
	}
}

// tenantContextForID constructs the proper tenant.Context for background jobs.
func tenantContextForID(tenantID uint64) *tenant.Context {
	if tenantID == 0 {
		return &tenant.Context{TenantID: 0, Mode: tenant.ModeCompat}
	}
	return &tenant.Context{TenantID: tenantID, Mode: tenant.ModeMulti}
}
