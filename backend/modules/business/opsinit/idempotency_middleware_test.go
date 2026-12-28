package opsinit

import (
	"context"
	"testing"
	"time"

	filedist "github.com/duanxldragon/pantheon-base/backend/modules/business/filedist"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts/businessauth"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

type stubJobAuthReader struct {
	calls []businessauth.JobInput
	grant map[string]*common.DataScopeReq
}

func (s *stubJobAuthReader) AuthorizeJob(_ context.Context, input businessauth.JobInput) (businessauth.Authorization, error) {
	s.calls = append(s.calls, input)
	scope, ok := s.grant[input.Action.Permission]
	if !ok {
		return businessauth.Authorization{}, businessauth.ErrDenied
	}
	return businessauth.Authorization{DataScope: scope}, nil
}

func TestFileDistJobAuthorizerAndUploadDirEnv(t *testing.T) {
	t.Setenv(fileDistUploadDirEnv, "/var/lib/pantheon/uploads")
	if got := resolveFileDistUploadDir(); got != "/var/lib/pantheon/uploads" {
		t.Fatalf("resolveFileDistUploadDir = %q, want /var/lib/pantheon/uploads", got)
	}

	db := testmysql.Open(t)
	if err := db.AutoMigrate(&filedist.FileRecord{}); err != nil {
		t.Fatal(err)
	}
	rec := filedist.FileRecord{TenantID: 77, StorageID: 1, Name: "app.tar", Path: "app.tar", Size: 10, UploadedAt: time.Now()}
	if err := db.Create(&rec).Error; err != nil {
		t.Fatal(err)
	}

	reader := &stubJobAuthReader{
		grant: map[string]*common.DataScopeReq{
			"business:filedist:list":   {UserID: 5, DeptID: 10, Mode: common.DataScopeModeSelf},
			"business:filedist:create": {UserID: 5, DeptID: 10, Mode: common.DataScopeModeAll},
		},
	}
	auth := newFileDistJobAuthorizer(db, reader)
	scope, err := auth.AuthorizeFileDistribution(context.Background(), 5, rec.ID, "create")
	if err != nil {
		t.Fatalf("AuthorizeFileDistribution failed: %v", err)
	}
	if scope.Mode != common.DataScopeModeSelf {
		t.Fatalf("expected narrower scope self, got %+v", scope)
	}
	if len(reader.calls) != 2 || reader.calls[0].ResourceTenantID != 77 || reader.calls[1].ResourceTenantID != 77 {
		t.Fatalf("unexpected AuthorizeJob calls: %+v", reader.calls)
	}
	if _, err := auth.AuthorizeFileDistribution(context.Background(), 5, rec.ID, "unknown"); err == nil {
		t.Fatal("expected unknown action to be denied")
	}
}
