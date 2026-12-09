package opsinit

import (
	"context"
	"crypto/sha256"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

const (
	idempotencyHeader         = "X-Idempotency-Key"
	idempotencyTTL            = 24 * time.Hour
	idempotencyPrefix         = "pantheon:idem:"
	idempotencyReleaseTimeout = 3 * time.Second
)

// IdempotencyMiddleware rejects duplicate write requests that carry the same
// X-Idempotency-Key header within the TTL window, protecting start/execute
// endpoints from client retries that would otherwise double-apply.
type IdempotencyMiddleware struct {
	redis *redis.Client
}

// NewIdempotencyMiddleware creates the idempotency middleware.
func NewIdempotencyMiddleware(redisClient *redis.Client) *IdempotencyMiddleware {
	return &IdempotencyMiddleware{redis: redisClient}
}

func buildIdempotencyKey(c *gin.Context, key string) string {
	var tenantID uint64
	if tc := tenant.FromGin(c); tc != nil {
		tenantID = tc.TenantID
	} else if rawTenant := strings.TrimSpace(c.GetHeader("X-Tenant-Id")); rawTenant != "" {
		if parsed, err := strconv.ParseUint(rawTenant, 10, 64); err == nil {
			tenantID = parsed
		}
	}
	userID := common.GetUserID(c)
	method := c.Request.Method
	reqPath := ""
	if c.Request.URL != nil {
		reqPath = c.Request.URL.Path
	}
	digest := sha256.Sum256([]byte(reqPath + "\x00" + key))
	return fmt.Sprintf("%s%d:%d:%s:%x", idempotencyPrefix, tenantID, userID, method, digest)
}

// Handle returns the Gin handler. Requests without the header pass through;
// requests with the header are deduplicated via Redis SET NX scoped by
// tenant_id, user_id, method, path, and client key. Failed or aborted requests
// release the Redis lock so the caller can safely retry.
func (m *IdempotencyMiddleware) Handle() gin.HandlerFunc {
	return m.handleRequest
}

func (m *IdempotencyMiddleware) handleRequest(c *gin.Context) {
	if isIdempotencyBypassMethod(c.Request.Method) {
		c.Next()
		return
	}
	key := strings.TrimSpace(c.GetHeader(idempotencyHeader))
	if key == "" || m.redis == nil {
		c.Next()
		return
	}
	redisKey := buildIdempotencyKey(c, key)
	if !m.acquireIdempotencyLock(c, redisKey) {
		return
	}

	release := true
	defer func() {
		if release {
			m.releaseIdempotencyLock(redisKey)
		}
	}()

	c.Next()

	if isIdempotentSuccess(c) {
		release = false
	}
}

func isIdempotencyBypassMethod(method string) bool {
	return method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions
}

func (m *IdempotencyMiddleware) acquireIdempotencyLock(c *gin.Context, redisKey string) bool {
	ok, err := m.redis.SetNX(c.Request.Context(), redisKey, "1", idempotencyTTL).Result()
	if err != nil {
		// Redis failure: fail closed so duplicates are never double-applied.
		common.FailWithCode(c, http.StatusServiceUnavailable, "common.idempotency_unavailable")
		c.Abort()
		return false
	}
	if !ok {
		common.FailWithCode(c, http.StatusConflict, "common.idempotency_conflict")
		c.Abort()
		return false
	}
	return true
}

func (m *IdempotencyMiddleware) releaseIdempotencyLock(redisKey string) {
	releaseCtx, cancel := context.WithTimeout(context.Background(), idempotencyReleaseTimeout)
	defer cancel()
	_ = m.redis.Del(releaseCtx, redisKey).Err()
}

func isIdempotentSuccess(c *gin.Context) bool {
	return !c.IsAborted() && c.Writer.Status() < http.StatusBadRequest && len(c.Errors) == 0
}
