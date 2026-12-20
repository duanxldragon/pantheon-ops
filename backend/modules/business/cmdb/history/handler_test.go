package history

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"github.com/gin-gonic/gin"
)

type historyEnvelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

func TestHistoryHandlerValidatesIdentityQueryAndResponds(t *testing.T) {
	db := testmysql.Open(t)
	for _, model := range []interface{}{&command.Execution{}, &inspection.Run{}, &host.CollectionRun{}, &remote.Event{}} {
		if err := db.AutoMigrate(model); err != nil {
			t.Fatalf("migrate history tables: %v", err)
		}
	}
	service := NewService(db, &fakeHistoryHostResolver{target: &host.RemoteTarget{HostID: 5, TenantID: 3}})
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	api := engine.Group("/api/v1")
	api.Use(func(c *gin.Context) {
		if raw := c.GetHeader("X-Test-User"); raw != "" {
			if id, err := strconv.ParseUint(raw, 10, 64); err == nil {
				c.Set("userID", id)
			}
		}
		if raw := c.GetHeader("X-Test-Tenant"); raw != "" {
			if id, err := strconv.ParseUint(raw, 10, 64); err == nil {
				tenant.SetGin(c, &tenant.Context{TenantID: id, Mode: tenant.ModeMulti})
			}
		}
		c.Next()
	})
	NewHandler(service).RegisterRoutes(api.Group("/business/cmdb"))

	do := func(path, userID, tenantID string) (*httptest.ResponseRecorder, historyEnvelope) {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.Header.Set("X-Test-User", userID)
		req.Header.Set("X-Test-Tenant", tenantID)
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, req)
		var env historyEnvelope
		_ = json.Unmarshal(rec.Body.Bytes(), &env)
		return rec, env
	}

	_, env := do("/api/v1/business/cmdb/hosts/5/operations/history", "", "3")
	if env.Code != http.StatusForbidden || env.Message != "permission.denied" {
		t.Fatalf("missing identity env = %+v", env)
	}
	_, env = do("/api/v1/business/cmdb/hosts/5/operations/history?limit=0", "7", "3")
	if env.Code != http.StatusBadRequest {
		t.Fatalf("invalid limit env = %+v", env)
	}
	_, env = do("/api/v1/business/cmdb/hosts/5/operations/history?category=unknown", "7", "3")
	if env.Code != http.StatusBadRequest || env.Message != KeyInvalidCategory {
		t.Fatalf("invalid category env = %+v", env)
	}
	_, env = do("/api/v1/business/cmdb/hosts/5/operations/history?limit=10", "7", "3")
	if env.Code != http.StatusOK {
		t.Fatalf("success env = %+v", env)
	}
	var data ListResponse
	if err := json.Unmarshal(env.Data, &data); err != nil || data.Items == nil {
		t.Fatalf("decode history response: %v data=%+v", err, data)
	}
}
