package role

import (
	"fmt"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/system/iam/permission"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/rbacbind"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type RoleService struct {
	db *gorm.DB
	// Scoper carries the per-request tenant context (contract §3.3/§4) with
	// the shared read filter and write owner. Bound from the Gin context by
	// the handler layer via WithTenantContext; nil stays unfiltered for
	// platform-internal paths, compat binds tenant_id=0.
	tenant.Scoper
}

// WithTenantContext returns a shallow view of the service bound to a request
// tenant context. Only a nil context returns the receiver unchanged.
func (s *RoleService) WithTenantContext(ctx *tenant.Context) *RoleService {
	if ctx == nil {
		return s
	}
	bound := *s
	bound.TenantCtx = ctx
	return &bound
}

type roleListAssociations struct {
	menus       map[uint64][]uint64
	permissions map[uint64][]string
	dataScopes  map[uint64]string
}

const deletedRoleKeyPrefix = "__deleted_role_"

const (
	errDatabaseNotInitialized = "database.not_initialized"
	condIDIn                  = "id IN ?"
	roleMembershipMatchesUser = "system_user_role.user_id = system_user.id AND system_user_role.tenant_id = system_user.tenant_id"
	roleMemberUserJoin        = "JOIN system_user_role ON " + roleMembershipMatchesUser
)

// The role data-scope table is owned by the permission domain:
// permission.PermissionRoleDataScopePolicy is the single Go model for
// system_role_data_scope (contract §2.3/§4). The former package-local mirror
// was field-for-field identical and is deleted so the two definitions can no
// longer drift; role already imports permission for policy sync.

func NewRoleService(db *gorm.DB) *RoleService {
	return &RoleService{db: db}
}

func (s *RoleService) Migrate() error {
	if s.db == nil {
		return common.NewBadRequest(errDatabaseNotInitialized)
	}
	if err := s.db.AutoMigrate(&SystemRole{}, &SystemRolePermission{}, &SystemRoleMenu{}, &permission.PermissionRoleDataScopePolicy{}); err != nil {
		return err
	}
	return s.Bootstrap()
}

func (s *RoleService) Bootstrap() error {
	if s.db == nil {
		return common.NewBadRequest(errDatabaseNotInitialized)
	}
	if err := s.releaseDeletedRoleKeys(); err != nil {
		return err
	}
	if err := s.ensureAdminRoleSeed(); err != nil {
		return err
	}
	if err := s.ensureAdminUserBinding(); err != nil {
		return err
	}
	if !s.db.Migrator().HasTable("system_menu") {
		return nil
	}
	return s.backfillRolePermissions()
}

// ListRoles 获取角色分页列表。
func (s *RoleService) ListRoles(query *RoleListQuery) (*RoleListPageResp, error) {
	if s.db == nil {
		return nil, common.NewBadRequest(errDatabaseNotInitialized)
	}

	var roles []SystemRole
	page, pageSize, offset := normalizeRolePageQuery(query)
	db := buildRoleListQuery(s.Scoped(s.db), query)

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}

	sortColumn, sortDesc := normalizeRoleSort(query)
	if err := db.
		Order(clause.OrderByColumn{
			Column: clause.Column{Name: sortColumn},
			Desc:   sortDesc,
		}).
		Order(clause.OrderByColumn{Column: clause.Column{Name: "id"}, Desc: sortDesc}).
		Offset(offset).
		Limit(pageSize).
		Find(&roles).Error; err != nil {
		return nil, err
	}

	associations, err := s.loadRoleListAssociations(roles)
	if err != nil {
		return nil, err
	}

	return &RoleListPageResp{
		Items:    buildRoleListItems(roles, associations),
		Total:    total,
		Page:     page,
		PageSize: pageSize,
	}, nil
}

