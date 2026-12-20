package middleware

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/requestlimits"
	"github.com/gin-gonic/gin"
)

func TestBodySizeLimitRejectsOversizedRequest(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(BodySizeLimit(8))
	r.POST("/api/v1/system/setting/group/:groupKey", func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})

	req := httptest.NewRequest(http.MethodPost, "/api/v1/system/setting/group/upload", strings.NewReader(strings.Repeat("a", 9)))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected 413, got %d", rec.Code)
	}
}

func TestBodySizeLimitUsesRegisteredRoutePolicy(t *testing.T) {
	gin.SetMode(gin.TestMode)
	route := requestlimits.Route{Method: http.MethodPost, Template: "/api/v1/stream-limit-probe/upload"}
	if err := requestlimits.Register(route, requestlimits.Policy{MaxBodyBytes: 64, Timeout: time.Second}); err != nil {
		t.Fatalf("register request limit: %v", err)
	}
	r := gin.New()
	r.Use(BodySizeLimit(8))
	r.POST(route.Template, func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})

	req := httptest.NewRequest(http.MethodPost, "/api/v1/stream-limit-probe/upload", strings.NewReader(strings.Repeat("a", 32)))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected route policy to raise cap, got %d", rec.Code)
	}
	oversized := httptest.NewRequest(http.MethodPost, "/api/v1/stream-limit-probe/upload", strings.NewReader(strings.Repeat("a", 65)))
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, oversized)
	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected route policy cap to reject oversized body, got %d", rec.Code)
	}
}

func TestBodySizeLimitLeavesUnifiedUploadToHandlerLimit(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(BodySizeLimit(8))
	r.POST(uploadBodyLimitExemptPath, func(c *gin.Context) {
		c.Status(http.StatusNoContent)
	})

	req := httptest.NewRequest(http.MethodPost, uploadBodyLimitExemptPath, strings.NewReader(strings.Repeat("a", 64)))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected upload route to bypass generic cap, got %d", rec.Code)
	}
}
