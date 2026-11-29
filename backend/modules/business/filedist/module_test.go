package filedist

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts/businessauth"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"gorm.io/gorm"
)

var fileDistProvidersOnce sync.Once

// ensureFileDistProviders satisfies the fail-closed tenant group without a
// database: requests stop at token authentication, so the dummy DB is never
// queried and the Redis client is never dialled.
func ensureFileDistProviders(t *testing.T) {
	t.Helper()
	fileDistProvidersOnce.Do(func() {
		if err := contracts.RegisterBusinessTenantModeReader(fileDistTestMode{}); err != nil {
			t.Fatalf("register tenant mode reader: %v", err)
		}
		if err := contracts.RegisterBusinessAuthorizationReader(fileDistTestAuthorization{}); err != nil {
			t.Fatalf("register authorization reader: %v", err)
		}
		if err := contracts.SealBusinessTenantProviders(); err != nil {
			t.Fatalf("seal business providers: %v", err)
		}
	})
	if database.RDB == nil {
		database.RDB = redis.NewClient(&redis.Options{Addr: "127.0.0.1:0"})
		t.Cleanup(func() { database.RDB = nil })
	}
}

type fileDistTestMode struct{}

func (fileDistTestMode) ReadMode(context.Context) (string, error) { return tenant.ModeCompat, nil }

type fileDistTestAuthorization struct{}

func (fileDistTestAuthorization) RefreshPrincipal(_ context.Context, identity businessauth.Identity) (businessauth.Principal, error) {
	return businessauth.Principal{Identity: identity}, nil
}

func (fileDistTestAuthorization) Authorize(context.Context, businessauth.Input) (businessauth.Authorization, error) {
	return businessauth.Authorization{}, nil
}

func TestFileDistRoutesRequireAuthentication(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ensureFileDistProviders(t)
	router := gin.New()
	api := router.Group("/api/v1")
	module := &FileDistModule{db: &gorm.DB{}, handler: NewFileDistHandler(nil, nil)}
	module.RegisterRoutes(api)

	for _, path := range []string{
		"/api/v1/business/filedist/files",
		"/api/v1/filedist/files",
	} {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodGet, path, nil)
		router.ServeHTTP(recorder, request)
		var response struct {
			Code int `json:"code"`
		}
		if err := json.Unmarshal(recorder.Body.Bytes(), &response); err != nil {
			t.Fatalf("decode %s response: %v", path, err)
		}
		if response.Code != http.StatusUnauthorized {
			t.Fatalf("expected %s to require authentication, got envelope code %d: %s", path, response.Code, recorder.Body.String())
		}
	}
}