func buildRoleListQuery(db *gorm.DB, query *RoleListQuery) *gorm.DB {
	db = db.Model(&SystemRole{})
	if query == nil {
		return db
	}
	if keyword := strings.TrimSpace(query.Keyword); keyword != "" {
		pattern := fmt.Sprintf("%%%s%%", common.EscapeLikePattern(keyword))
		db = db.Where("role_name LIKE ? OR role_key LIKE ?", pattern, pattern)
	}
	if roleName := strings.TrimSpace(query.RoleName); roleName != "" {
		db = db.Where("role_name LIKE ?", fmt.Sprintf("%%%s%%", common.EscapeLikePattern(roleName)))
	}
	if roleKey := strings.TrimSpace(query.RoleKey); roleKey != "" {
		db = db.Where("role_key LIKE ?", fmt.Sprintf("%%%s%%", common.EscapeLikePattern(roleKey)))
	}
	if query.Status != nil && common.IsEnabledStatus(*query.Status) {
		db = db.Where("status = ?", *query.Status)
	}
	return db
}

func (s *RoleService) loadRoleListAssociations(roles []SystemRole) (roleListAssociations, error) {
	roleIDs := make([]uint64, 0, len(roles))
	for _, item := range roles {
		roleIDs = append(roleIDs, item.ID)
	}
	menus, err := s.loadRoleMenus(roleIDs)
	if err != nil {
		return roleListAssociations{}, err
	}
	permissions, err := s.loadRolePermissions(roleIDs)
	if err != nil {
		return roleListAssociations{}, err
	}
	return roleListAssociations{
		menus:       menus,
		permissions: permissions,
		dataScopes:  s.loadRoleDataScopes(roleIDs),
	}, nil
}

func buildRoleListItems(roles []SystemRole, associations roleListAssociations) []RoleListResp {
	items := make([]RoleListResp, 0, len(roles))
	for _, item := range roles {
		// 关联查询按角色 ID 聚合, 无关联记录的角色拿到的切片为 nil,
		// 若直接序列化会得到 null, 与前端 "menuIds: number[]" 契约不符
		// (RoleRow.menuIds.map 在 null 上直接抛错), 这里统一归一化为空切片。
		menuIDs := associations.menus[item.ID]
		if menuIDs == nil {
			menuIDs = make([]uint64, 0)
		}
		permissionKeys := associations.permissions[item.ID]
		if permissionKeys == nil {
			permissionKeys = make([]string, 0)
		}
		items = append(items, RoleListResp{
			ID:             item.ID,
			RoleName:       item.RoleName,
			RoleKey:        item.RoleKey,
			Sort:           item.Sort,
			Status:         item.Status,
			CreatedAt:      item.CreatedAt.Format(time.RFC3339),
			MenuIDs:        menuIDs,
			PermissionKeys: permissionKeys,
			DataScope:      associations.dataScopes[item.ID],
		})
	}
	return items
}

func (s *RoleService) ListRoleMembers(roleID uint64, query *RoleMemberQuery) (*RoleMemberPageResp, error) {
	if s.db == nil {
		return nil, common.NewBadRequest(errDatabaseNotInitialized)
	}
	if _, err := s.getRole(roleID); err != nil {
		return nil, err
	}
	return s.listUsersByRoleMembership(roleID, query, true)
}

func (s *RoleService) populateRoleMemberCounts(items []RoleListResp, canReadMembers func(uint64) bool) {
	indices := make(map[uint64]int, len(items))
	roleIDs := make([]uint64, 0, len(items))
	for index, item := range items {
		if canReadMembers(item.ID) {
			indices[item.ID] = index
			roleIDs = append(roleIDs, item.ID)
		}
	}
	if len(roleIDs) == 0 {
		return
	}

	var totals []struct {
		RoleID uint64
		Total  int64
	}
	if err := s.Scoped(s.db.Table("system_user")).
		Joins(roleMemberUserJoin).
		Select("system_user_role.role_id, COUNT(*) AS total").
		Where("system_user_role.role_id IN ?", roleIDs).
		Group("system_user_role.role_id").
		Scan(&totals).Error; err != nil {
		// Keep the list available when optional membership data is unavailable.
		return
	}

	for _, index := range indices {
		items[index].MemberCount = new(int64)
	}
	for _, total := range totals {
		*items[indices[total.RoleID]].MemberCount = total.Total
	}
}

