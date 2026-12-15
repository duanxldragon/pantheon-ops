package role

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/internal/middleware"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	memberCountListPath     = "/api/v1/system/role/list"
	memberCountAssignedPath = "/api/v1/system/role/11/users"
	memberCountEmptyPath    = "/api/v1/system/role/12/users"
)

func TestRoleListMemberCountMatchesMembersPermissionAndTenant(t *testing.T) {
	db := setupRoleTestDB(t)
	roles := seedRoleMemberCountFixture(t, db)
	engine := newRoleMemberCountEngine(t, db)
	assertRoleMemberCountRows(t, engine, roles)
	assertRoleCandidatePage(t, tenantScopedRoleService(db, 101), 11, "", 1, "candidate")
}

func seedRoleMemberCountFixture(t *testing.T, db *gorm.DB) []SystemRole {
	t.Helper()
	roles := []SystemRole{
		{ID: 11, TenantID: 101, RoleName: "Assigned", RoleKey: "assigned", Sort: 1, Status: 1},
		{ID: 12, TenantID: 101, RoleName: "Empty", RoleKey: "empty", Sort: 2, Status: 1},
		{ID: 13, TenantID: 202, RoleName: "Other tenant", RoleKey: "other_tenant", Sort: 3, Status: 1},
	}
	if err := db.Create(&roles).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`INSERT INTO system_user (id, tenant_id, username, nickname, dept_id, post_id, status, created_at)
		VALUES (1, 101, 'local', '', 0, 0, 1, CURRENT_TIMESTAMP),
		       (2, 202, 'foreign', '', 0, 0, 1, CURRENT_TIMESTAMP),
		       (3, 101, 'candidate', '', 0, 0, 1, CURRENT_TIMESTAMP)`).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`INSERT INTO system_user_role (tenant_id, user_id, role_id)
		VALUES (101, 1, 11), (202, 1, 11), (202, 2, 11), (202, 2, 13), (202, 3, 11)`).Error; err != nil {
		t.Fatal(err)
	}
	return roles
}

func newRoleMemberCountEngine(t *testing.T, db *gorm.DB) *gin.Engine {
	t.Helper()
	previousEnforcer := database.Enforcer
	t.Cleanup(func() { database.Enforcer = previousEnforcer })
	database.InitCasbin(db)
	for _, policy := range [][]any{
		{"role:list_only@tenant:101", memberCountListPath, http.MethodGet},
		{"role:assigned_only@tenant:101", memberCountListPath, http.MethodGet},
		{"role:assigned_only@tenant:101", memberCountAssignedPath, http.MethodGet},
	} {
		if _, err := database.Enforcer.AddPolicy(policy...); err != nil {
			t.Fatalf("seed role policy: %v", err)
		}
	}

	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.Use(func(c *gin.Context) {
		c.Set("roleKey", c.GetHeader("X-Test-Role"))
		tenant.SetGin(c, &tenant.Context{TenantID: 101, Mode: tenant.ModeMulti})
		c.Next()
	}, middleware.CasbinMiddleware())
	handler := NewRoleHandler(NewRoleService(db))
	engine.GET(memberCountListPath, handler.GetRoleList)
	engine.GET("/api/v1/system/role/:id/users", handler.GetRoleMembers)
	return engine
}

func assertRoleMemberCountRows(t *testing.T, engine *gin.Engine, roles []SystemRole) {
	t.Helper()
	for _, tc := range []struct {
		roleKey string
		counts  [2]string
	}{
		{roleKey: "list_only"},
		{roleKey: "assigned_only", counts: [2]string{"1", ""}},
		{roleKey: "admin", counts: [2]string{"1", "0"}},
	} {
		t.Run(tc.roleKey, func(t *testing.T) {
			assertRoleMemberCountRow(t, engine, roles, tc.roleKey, tc.counts)
		})
	}
}

func assertRoleMemberCountRow(
	t *testing.T,
	engine *gin.Engine,
	roles []SystemRole,
	roleKey string,
	counts [2]string,
) {
	t.Helper()
	var list struct {
		Items []struct {
			ID          uint64          `json:"id"`
			MemberCount json.RawMessage `json:"memberCount"`
		} `json:"items"`
		Total int64 `json:"total"`
	}
	if code := readRoleCountResponse(t, engine, memberCountListPath, roleKey, &list); code != common.CodeSuccess {
		t.Fatalf("list returned app code %d", code)
	}
	if list.Total != 2 || len(list.Items) != 2 {
		t.Fatalf("list must contain only roles from the current tenant: %+v", list)
	}
	for index, path := range []string{memberCountAssignedPath, memberCountEmptyPath} {
		item := list.Items[index]
		want := counts[index]
		if item.ID != roles[index].ID || string(item.MemberCount) != want {
			t.Fatalf("list row %d: want role %d and memberCount %q, got role %d and %q", index, roles[index].ID, want, item.ID, item.MemberCount)
		}
		assertRoleMemberAccess(t, engine, roleKey, path, want)
	}
}

func assertRoleMemberAccess(t *testing.T, engine *gin.Engine, roleKey, path, want string) {
	t.Helper()
	var members RoleMemberPageResp
	code := readRoleCountResponse(t, engine, path, roleKey, &members)
	if want == "" {
		if code != common.CodeForbidden {
			t.Fatalf("%s: want forbidden, got app code %d", path, code)
		}
		return
	}
	if code != common.CodeSuccess || strconv.FormatInt(members.Total, 10) != want {
		t.Fatalf("%s: want success with total %s, got app code %d and total %d", path, want, code, members.Total)
	}
}

func readRoleCountResponse(t *testing.T, engine *gin.Engine, path, roleKey string, data any) int {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, path, nil)
	request.Header.Set("X-Test-Role", roleKey)
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, request)
	var response struct {
		Code int             `json:"code"`
		Data json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &response); err != nil {
		t.Fatalf("decode %s response: %v", path, err)
	}
	if recorder.Code != http.StatusOK {
		t.Fatalf("%s: unexpected HTTP status %d", path, recorder.Code)
	}
	if response.Code == common.CodeSuccess {
		if err := json.Unmarshal(response.Data, data); err != nil {
			t.Fatalf("decode %s data: %v", path, err)
		}
	}
	return response.Code
}
