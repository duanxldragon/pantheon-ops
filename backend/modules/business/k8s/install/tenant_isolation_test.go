package install

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/group"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
	"github.com/gin-gonic/gin"
)

// TestInstallTenantIsolation covers T14's dual-tenant contract for install
// wizard records: the create stamps the request tenant and the list only
// returns rows of the caller's tenant.
func TestInstallTenantIsolation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&Install{}, &host.Host{}, &group.Group{}); err != nil {
		t.Fatal(err)
	}
	for _, tenantID := range []uint64{11, 22} {
		if err := db.Create(&host.Host{
			TenantID:       tenantID,
			Hostname:       "node",
			IP:             "10.0.0.1",
			SSHPort:        22,
			OS:             "linux",
			Status:         host.HostLifecyclePending,
			LifecycleState: host.HostLifecyclePending,
			StateVersion:   1,
		}).Error; err != nil {
			t.Fatalf("seed host for tenant %d: %v", tenantID, err)
		}
	}

	router := gin.New()
	router.Use(func(c *gin.Context) {
		if raw := c.GetHeader("X-Test-Tenant"); raw != "" {
			id, err := strconv.ParseUint(raw, 10, 64)
			if err != nil {
				t.Fatal(err)
			}
			tenant.SetGin(c, &tenant.Context{TenantID: id, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader})
		}
		c.Next()
	})
	InitInstallModule(router.Group("/k8s"), db, host.NewHostService(db))

	call := func(method, path, tenantID string, body []byte) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Test-Tenant", tenantID)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s %s tenant %s: HTTP %d %s", method, path, tenantID, rec.Code, rec.Body.String())
		}
		return rec
	}

	for _, tenantID := range []string{"11", "22"} {
		call(http.MethodPost, "/k8s/install", tenantID, []byte(`{"clusterCode":"c1","hostIP":"10.0.0.1","installType":"k3s","version":"v1.30"}`))
	}

	var stored []Install
	if err := db.Order("id ASC").Find(&stored).Error; err != nil {
		t.Fatal(err)
	}
	if len(stored) != 2 || stored[0].TenantID != 11 || stored[1].TenantID != 22 {
		t.Fatalf("install tenant stamps = %+v", stored)
	}

	for _, tc := range []struct {
		tenantID string
		wantID   uint64
	}{{"11", stored[0].ID}, {"22", stored[1].ID}} {
		rec := call(http.MethodGet, "/k8s/install", tc.tenantID, nil)
		var envelope struct {
			Code int `json:"code"`
			Data struct {
				Items []Install `json:"items"`
				Total int64     `json:"total"`
			} `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &envelope); err != nil {
			t.Fatal(err)
		}
		if envelope.Code != http.StatusOK || envelope.Data.Total != 1 || envelope.Data.Items[0].ID != tc.wantID {
			t.Fatalf("tenant %s install list = %s", tc.tenantID, rec.Body.String())
		}
	}
}