func (s *RoleService) ListAssignableUsers(roleID uint64, query *RoleMemberQuery) (*RoleMemberPageResp, error) {
	if s.db == nil {
		return nil, common.NewBadRequest(errDatabaseNotInitialized)
	}
	if _, err := s.getRole(roleID); err != nil {
		return nil, err
	}
	return s.listUsersByRoleMembership(roleID, query, false)
}

func (s *RoleService) AddRoleMembers(roleID uint64, userIDs []uint64) (int, error) {
	if s.db == nil {
		return 0, common.NewBadRequest(errDatabaseNotInitialized)
	}
	if _, err := s.getRole(roleID); err != nil {
		return 0, err
	}

	normalizedUserIDs := normalizeUint64IDs(userIDs)
	if len(normalizedUserIDs) == 0 {
		return 0, common.NewBadRequest("user.batch.empty")
	}
	if err := s.ensureUsersExist(normalizedUserIDs); err != nil {
		return 0, err
	}

	var existingRows []struct {
		UserID uint64 `gorm:"column:user_id"`
	}
	if err := s.Scoped(s.db.Table("system_user_role")).
		Select("user_id").
		Where("role_id = ? AND user_id IN ?", roleID, normalizedUserIDs).
		Scan(&existingRows).Error; err != nil {
		return 0, err
	}

	existing := make(map[uint64]struct{}, len(existingRows))
	for _, row := range existingRows {
		existing[row.UserID] = struct{}{}
	}

	userIDsToAdd := make([]uint64, 0, len(normalizedUserIDs))
	for _, userID := range normalizedUserIDs {
		if _, ok := existing[userID]; ok {
			continue
		}
		userIDsToAdd = append(userIDsToAdd, userID)
	}
	if len(userIDsToAdd) == 0 {
		return 0, nil
	}

	if err := s.db.Transaction(func(tx *gorm.DB) error {
		// The binding must land in the caller's tenant namespace: the login
		// role loader reads `system_user_role.tenant_id = <login tenant>`, so a
		// binding written into tenant 0 would be invisible to the tenant session
		// and the member would log in with no roles. `getRole` and
		// `ensureUsersExist` already confine both the role and every user to
		// this tenant, so the namespace is unambiguous.
		return rbacbind.InsertUserRoles(tx, s.TenantOwnerID(), userIDsToAdd, roleID)
	}); err != nil {
		return 0, err
	}

	return len(userIDsToAdd), nil
}

func (s *RoleService) RemoveRoleMembers(roleID uint64, userIDs []uint64) (int, error) {
	if s.db == nil {
		return 0, common.NewBadRequest(errDatabaseNotInitialized)
	}
	role, err := s.getRole(roleID)
	if err != nil {
		return 0, err
	}

	normalizedUserIDs := normalizeUint64IDs(userIDs)
	if len(normalizedUserIDs) == 0 {
		return 0, common.NewBadRequest("user.batch.empty")
	}
	if err := s.ensureUsersExist(normalizedUserIDs); err != nil {
		return 0, err
	}
	if role.RoleKey == common.AdminRoleKey {
		for _, userID := range normalizedUserIDs {
			if userID == common.BuiltinAdminUserID {
				return 0, common.NewConflict("user.update.error.protected")
			}
		}
	}

	// role_id is a globally unique PK, so the pair (role_id, user_id) already
	// pins the binding to one tenant namespace. Deleting on that pair (rather
	// than on a tenant-scoped handle) also cleans up bindings written before
	// the tenant column was populated, which would otherwise be unremovable.
	result := s.db.Table("system_user_role").
		Where("role_id = ? AND user_id IN ?", roleID, normalizedUserIDs).
		Delete(nil)
	if result.Error != nil {
		return 0, result.Error
	}
	return int(result.RowsAffected), nil
}

