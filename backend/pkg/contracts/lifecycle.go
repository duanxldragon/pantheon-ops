package contracts

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
)

// ShutdownHookEntry records a named graceful-shutdown callback registered by
// a platform, system, or business module.
type ShutdownHookEntry struct {
	Name string
	Fn   func(context.Context) error
}

var (
	shutdownHooksMu sync.Mutex
	shutdownHooks   []ShutdownHookEntry
)

// RegisterShutdownHook registers a cleanup function invoked in reverse
// registration order during server graceful shutdown. Re-registering the same
// name replaces the existing callback so repeated init in tests stays bounded.
func RegisterShutdownHook(name string, fn func(context.Context) error) {
	if name == "" || fn == nil {
		return
	}
	shutdownHooksMu.Lock()
	defer shutdownHooksMu.Unlock()
	for i := range shutdownHooks {
		if shutdownHooks[i].Name == name {
			shutdownHooks[i].Fn = fn
			return
		}
	}
	shutdownHooks = append(shutdownHooks, ShutdownHookEntry{Name: name, Fn: fn})
}

// RunShutdownHooks drains all registered shutdown hooks in reverse order.
// A hook error or panic is logged and isolated so remaining hooks still run.
func RunShutdownHooks(ctx context.Context) {
	shutdownHooksMu.Lock()
	entries := make([]ShutdownHookEntry, len(shutdownHooks))
	copy(entries, shutdownHooks)
	shutdownHooksMu.Unlock()

	for i := len(entries) - 1; i >= 0; i-- {
		entry := entries[i]
		func() {
			defer func() {
				if recovered := recover(); recovered != nil {
					slog.Error("shutdown hook panicked", "hook", entry.Name, "panic", recovered)
				}
			}()
			if err := entry.Fn(ctx); err != nil {
				slog.Error("shutdown hook failed", "hook", entry.Name, "error", err)
			}
		}()
	}
}

// ResetShutdownHooksForTest clears registered shutdown hooks in unit tests.
func ResetShutdownHooksForTest() {
	shutdownHooksMu.Lock()
	shutdownHooks = nil
	shutdownHooksMu.Unlock()
}

// DashboardSectionItem represents one actionable item inside a business
// dashboard summary section.
type DashboardSectionItem struct {
	ID         string            `json:"id"`
	Label      string            `json:"label"`
	Value      string            `json:"value,omitempty"`
	Detail     string            `json:"detail,omitempty"`
	Severity   string            `json:"severity,omitempty"`
	RoutePath  string            `json:"routePath,omitempty"`
	RouteQuery map[string]string `json:"routeQuery,omitempty"`
}

// DashboardSection is a domain-owned summary block returned in the platform
// dashboard summary response.
type DashboardSection struct {
	Key            string                 `json:"key"`
	Domain         string                 `json:"domain"`
	Slot           string                 `json:"slot"`
	TitleKey       string                 `json:"titleKey"`
	DescriptionKey string                 `json:"descriptionKey,omitempty"`
	Path           string                 `json:"path,omitempty"`
	Count          int64                  `json:"count"`
	Severity       string                 `json:"severity,omitempty"`
	SampledAt      string                 `json:"sampledAt"`
	Items          []DashboardSectionItem `json:"items,omitempty"`
}

// DashboardBusinessTodo represents a business-owned operational action item
// surfaced alongside platform governance action items.
type DashboardBusinessTodo struct {
	TaskKey       string            `json:"taskKey"`
	Domain        string            `json:"domain"`
	Severity      string            `json:"severity"`
	TitleKey      string            `json:"titleKey"`
	ResourceLabel string            `json:"resourceLabel"`
	RoutePath     string            `json:"routePath"`
	RouteQuery    map[string]string `json:"routeQuery,omitempty"`
}

// DashboardSectionRequest carries the authenticated caller context to a
// registered DashboardSectionProvider.
type DashboardSectionRequest struct {
	TenantCtx *tenant.Context
	UserID    uint64
	RoleKeys  []string
	IsAdmin   bool
}

// DashboardSectionResult is returned by one DashboardSectionProvider.
type DashboardSectionResult struct {
	Sections []DashboardSection
	Todos    []DashboardBusinessTodo
}

