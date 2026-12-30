package applications

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/mysql"
	"gorm.io/gorm"
)

type dryRunConnPool struct{}

func (dryRunConnPool) PrepareContext(context.Context, string) (*sql.Stmt, error) {
	return nil, errors.New("not implemented")
}
func (dryRunConnPool) ExecContext(context.Context, string, ...interface{}) (sql.Result, error) {
	return nil, errors.New("not implemented")
}
func (dryRunConnPool) QueryContext(context.Context, string, ...interface{}) (*sql.Rows, error) {
	return nil, errors.New("not implemented")
}
func (dryRunConnPool) QueryRowContext(context.Context, string, ...interface{}) *sql.Row {
	return nil
}

type recordingCMDBHostReader struct {
	calls     int
	gotTenant *tenant.Context
	gotQuery  bizcap.HostIDsQuery
	items     []bizcap.HostRef
	err       error
}

func (r *recordingCMDBHostReader) GetByIDs(ctx context.Context, req bizcap.HostIDsQuery) (bizcap.HostPage, error) {
	r.calls++
	r.gotTenant = tenantcontext.From(ctx)
	r.gotQuery = req
	if r.err != nil {
		return bizcap.HostPage{}, r.err
	}
	return bizcap.HostPage{Items: r.items, Total: int64(len(r.items))}, nil
}

func (r *recordingCMDBHostReader) ListByBusinessScope(context.Context, bizcap.HostScopeQuery) (bizcap.HostPage, error) {
	return bizcap.HostPage{}, nil
}

func (r *recordingCMDBHostReader) ListAvailable(context.Context, bizcap.AvailableHostQuery) (bizcap.HostPage, error) {
	return bizcap.HostPage{}, nil
}

func (r *recordingCMDBHostReader) HasBusinessScopeReferences(context.Context, uint64) (bool, error) {
	return false, nil
}

func TestServiceErrorCodeMapping(t *testing.T) {
	cases := []struct {
		err  error
		want int
	}{
		{errors.New(errTargetInvalid), common.CodeParamInvalid},
		{errors.New(errScopeInvalid), common.CodeParamInvalid},
		{errors.New(errEnvironmentInvalid), common.CodeParamInvalid},
		{errors.New(errStateInvalid), common.CodeParamInvalid},
		{errors.New("permission.denied"), common.CodeForbidden},
		{errors.New(errApplicationNotFound), common.CodeNotFound},
		{errors.New(errServiceNotFound), common.CodeNotFound},
		{errors.New(errInstanceNotFound), common.CodeNotFound},
		{errors.New(errTargetNotFound), common.CodeNotFound},
		{errors.New(errApplicationCodeExist), http.StatusConflict},
		{errors.New(errApplicationInUse), http.StatusConflict},
		{errors.New(errServiceCodeExist), http.StatusConflict},
		{errors.New(errServiceInUse), http.StatusConflict},
		{errors.New("business.service.instance_in_use"), http.StatusConflict},
		{errors.New("business.service.service_inactive"), http.StatusConflict},
		{errors.New(errTargetConflict), http.StatusConflict},
		{errors.New(errStateStale), http.StatusConflict},
		{errors.New("unexpected backend fault"), common.CodeError},
	}

	gin.SetMode(gin.TestMode)
	for _, tc := range cases {
		if got := serviceErrorCode(tc.err); got != tc.want {
			t.Fatalf("serviceErrorCode(%q) = %d, want %d", tc.err, got, tc.want)
		}
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		fail(c, tc.err, "fallback.error")
		var body struct {
			Code int `json:"code"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("unmarshal response for %q: %v", tc.err, err)
		}
		if body.Code != tc.want {
			t.Fatalf("fail(%q) emitted code=%d, want %d", tc.err, body.Code, tc.want)
		}
	}
}

func TestLoadInstanceHostRefsBatchesAndForwardsTenantAndScope(t *testing.T) {
	reader := &recordingCMDBHostReader{
		items: []bizcap.HostRef{
			{ID: 101, Hostname: "web-01", IP: "10.1.0.11"},
			{ID: 102, Hostname: "web-02", IP: "10.1.0.12"},
		},
	}
	tc := &tenant.Context{Mode: tenant.ModeMulti, TenantID: 55}
	scope := &common.DataScopeReq{Mode: common.DataScopeModeDept, DeptID: 9}
	manager := NewManager(nil, Dependencies{CMDBReader: reader}).WithTenantContext(tc)

	rows := []ServiceInstance{
		{ID: 1, TargetType: TargetTypeVM, HostID: 101},
		{ID: 2, TargetType: TargetTypeVM, HostID: 101},
		{ID: 3, TargetType: TargetTypeK8s, K8sClusterID: 4},
		{ID: 4, TargetType: TargetTypeVM, HostID: 102},
	}

	got := manager.loadInstanceHostRefs(context.Background(), rows, scope)
	if reader.calls != 1 {
		t.Fatalf("expected 1 batched GetByIDs call, got %d", reader.calls)
	}
	if reader.gotTenant == nil || reader.gotTenant.TenantID != 55 {
		t.Fatalf("expected tenant 55 forwarded, got %+v", reader.gotTenant)
	}
	if reader.gotQuery.DataScope != scope || len(reader.gotQuery.HostIDs) != 2 {
		t.Fatalf("unexpected query: %+v", reader.gotQuery)
	}
	if got[101].Hostname != "web-01" || got[101].IP != "10.1.0.11" {
		t.Fatalf("unexpected host 101 mapping: %+v", got[101])
	}
	if got[102].Hostname != "web-02" || got[102].IP != "10.1.0.12" {
		t.Fatalf("unexpected host 102 mapping: %+v", got[102])
	}
}

func TestHasActiveHostReferencesExtractsTenantFromContext(t *testing.T) {
	db, err := gorm.Open(mysql.New(mysql.Config{
		Conn:                      dryRunConnPool{},
		SkipInitializeWithVersion: true,
	}), &gorm.Config{DryRun: true})
	if err != nil {
		t.Fatalf("open dryrun gorm db: %v", err)
	}

	var capturedSQL string
	var capturedVars []interface{}
	if err := db.Callback().Query().After("gorm:query").Register("test:capture_sql", func(tx *gorm.DB) {
		capturedSQL = tx.Statement.SQL.String()
		capturedVars = append([]interface{}(nil), tx.Statement.Vars...)
	}); err != nil {
		t.Fatalf("register callback: %v", err)
	}

	root := NewManager(db, Dependencies{})
	tc := &tenant.Context{Mode: tenant.ModeMulti, TenantID: 73}
	ctx := tenantcontext.With(context.Background(), tc)

	if _, err := root.HasActiveHostReferences(ctx, 99, nil); err != nil {
		t.Fatalf("HasActiveHostReferences returned unexpected error: %v", err)
	}
	if !strings.Contains(capturedSQL, "tenant_id = ?") {
		t.Fatalf("expected tenant_id filter in HasActiveHostReferences SQL, got: %s", capturedSQL)
	}
	foundTenantVar := false
	for _, v := range capturedVars {
		if id, ok := v.(uint64); ok && id == 73 {
			foundTenantVar = true
			break
		}
	}
	if !foundTenantVar {
		t.Fatalf("expected tenant ID 73 bound in query vars, got %#v (sql=%s)", capturedVars, capturedSQL)
	}
	if root.TenantCtx != nil {
		t.Fatalf("shared root Manager.TenantCtx must remain nil, got %+v", root.TenantCtx)
	}
}
