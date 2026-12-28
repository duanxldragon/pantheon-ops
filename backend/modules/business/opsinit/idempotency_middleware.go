package opsinit

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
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
	idempotencyResponseSuffix = ":response"
	idempotencyReleaseTimeout = 3 * time.Second
	idempotencyMaxBodyBytes   = 2 << 20
)

// IdempotencyMiddleware makes duplicate write requests that carry the same
// X-Idempotency-Key within the TTL window idempotent: the first request runs
// once and its successful response is cached; duplicates replay that cached
// response without invoking the handler again. A duplicate observed while the
// first request is still in flight is rejected with 409.
type IdempotencyMiddleware struct {
	redis *redis.Client
}

type cachedIdempotentResponse struct {
	Status      int    `json:"status"`
	ContentType string `json:"contentType,omitempty"`
	Body        string `json:"body,omitempty"`
}

type idempotencyResponseCapture struct {
	gin.ResponseWriter
	body     strings.Builder
	tooLarge bool
}

func (w *idempotencyResponseCapture) Write(data []byte) (int, error) {
	if !w.tooLarge {
		if w.body.Len()+len(data) > idempotencyMaxBodyBytes {
			w.tooLarge = true
			w.body.Reset()
		} else {
			w.body.Write(data)
		}
	}
	return w.ResponseWriter.Write(data)
}

func (w *idempotencyResponseCapture) WriteString(s string) (int, error) {
	if !w.tooLarge {
		if w.body.Len()+len(s) > idempotencyMaxBodyBytes {
			w.tooLarge = true
			w.body.Reset()
		} else {
			w.body.WriteString(s)
		}
	}
	return w.ResponseWriter.WriteString(s)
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
// tenant_id, user_id, method, path, and client key. Successful responses are
// cached for replay; failed or aborted requests release the Redis lock so the
// caller can safely retry.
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
	if m.replayCachedResponse(c, redisKey) {
		return
	}
	if !m.acquireIdempotencyLock(c, redisKey) {
		return
	}

	release := true
	original := c.Writer
	capture := &idempotencyResponseCapture{ResponseWriter: original}
	c.Writer = capture
	defer func() {
		c.Writer = original
		if release {
			m.releaseIdempotencyLock(redisKey)
		}
	}()

	c.Next()

	if isIdempotentSuccess(c) {
		release = false
		m.storeCachedResponse(c, redisKey, capture)
	}
}

func isIdempotencyBypassMethod(method string) bool {
	return method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions
}

func (m *IdempotencyMiddleware) replayCachedResponse(c *gin.Context, redisKey string) bool {
	payload, err := m.redis.Get(c.Request.Context(), redisKey+idempotencyResponseSuffix).Bytes()
	if err != nil {
		if errors.Is(err, redis.Nil) {
			return false
		}
		common.FailWithCode(c, http.StatusServiceUnavailable, "common.idempotency_unavailable")
		c.Abort()
		return true
	}
	var cached cachedIdempotentResponse
	if err := json.Unmarshal(payload, &cached); err != nil {
		// Corrupt cache entry: treat as conflict rather than re-executing.
		common.FailWithCode(c, http.StatusConflict, "common.idempotency_conflict")
		c.Abort()
		return true
	}
	body, err := base64.StdEncoding.DecodeString(cached.Body)
	if err != nil {
		common.FailWithCode(c, http.StatusConflict, "common.idempotency_conflict")
		c.Abort()
		return true
	}
	if cached.ContentType != "" {
		c.Writer.Header().Set("Content-Type", cached.ContentType)
	}
	c.Writer.Header().Set("X-Idempotency-Replayed", "true")
	c.Writer.WriteHeader(cached.Status)
	_, _ = c.Writer.Write(body)
	c.Abort()
	return true
}

func (m *IdempotencyMiddleware) storeCachedResponse(c *gin.Context, redisKey string, capture *idempotencyResponseCapture) {
	if capture == nil || capture.tooLarge {
		return
	}
	payload, err := json.Marshal(cachedIdempotentResponse{
		Status:      capture.Status(),
		ContentType: capture.Header().Get("Content-Type"),
		Body:        base64.StdEncoding.EncodeToString([]byte(capture.body.String())),
	})
	if err != nil {
		return
	}
	storeCtx, cancel := context.WithTimeout(context.Background(), idempotencyReleaseTimeout)
	defer cancel()
	_ = m.redis.Set(storeCtx, redisKey+idempotencyResponseSuffix, payload, idempotencyTTL).Err()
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
