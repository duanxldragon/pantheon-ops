package applications

import (
	"context"
	"sync"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts/businessauth"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/redis/go-redis/v9"
)

// InitApplicationsModule now mounts a fail-closed tenant group, which refuses to
// build without the sealed tenant-mode and authorization providers. A test that
// only enumerates routes still has to supply them, so this registers the minimum
// pair once per test binary.
var businessProvidersOnce sync.Once

func ensureBusinessProviders(t *testing.T) {
	t.Helper()
	businessProvidersOnce.Do(func() {
		if err := contracts.RegisterBusinessTenantModeReader(serviceTestMode{}); err != nil {
			t.Fatalf("register tenant mode reader: %v", err)
		}
		if err := contracts.RegisterBusinessAuthorizationReader(serviceTestAuthorization{}); err != nil {
			t.Fatalf("register authorization reader: %v", err)
		}
		if err := contracts.SealBusinessTenantProviders(); err != nil {
			t.Fatalf("seal business providers: %v", err)
		}
	})
}

// serviceTestMode reports compat so a test that reaches the middleware is
// treated like an un-tenanted deployment; the isolation tests below call the
// manager directly with explicit contexts and never depend on this.
type serviceTestMode struct{}

func (serviceTestMode) ReadMode(context.Context) (string, error) { return tenant.ModeCompat, nil }

// serviceTestAuthorization admits everything. Route-level authorization is
// covered by the permission-route test, not here.
type serviceTestAuthorization struct{}

func (serviceTestAuthorization) RefreshPrincipal(_ context.Context, identity businessauth.Identity) (businessauth.Principal, error) {
	return businessauth.Principal{Identity: identity}, nil
}

func (serviceTestAuthorization) Authorize(context.Context, businessauth.Input) (businessauth.Authorization, error) {
	return businessauth.Authorization{}, nil
}

// ensureBusinessRDB gives the route group a non-nil client. The group refuses to
// build without one (fail-closed), but the route-enumeration test never issues a
// request, so the client is never dialled. The previous global is restored.
func ensureBusinessRDB(t *testing.T) {
	t.Helper()
	if database.RDB != nil {
		return
	}
	database.RDB = redis.NewClient(&redis.Options{Addr: "127.0.0.1:0"})
	t.Cleanup(func() { database.RDB = nil })
}
