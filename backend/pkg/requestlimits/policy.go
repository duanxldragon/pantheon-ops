// Package requestlimits owns process-scoped, provider-declared request limits
// for opted-in large-body or long-running routes. Defaults and every
// unregistered route keep the global request-body and request-context limits.
package requestlimits

import (
	"errors"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

const (
	// MaxBodyBytesLimit bounds a route's declared request body cap (1 GiB).
	MaxBodyBytesLimit int64 = 1 << 30
	// MaxTimeoutLimit bounds a route's declared request timeout (30 minutes).
	MaxTimeoutLimit = 30 * time.Minute
)

// Route identifies one collected HTTP method and Gin route template.
type Route struct {
	Method   string
	Template string
}

// Policy declares optional raised limits for one route. Zero values inherit
// the platform default. Limits can only relax the generic cap up to the
// package ceiling; they can never disable timeouts or limits.
type Policy struct {
	MaxBodyBytes int64
	Timeout      time.Duration
}

// ErrInvalid reports a rejected or conflicting declaration.
var ErrInvalid = errors.New("requestlimits.policy.invalid")

var routePattern = regexp.MustCompile(`^/(?:[A-Za-z0-9_-]+|:[A-Za-z][A-Za-z0-9_]*)(?:/(?:[A-Za-z0-9_-]+|:[A-Za-z][A-Za-z0-9_]*))*$`)

var registry = struct {
	sync.RWMutex
	policies map[Route]Policy
	sealed   bool
}{policies: make(map[Route]Policy)}

func validMethod(method string) bool {
	switch method {
	case http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
		return true
	default:
		return false
	}
}

func normalizePolicy(route Route, policy Policy) (Route, Policy, error) {
	route.Method = strings.ToUpper(strings.TrimSpace(route.Method))
	route.Template = strings.TrimSpace(route.Template)
	if !validMethod(route.Method) || !routePattern.MatchString(route.Template) || len(route.Template) > 255 {
		return Route{}, Policy{}, ErrInvalid
	}
	if policy.MaxBodyBytes < 0 || policy.MaxBodyBytes > MaxBodyBytesLimit {
		return Route{}, Policy{}, ErrInvalid
	}
	if policy.Timeout < 0 || policy.Timeout > MaxTimeoutLimit {
		return Route{}, Policy{}, ErrInvalid
	}
	if policy.MaxBodyBytes == 0 && policy.Timeout == 0 {
		return Route{}, Policy{}, ErrInvalid
	}
	return route, policy, nil
}

// Register declares one route policy during startup. Repeating the exact same
// declaration is idempotent; changing an existing route or declaring after
// Seal is rejected.
func Register(route Route, policy Policy) error {
	normalized, normalizedPolicy, err := normalizePolicy(route, policy)
	if err != nil {
		return err
	}
	registry.Lock()
	defer registry.Unlock()
	if registry.sealed {
		return ErrInvalid
	}
	if existing, ok := registry.policies[normalized]; ok {
		if existing != normalizedPolicy {
			return ErrInvalid
		}
		return nil
	}
	registry.policies[normalized] = normalizedPolicy
	return nil
}

// Match returns the declared policy for the selected Gin route template.
func Match(c *gin.Context) (Policy, bool) {
	if c == nil || c.Request == nil {
		return Policy{}, false
	}
	key := Route{Method: c.Request.Method, Template: c.FullPath()}
	registry.RLock()
	defer registry.RUnlock()
	policy, ok := registry.policies[key]
	return policy, ok
}

// ValidateRoutes requires every declared policy to match a real Gin route.
func ValidateRoutes(routes gin.RoutesInfo) error {
	registry.RLock()
	defer registry.RUnlock()
	actual := make(map[Route]struct{}, len(routes))
	for _, route := range routes {
		actual[Route{Method: route.Method, Template: route.Path}] = struct{}{}
	}
	for route := range registry.policies {
		if _, ok := actual[route]; !ok {
			return ErrInvalid
		}
	}
	return nil
}

// Seal freezes declarations for the rest of the process.
func Seal() error {
	registry.Lock()
	defer registry.Unlock()
	registry.sealed = true
	return nil
}

// Snapshot returns a copy of declared policies for diagnostics and tests.
func Snapshot() map[Route]Policy {
	registry.RLock()
	defer registry.RUnlock()
	out := make(map[Route]Policy, len(registry.policies))
	for route, policy := range registry.policies {
		out[route] = policy
	}
	return out
}