// CreateRole 创建角色。
func (s *RoleService) CreateRole(req *RoleCreateReq) (*RoleListResp, error) {
	if s.db == nil {
		return nil, common.NewBadRequest(errDatabaseNotInitialized)
	}
	if err := s.validateRoleCreate(req); err != nil {
		return nil, err
	}

	role := SystemRole{
		TenantID: s.TenantOwnerID(),
		RoleName: strings.TrimSpace(req.RoleName),
		RoleKey:  strings.TrimSpace(req.RoleKey),
		Sort:     req.Sort,
		Status:   normalizeRoleStatus(req.Status),
	}
	menuIDs := normalizeUint64IDs(req.MenuIDs)
	permissionKeys := normalizePermissionKeys(req.PermissionKeys)
	dataScope := normalizeRoleDataScope(req.DataScope)

	if err := s.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&role).Error; err != nil {
			return err
		}
		if err := s.replaceRoleMenus(tx, role.ID, menuIDs); err != nil {
			return err
		}
		if err := s.replaceRolePermissions(tx, role.ID, permissionKeys); err != nil {
			return err
		}
		if err := s.upsertRoleDataScopePolicy(tx, role.RoleKey, dataScope); err != nil {
			return err
		}
		return syncRoleAPIPolicies(tx, rolePolicySubject(role.RoleKey, role.TenantID), permissionKeys)
	}); err != nil {
		// The key pre-check cannot be atomic: two callers carrying the same key
		// both pass it and the loser only finds out at the UNIQUE index. Answer
		// the loser with the conflict the pre-check would have produced instead
		// of a 500 carrying the driver message.
		if database.IsDuplicateKey(err) {
			return nil, common.NewConflict("role.key.exists")
		}
		return nil, err
	}

	if err := reloadRolePolicies(); err != nil {
		return nil, err
	}

	return &RoleListResp{
		ID:             role.ID,
		RoleName:       role.RoleName,
		RoleKey:        role.RoleKey,
		Sort:           role.Sort,
		Status:         role.Status,
		CreatedAt:      role.CreatedAt.Format(time.RFC3339),
		MenuIDs:        menuIDs,
		PermissionKeys: permissionKeys,
		DataScope:      dataScope,
	}, nil
}

// UpdateRole 更新角色。
func (s *RoleService) UpdateRole(roleID uint64, req *RoleUpdateReq) (*RoleListResp, error) {
	if s.db == nil {
		return nil, common.NewBadRequest(errDatabaseNotInitialized)
	}

	var role SystemRole
	if err := s.Scoped(s.db).First(&role, roleID).Error; err != nil {
		return nil, err
	}
	if err := s.validateRoleUpdate(&role, req); err != nil {
		return nil, err
	}

	oldRoleKey := role.RoleKey
	role.RoleName = strings.TrimSpace(req.RoleName)
	role.RoleKey = strings.TrimSpace(req.RoleKey)
	role.Sort = req.Sort
	role.Status = normalizeRoleStatus(req.Status)
	menuIDs := normalizeUint64IDs(req.MenuIDs)
	permissionKeys := normalizePermissionKeys(req.PermissionKeys)
	dataScope := normalizeRoleDataScope(req.DataScope)

	if err := s.db.Transaction(func(tx *gorm.DB) error {
		return s.updateRoleInTransaction(tx, &role, oldRoleKey, menuIDs, permissionKeys, dataScope)
	}); err != nil {
		// A rename that loses the per-tenant key race is the same conflict the
		// pre-check reports; do not surface the driver's duplicate-entry error.
		if database.IsDuplicateKey(err) {
			return nil, common.NewConflict("role.key.exists")
		}
		return nil, err
	}

	if err := reloadRolePolicies(); err != nil {
		return nil, err
	}

	return buildRoleListResp(role, menuIDs, permissionKeys, dataScope), nil
}

func (s *RoleService) updateRoleInTransaction(tx *gorm.DB, role *SystemRole, oldRoleKey string, menuIDs []uint64, permissionKeys []string, dataScope string) error {
	if err := tx.Save(role).Error; err != nil {
		return err
	}
	if err := s.replaceRoleMenus(tx, role.ID, menuIDs); err != nil {
		return err
	}
	if err := s.replaceRolePermissions(tx, role.ID, permissionKeys); err != nil {
		return err
	}
	if oldRoleKey != role.RoleKey {
		if err := migrateRolePolicySubject(tx, oldRoleKey, role.RoleKey, role.TenantID); err != nil {
			return err
		}
	}
	if err := syncRoleAPIPolicies(tx, rolePolicySubject(role.RoleKey, role.TenantID), permissionKeys); err != nil {
		return err
	}
	return s.upsertRoleDataScopePolicyPreservingCustomDepts(tx, oldRoleKey, role.RoleKey, dataScope)
}

