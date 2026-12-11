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
)

func TestRoleListMemberCountMatchesMembersPermissionAndTenant(t *testing.T) {
	db := setupRoleTestDB(t)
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

	const listPath = "/api/v1/system/role/list"
	const assignedPath = "/api/v1/system/role/11/users"
	const emptyPath = "/api/v1/system/role/12/users"
	previousEnforcer := database.Enforcer
	t.Cleanup(func() { database.Enforcer = previousEnforcer })
	database.InitCasbin(db)
	for _, policy := range [][]any{
		{"role:list_only@tenant:101", listPath, http.MethodGet},
		{"role:assigned_only@tenant:101", listPath, http.MethodGet},
		{"role:assigned_only@tenant:101", assignedPath, http.MethodGet},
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
	engine.GET(listPath, handler.GetRoleList)
	engine.GET("/api/v1/system/role/:id/users", handler.GetRoleMembers)

	for _, tc := range []struct {
		roleKey string
		counts  [2]string
	}{
		{roleKey: "list_only"},
		{roleKey: "assigned_only", counts: [2]string{"1", ""}},
		{roleKey: "admin", counts: [2]string{"1", "0"}},
	} {
		t.Run(tc.roleKey, func(t *testing.T) {
			var list struct {
				Items []struct {
					ID          uint64          `json:"id"`
					MemberCount json.RawMessage `json:"memberCount"`
				} `json:"items"`
				Total int64 `json:"total"`
			}
			if code := readRoleCountResponse(t, engine, listPath, tc.roleKey, &list); code != common.CodeSuccess {
				t.Fatalf("list returned app code %d", code)
			}
			if list.Total != 2 || len(list.Items) != 2 {
				t.Fatalf("list must contain only roles from the current tenant: %+v", list)
			}
			for index, path := range []string{assignedPath, emptyPath} {
				item := list.Items[index]
				want := tc.counts[index]
				if item.ID != roles[index].ID || string(item.MemberCount) != want {
					t.Fatalf("list row %d: want role %d and memberCount %q, got role %d and %q", index, roles[index].ID, want, item.ID, item.MemberCount)
				}
				var members RoleMemberPageResp
				code := readRoleCountResponse(t, engine, path, tc.roleKey, &members)
				if want == "" {
					if code != common.CodeForbidden {
						t.Fatalf("%s: want forbidden, got app code %d", path, code)
					}
					continue
				}
				if code != common.CodeSuccess || strconv.FormatInt(members.Total, 10) != want {
					t.Fatalf("%s: want success with total %s, got app code %d and total %d", path, want, code, members.Total)
				}
			}
		})
	}
	assertRoleCandidatePage(t, tenantScopedRoleService(db, 101), 11, "", 1, "candidate")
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
