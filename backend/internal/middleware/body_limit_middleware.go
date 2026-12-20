package middleware

import (
	"net/http"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/pkg/requestlimits"
	"github.com/gin-gonic/gin"
)

const (
	// DefaultMaxBodyBytes is the default maximum request body size (10 MB).
	DefaultMaxBodyBytes int64 = 10 << 20 // 10 MB
	// uploadBodyLimitExemptPath is the unified upload endpoint. Its handler
	// enforces the configured upload.max_file_size limit before reading the
	// body, so the generic request cap must not silently lower that limit.
	uploadBodyLimitExemptPath = "/api/v1/system/upload"
)

// BodySizeLimit returns a Gin middleware that limits the size of request bodies.
// If the Content-Length header exceeds maxBytes or the body read exceeds maxBytes,
// the request is rejected with 413 Request Entity Too Large.
func BodySizeLimit(maxBytes int64) gin.HandlerFunc {
	if maxBytes <= 0 {
		maxBytes = DefaultMaxBodyBytes
	}

	return func(c *gin.Context) {
		if strings.TrimRight(c.Request.URL.Path, "/") == uploadBodyLimitExemptPath {
			c.Next()
			return
		}
		effectiveMaxBytes := maxBytes
		if policy, ok := requestlimits.Match(c); ok && policy.MaxBodyBytes > 0 {
			effectiveMaxBytes = policy.MaxBodyBytes
		}
		if effectiveMaxBytes <= 0 {
			effectiveMaxBytes = DefaultMaxBodyBytes
		}
		if c.Request.ContentLength > effectiveMaxBytes {
			c.JSON(http.StatusRequestEntityTooLarge, gin.H{
				"code":    413,
				"message": "request.body_too_large",
			})
			c.Abort()
			return
		}
		// Limit the actual read as well
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, effectiveMaxBytes)
		c.Next()
	}
}