// rolePolicySubject returns the Casbin subject a role's API policies live under.
// Tenant roles use the domain form `role:<key>@tenant:<id>` (contract §4);
// platform roles keep the bare key.
func rolePolicySubject(roleKey string, tenantID uint64) string {
	if tenantID == tenant.PlatformGlobalTenantID {
		return tenant.GlobalRoleSubject(roleKey)
	}
	return tenant.RoleSubject(roleKey, tenantID)
}

// migrateRolePolicySubject moves a role's API policies when its key changes.
// Without this, a renamed role lost its Casbin surface (the policies still
// pointed at the old subject) and left a stale grant behind for the old key.
func migrateRolePolicySubject(tx *gorm.DB, oldRoleKey, newRoleKey string, tenantID uint64) error {
	oldSubject := rolePolicySubject(oldRoleKey, tenantID)
	newSubject := rolePolicySubject(newRoleKey, tenantID)
	return tx.Model(&database.CasbinRule{}).
		Where("ptype = ? AND v0 = ?", "p", oldSubject).
		Update("v0", newSubject).Error
}

// upsertRoleDataScopePolicyPreservingCustomDepts 在角色常规编辑时保留已配置的自定义部门集合。
// 角色表单只提交 dataScope 模式，不携带 deptIds；若此处清空 dept_ids，
// 会破坏 permission 模块配置的自定义数据范围（F06）。
func (s *RoleService) upsertRoleDataScopePolicyPreservingCustomDepts(tx *gorm.DB, oldRoleKey, newRoleKey, dataScope string) error {
	mode := normalizeRoleDataScope(dataScope)
	if !isValidRoleDataScopeMode(mode) {
		return common.NewBadRequest("permission.data_scope.mode_invalid")
	}

	var existing permission.PermissionRoleDataScopePolicy
	err := s.Scoped(tx).Where("role_key = ?", oldRoleKey).Limit(1).Find(&existing).Error
	if err != nil {
		return err
	}

	deptIDs := ""
	if mode == common.DataScopeModeCustom {
		// 保留既有部门集合；若原策略不存在或模式不同（如从 all 切到 custom），
		// 复用 permission 模块的写入语义：要求通过数据范围配置入口显式提交部门。
		if existing.ID != 0 && strings.TrimSpace(existing.Mode) == common.DataScopeModeCustom {
			deptIDs = existing.DeptIDs
		}
	}

	if existing.ID != 0 {
		return tx.Model(&existing).Updates(map[string]any{
			"role_key": newRoleKey,
			"mode":     mode,
			"dept_ids": deptIDs,
		}).Error
	}

	policy := permission.PermissionRoleDataScopePolicy{
		TenantID: s.TenantOwnerID(),
		RoleKey:  newRoleKey,
		Mode:     mode,
		DeptIDs:  deptIDs,
	}
	return tx.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "tenant_id"}, {Name: "role_key"}},
		DoUpdates: clause.AssignmentColumns([]string{"mode", "dept_ids"}),
	}).Create(&policy).Error
}

func buildRoleListResp(role SystemRole, menuIDs []uint64, permissionKeys []string, dataScope string) *RoleListResp {
	return &RoleListResp{
		ID:             role.ID,
		RoleName:       role.RoleName,
		RoleKey:        role.RoleKey,
		Sort:           role.Sort,
		Status:         role.Status,
		CreatedAt:      role.CreatedAt.Format(time.RFC3339),
		MenuIDs:        menuIDs,
		PermissionKeys: permissionKeys,
		DataScope:      dataScope,
	}
}

// DeleteRole 删除角色。
func (s *RoleService) DeleteRole(roleID uint64) error {
	if s.db == nil {
		return common.NewBadRequest(errDatabaseNotInitialized)
	}

	if err := s.db.Transaction(func(tx *gorm.DB) error {
		return s.deleteRoleInTransaction(tx, roleID)
	}); err != nil {
		return err
	}

	return reloadRolePolicies()
}

