package opsinit

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"strings"

	filedist "github.com/duanxldragon/pantheon-base/backend/modules/business/filedist"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts/businessauth"

	"gorm.io/gorm"
)

const (
	fileDistUploadDirEnv         = "PANTHEON_FILEDIST_UPLOAD_DIR"
	fileDistUploadDirFallbackEnv = "FILEDIST_UPLOAD_DIR"
	defaultFileDistUploadDir     = "./uploads"
	fileDistAPIPrefix            = "/api/v1/business/filedist"
)

func resolveFileDistUploadDir() string {
	for _, key := range []string{fileDistUploadDirEnv, fileDistUploadDirFallbackEnv} {
		if value := strings.TrimSpace(os.Getenv(key)); value != "" {
			return value
		}
	}
	return defaultFileDistUploadDir
}

type fileDistJobAuthorizer struct {
	db     *gorm.DB
	reader businessauth.JobAuthorizationReader
}

func newFileDistJobAuthorizer(db *gorm.DB, reader businessauth.JobAuthorizationReader) filedist.FileDistributionAuthorizer {
	if db == nil || reader == nil {
		return nil
	}
	return &fileDistJobAuthorizer{db: db, reader: reader}
}

func (a *fileDistJobAuthorizer) AuthorizeFileDistribution(ctx context.Context, actorID, fileID uint64, action string) (*common.DataScopeReq, error) {
	if a == nil || a.db == nil || a.reader == nil || ctx == nil || ctx.Err() != nil || actorID == 0 || fileID == 0 {
		return nil, businessauth.ErrDenied
	}
	taskAction, ok := fileDistJobAction(action)
	if !ok {
		return nil, businessauth.ErrDenied
	}

	var file filedist.FileRecord
	if err := a.db.WithContext(ctx).Select("id, tenant_id").First(&file, fileID).Error; err != nil {
		return nil, businessauth.ErrDenied
	}

	sourceAuth, err := a.reader.AuthorizeJob(ctx, businessauth.JobInput{
		ActorID:          actorID,
		ResourceTenantID: file.TenantID,
		Action: businessauth.Action{
			Permission:    "business:filedist:list",
			Method:        http.MethodGet,
			Path:          fmt.Sprintf("%s/files/%d", fileDistAPIPrefix, fileID),
			RouteTemplate: fileDistAPIPrefix + "/files/:id",
		},
	})
	if err != nil || sourceAuth.DataScope == nil || sourceAuth.DataScope.UserID != actorID {
		return nil, businessauth.ErrDenied
	}

	actionAuth, err := a.reader.AuthorizeJob(ctx, businessauth.JobInput{
		ActorID:          actorID,
		ResourceTenantID: file.TenantID,
		Action:           taskAction,
	})
	if err != nil || actionAuth.DataScope == nil || actionAuth.DataScope.UserID != actorID {
		return nil, businessauth.ErrDenied
	}

	return narrowerDataScope(sourceAuth.DataScope, actionAuth.DataScope), nil
}

func fileDistJobAction(action string) (businessauth.Action, bool) {
	switch strings.TrimSpace(action) {
	case "create":
		return businessauth.Action{
			Permission:    "business:filedist:create",
			Method:        http.MethodPost,
			Path:          fileDistAPIPrefix + "/tasks",
			RouteTemplate: fileDistAPIPrefix + "/tasks",
		}, true
	case "start", "execute":
		return businessauth.Action{
			Permission:    "business:filedist:update",
			Method:        http.MethodPost,
			Path:          fileDistAPIPrefix + "/tasks/1/start",
			RouteTemplate: fileDistAPIPrefix + "/tasks/:id/start",
		}, true
	case "retry":
		return businessauth.Action{
			Permission:    "business:filedist:update",
			Method:        http.MethodPost,
			Path:          fileDistAPIPrefix + "/tasks/1/retry",
			RouteTemplate: fileDistAPIPrefix + "/tasks/:id/retry",
		}, true
	default:
		return businessauth.Action{}, false
	}
}

func dataScopeRank(scope *common.DataScopeReq) int {
	if scope == nil {
		return 0
	}
	if scope.IsAdmin || strings.TrimSpace(scope.Mode) == common.DataScopeModeAll {
		return 4
	}
	switch strings.TrimSpace(scope.Mode) {
	case common.DataScopeModeDeptAndChildren, common.DataScopeModeCustom:
		return 3
	case common.DataScopeModeDept:
		return 2
	case common.DataScopeModeSelf:
		return 1
	default:
		return 0
	}
}

func narrowerDataScope(a, b *common.DataScopeReq) *common.DataScopeReq {
	if dataScopeRank(a) <= dataScopeRank(b) {
		return a
	}
	return b
}
