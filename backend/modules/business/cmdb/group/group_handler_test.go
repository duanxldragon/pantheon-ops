package group

import (
	"errors"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestFailGroupErrorKeepsCanonicalKeyAndFallsBack(t *testing.T) {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	failGroupError(c, errors.New("business.cmdb.group.notFound"), "request.failed")
	if !strings.Contains(recorder.Body.String(), "business.cmdb.group.notFound") {
		t.Fatalf("canonical key was replaced: %s", recorder.Body.String())
	}

	fallbackRecorder := httptest.NewRecorder()
	fallback, _ := gin.CreateTestContext(fallbackRecorder)
	failGroupError(fallback, errors.New("driver: duplicate entry"), "request.failed")
	body := fallbackRecorder.Body.String()
	if !strings.Contains(body, "request.failed") || strings.Contains(body, "duplicate entry") {
		t.Fatalf("unexpected fallback response: %s", body)
	}
}