func (s *RoleService) deleteRoleInTransaction(tx *gorm.DB, roleID uint64) error {
	role, err := s.loadDeletableRole(tx, roleID)
	if err != nil {
		return err
	}
	if err := deleteRoleBindings(tx, role.ID, role.RoleKey, role.TenantID); err != nil {
		return err
	}
	if err := deleteRoleDataScopes(tx, role.TenantID, role.RoleKey); err != nil {
		return err
	}
	deletedRoleKey, err := s.allocateDeletedRoleKey(tx, role.ID)
	if err != nil {
		return err
	}
	if err := tx.Model(&role).Update("role_key", deletedRoleKey).Error; err != nil {
		return err
	}
	return tx.Delete(&role).Error
}

// loadDeletableRole locks and validates the role row inside the caller's
// transaction. Each query derives its own tenant-scoped handle from the
// pristine `tx`: reusing one scoped handle would let GORM's statement reuse
// leak the lock clause (and conditions) from the first query into the next.
func (s *RoleService) loadDeletableRole(tx *gorm.DB, roleID uint64) (SystemRole, error) {
	// 前置检查放在事务内并对角色行加锁，避免成员绑定检查与删除之间的并发窗口。
	var role SystemRole
	if err := s.Scoped(tx).Clauses(clause.Locking{Strength: "UPDATE"}).First(&role, roleID).Error; err != nil {
		return role, err
	}
	if role.ID == common.BuiltinAdminRoleID || role.RoleKey == common.AdminRoleKey {
		return role, common.NewConflict("role.delete.error.protected")
	}
	var userCount int64
	if err := s.Scoped(tx).Table("system_user_role").Where("role_id = ?", roleID).Count(&userCount).Error; err != nil {
		return role, err
	}
	if userCount > 0 {
		return role, common.NewInternal("role.delete.error.has_users")
	}
	return role, nil
}

func deleteRoleBindings(tx *gorm.DB, roleID uint64, roleKey string, tenantID uint64) error {
	if err := tx.Exec("DELETE FROM system_role_menu WHERE role_id = ?", roleID).Error; err != nil {
		return err
	}
	if err := tx.Exec("DELETE FROM system_role_permission WHERE role_id = ?", roleID).Error; err != nil {
		return err
	}
	// Delete exactly the subject this role owns. A tenant role's policies live
	// under role:<key>@tenant:<id>; deleting only the bare key left them behind,
	// so recreating the same role key silently inherited the old grants.
	return tx.Model(&database.CasbinRule{}).
		Where("ptype = ? AND v0 = ?", "p", rolePolicySubject(roleKey, tenantID)).
		Delete(&database.CasbinRule{}).Error
}

func deleteRoleDataScopes(tx *gorm.DB, tenantID uint64, roleKey string) error {
	// Data-scope tables use role_key; retaining rows would let a recreated role inherit stale policy.
	// The tenant predicate is mandatory: two tenants may own a role with the same
	// key, and an unscoped delete removed the other tenant's policy as a side
	// effect of deleting this one.
	if err := tx.Where("tenant_id = ? AND role_key = ?", tenantID, roleKey).
		Delete(&permission.PermissionRoleDataScopePolicy{}).Error; err != nil {
		return err
	}
	// The legacy table permission_role_data_scope_policy had no functional reads
	// or writes and is dropped by migration 000031, so role deletion keeps no
	// defensive cleanup for it (review 2026-11-01, W6).
	return nil
}