// DashboardSectionProvider supplies optional business dashboard sections and
// operational todos without coupling platform to business packages.
type DashboardSectionProvider interface {
	Name() string
	LoadDashboardSections(ctx context.Context, req DashboardSectionRequest) (DashboardSectionResult, error)
}

var (
	dashboardProvidersMu sync.RWMutex
	dashboardProviders   []DashboardSectionProvider
)

// RegisterDashboardSectionProvider registers or replaces a named dashboard
// section provider.
func RegisterDashboardSectionProvider(provider DashboardSectionProvider) {
	if provider == nil || provider.Name() == "" {
		return
	}
	dashboardProvidersMu.Lock()
	defer dashboardProvidersMu.Unlock()
	for i := range dashboardProviders {
		if dashboardProviders[i].Name() == provider.Name() {
			dashboardProviders[i] = provider
			return
		}
	}
	dashboardProviders = append(dashboardProviders, provider)
}

// ResetDashboardSectionProvidersForTest clears registered providers in tests.
func ResetDashboardSectionProvidersForTest() {
	dashboardProvidersMu.Lock()
	dashboardProviders = nil
	dashboardProvidersMu.Unlock()
}

// LoadDashboardSections fans out across registered business dashboard
// providers with per-provider timeout and panic isolation.
func LoadDashboardSections(ctx context.Context, req DashboardSectionRequest) ([]DashboardSection, []DashboardBusinessTodo) {
	dashboardProvidersMu.RLock()
	providers := make([]DashboardSectionProvider, len(dashboardProviders))
	copy(providers, dashboardProviders)
	dashboardProvidersMu.RUnlock()

	if len(providers) == 0 {
		return nil, nil
	}

	type outcome struct {
		result DashboardSectionResult
	}
	outcomes := make([]outcome, len(providers))
	var wg sync.WaitGroup
	for idx, provider := range providers {
		wg.Add(1)
		go func(i int, p DashboardSectionProvider) {
			defer wg.Done()
			defer func() {
				if recovered := recover(); recovered != nil {
					slog.Error("dashboard section provider panicked", "provider", p.Name(), "panic", recovered)
				}
			}()
			callCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
			defer cancel()
			res, err := p.LoadDashboardSections(callCtx, req)
			if err != nil {
				slog.Warn("dashboard section provider failed", "provider", p.Name(), "error", err)
				return
			}
			outcomes[i] = outcome{result: res}
		}(idx, provider)
	}
	wg.Wait()

	var sections []DashboardSection
	var todos []DashboardBusinessTodo
	for _, item := range outcomes {
		sections = append(sections, item.result.Sections...)
		todos = append(todos, item.result.Todos...)
	}
	return sections, todos
}

// UserStatusChangeEvent describes a user lifecycle change (disabled/deleted)
// so business modules (e.g. Ops K8s RBAC sync) can trigger immediate cleanup.
type UserStatusChangeEvent struct {
	TenantID uint64
	UserID   uint64
	Action   string // "disabled" | "deleted"
}

type userStatusHookEntry struct {
	name string
	fn   func(context.Context, UserStatusChangeEvent)
}

var (
	userStatusHooksMu sync.RWMutex
	userStatusHooks   []userStatusHookEntry
)

// RegisterUserStatusChangeHook registers an optional in-process listener for
// user disable/delete events.
func RegisterUserStatusChangeHook(name string, fn func(context.Context, UserStatusChangeEvent)) {
	if name == "" || fn == nil {
		return
	}
	userStatusHooksMu.Lock()
	defer userStatusHooksMu.Unlock()
	for i := range userStatusHooks {
		if userStatusHooks[i].name == name {
			userStatusHooks[i].fn = fn
			return
		}
	}
	userStatusHooks = append(userStatusHooks, userStatusHookEntry{name: name, fn: fn})
}

// NotifyUserStatusChange dispatches a user lifecycle event to registered hooks
// with panic isolation.
func NotifyUserStatusChange(ctx context.Context, event UserStatusChangeEvent) {
	userStatusHooksMu.RLock()
	hooks := make([]userStatusHookEntry, len(userStatusHooks))
	copy(hooks, userStatusHooks)
	userStatusHooksMu.RUnlock()

	for _, entry := range hooks {
		func() {
			defer func() {
				if recovered := recover(); recovered != nil {
					slog.Error("user status hook panicked", "hook", entry.name, "panic", recovered)
				}
			}()
			entry.fn(ctx, event)
		}()
	}
}