func (s *RoleService) BatchUpdateRoleStatus(roleIDs []uint64, status int) (int, error) {
	if s.db == nil {
		return 0, common.NewBadRequest(errDatabaseNotInitialized)
	}
	normalizedIDs := normalizeUint64IDs(roleIDs)
	if len(normalizedIDs) == 0 {
		return 0, common.NewBadRequest("role.batch.empty")
	}
	if !common.IsEnabledStatus(status) {
		return 0, common.NewBadRequest(common.MessageParamInvalid)
	}

	var roles []SystemRole
	if err := s.Scoped(s.db).Where(condIDIn, normalizedIDs).Find(&roles).Error; err != nil {
		return 0, err
	}
	if len(roles) != len(normalizedIDs) {
		return 0, common.NewNotFound("role.batch.not_found")
	}
	if status == common.StatusDisabled {
		for _, role := range roles {
			if role.ID == common.BuiltinAdminRoleID || role.RoleKey == common.AdminRoleKey {
				return 0, common.NewConflict("role.update.error.protected")
			}
		}
	}

	if err := s.Scoped(s.db.Model(&SystemRole{})).
		Where(condIDIn, normalizedIDs).
		Updates(map[string]any{
			"status":     normalizeRoleStatus(status),
			"updated_at": time.Now(),
		}).Error; err != nil {
		return 0, err
	}

	return len(normalizedIDs), nil
}

func (s *RoleService) getRole(roleID uint64) (*SystemRole, error) {
	var role SystemRole
	if err := s.Scoped(s.db).First(&role, roleID).Error; err != nil {
		return nil, err
	}
	return &role, nil
}

func (s *RoleService) loadRolePermissions(roleIDs []uint64) (map[uint64][]string, error) {
	result := make(map[uint64][]string, len(roleIDs))
	if len(roleIDs) == 0 {
		return result, nil
	}

	type rolePermissionPair struct {
		RoleID        uint64 `gorm:"column:role_id"`
		PermissionKey string `gorm:"column:permission_key"`
	}

	var pairs []rolePermissionPair
	if err := s.Scoped(s.db.Table("system_role_permission")).
		Select("role_id, permission_key").
		Where("role_id IN ?", roleIDs).
		Order("permission_key asc").
		Scan(&pairs).Error; err != nil {
		return nil, err
	}

	for _, pair := range pairs {
		result[pair.RoleID] = append(result[pair.RoleID], pair.PermissionKey)
	}
	return result, nil
}

func (s *RoleService) listUsersByRoleMembership(roleID uint64, query *RoleMemberQuery, assigned bool) (*RoleMemberPageResp, error) {
	type roleMemberRow struct {
		ID        uint64    `gorm:"column:id"`
		Username  string    `gorm:"column:username"`
		Nickname  string    `gorm:"column:nickname"`
		DeptID    uint64    `gorm:"column:dept_id"`
		DeptName  string    `gorm:"column:dept_name"`
		PostID    uint64    `gorm:"column:post_id"`
		PostName  string    `gorm:"column:post_name"`
		Status    int       `gorm:"column:status"`
		CreatedAt time.Time `gorm:"column:created_at"`
	}

	page, pageSize, offset := normalizeRoleMemberPageQuery(query)
	db := s.Scoped(s.db.Table("system_user")).
		Select(strings.Join([]string{
			"system_user.id",
			"system_user.username",
			"system_user.nickname",
			"system_user.dept_id",
			"COALESCE(system_dept.dept_name, '') AS dept_name",
			"system_user.post_id",
			"COALESCE(system_post.post_name, '') AS post_name",
			"system_user.status",
			"system_user.created_at",
		}, ", ")).
		Joins("LEFT JOIN system_dept ON system_dept.id = system_user.dept_id").
		Joins("LEFT JOIN system_post ON system_post.id = system_user.post_id")

	if assigned {
		db = db.Joins(roleMemberUserJoin).Where("system_user_role.role_id = ?", roleID)
	} else {
		db = db.Where(
			"NOT EXISTS (SELECT 1 FROM system_user_role WHERE "+roleMembershipMatchesUser+" AND system_user_role.role_id = ?)",
			roleID,
		)
	}

	if query != nil {
		keyword := strings.TrimSpace(query.Keyword)
		if keyword != "" {
			db = db.Where(
				"(system_user.username LIKE ? OR system_user.nickname LIKE ?)",
				fmt.Sprintf("%%%s%%", common.EscapeLikePattern(keyword)),
				fmt.Sprintf("%%%s%%", common.EscapeLikePattern(keyword)),
			)
		}
		if query.Status != nil && common.IsEnabledStatus(*query.Status) {
			db = db.Where("system_user.status = ?", *query.Status)
		}
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}

	var rows []roleMemberRow
	if err := db.
		Order("system_user.created_at desc, system_user.id desc").
		Offset(offset).
		Limit(pageSize).
		Scan(&rows).Error; err != nil {
		return nil, err
	}

	items := make([]RoleMemberResp, 0, len(rows))
	for _, row := range rows {
		items = append(items, RoleMemberResp{
			ID:        row.ID,
			Username:  row.Username,
			Nickname:  row.Nickname,
			DeptID:    row.DeptID,
			DeptName:  row.DeptName,
			PostID:    row.PostID,
			PostName:  row.PostName,
			Status:    row.Status,
			CreatedAt: row.CreatedAt.Format(time.RFC3339),
		})
	}

	return &RoleMemberPageResp{
		Items:    items,
		Total:    total,
		Page:     page,
		PageSize: pageSize,
	}, nil
}

// upsertRoleDataScopePolicy creates or updates a data scope policy for a role.
func (s *RoleService) upsertRoleDataScopePolicy(tx *gorm.DB, roleKey, mode string) error {
	mode = normalizeRoleDataScope(mode)
	if !isValidRoleDataScopeMode(mode) {
		return common.NewBadRequest("permission.data_scope.mode_invalid")
	}

	policy := permission.PermissionRoleDataScopePolicy{
		TenantID: s.TenantOwnerID(),
		RoleKey:  roleKey,
		Mode:     mode,
		DeptIDs:  "",
	}
	return tx.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "tenant_id"}, {Name: "role_key"}},
		DoUpdates: clause.AssignmentColumns([]string{"mode", "dept_ids"}),
	}).Create(&policy).Error
}

// loadRoleDataScopes loads data scope policies for a list of role IDs.
func (s *RoleService) loadRoleDataScopes(roleIDs []uint64) map[uint64]string {
	result := make(map[uint64]string, len(roleIDs))
	for _, id := range roleIDs {
		result[id] = common.DataScopeModeAll
	}
	if len(roleIDs) == 0 {
		return result
	}
	if !s.db.Migrator().HasTable(&permission.PermissionRoleDataScopePolicy{}) {
		return result
	}

	var roleRows []struct {
		ID      uint64 `gorm:"column:id"`
		RoleKey string `gorm:"column:role_key"`
	}
	if err := s.Scoped(s.db.Table("system_role")).
		Select("id, role_key").
		Where(condIDIn, roleIDs).
		Scan(&roleRows).Error; err != nil {
		return result
	}

	roleKeys := make([]string, 0, len(roleRows))
	roleKeyToID := make(map[string]uint64, len(roleRows))
	for _, row := range roleRows {
		roleKeys = append(roleKeys, row.RoleKey)
		roleKeyToID[row.RoleKey] = row.ID
	}

	if len(roleKeys) == 0 {
		return result
	}

	var policies []permission.PermissionRoleDataScopePolicy
	// Tenant-pinned: role_key is unique per tenant, so an unfiltered read merges
	// every tenant's row and the last one scanned wins — which made a tenant's
	// role list echo another tenant's dataScope (acceptance F13).
	if err := s.Scoped(s.db).Where("role_key IN ?", roleKeys).Find(&policies).Error; err != nil {
		return result
	}
	for _, policy := range policies {
		if roleID, ok := roleKeyToID[policy.RoleKey]; ok {
			result[roleID] = policy.Mode
		}
	}
	return result
}

// normalizeRoleDataScope normalizes and validates a data scope mode string.
func normalizeRoleDataScope(dataScope string) string {
	mode := strings.TrimSpace(strings.ToLower(dataScope))
	switch mode {
	case common.DataScopeModeSelf, common.DataScopeModeDept, common.DataScopeModeDeptAndChildren, common.DataScopeModeCustom:
		return mode
	default:
		return common.DataScopeModeAll
	}
}

func isValidRoleDataScopeMode(mode string) bool {
	switch mode {
	case common.DataScopeModeAll, common.DataScopeModeSelf, common.DataScopeModeDept, common.DataScopeModeDeptAndChildren, common.DataScopeModeCustom:
		return true
	default:
		return false
	}
}
