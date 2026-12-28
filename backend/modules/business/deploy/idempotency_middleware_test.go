package deploy

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

// fakeRedisServer speaks enough RESP2 for go-redis SetNX and Del commands
// without external test dependencies.
type fakeRedisServer struct {
	ln   net.Listener
	mu   sync.Mutex
	keys map[string]string
}

func startFakeRedis(t *testing.T) (*redis.Client, *fakeRedisServer) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen fake redis: %v", err)
	}
	srv := &fakeRedisServer{ln: ln, keys: make(map[string]string)}
	go srv.serve()
	t.Cleanup(func() { _ = ln.Close() })

	rdb := redis.NewClient(&redis.Options{
		Addr:            ln.Addr().String(),
		Protocol:        2,
		DisableIdentity: true,
	})
	t.Cleanup(func() { _ = rdb.Close() })
	if ok, err := rdb.SetNX(context.Background(), "__probe__", "1", time.Minute).Result(); err != nil || !ok {
		t.Fatalf("fake redis SetNX probe failed: ok=%v err=%v", ok, err)
	}
	if err := rdb.Del(context.Background(), "__probe__").Err(); err != nil {
		t.Fatalf("fake redis Del probe failed: %v", err)
	}
	return rdb, srv
}

func (s *fakeRedisServer) serve() {
	for {
		conn, err := s.ln.Accept()
		if err != nil {
			return
		}
		go s.handleConn(conn)
	}
}

const respOK = "+OK\r\n"

func (s *fakeRedisServer) handleConn(conn net.Conn) {
	defer func() { _ = conn.Close() }()
	r := bufio.NewReader(conn)
	for {
		args, err := readRESPArray(r)
		if err != nil {
			return
		}
		if len(args) == 0 {
			continue
		}
		s.dispatchRESPCommand(conn, args)
	}
}

func (s *fakeRedisServer) dispatchRESPCommand(conn net.Conn, args []string) {
	switch strings.ToUpper(args[0]) {
	case "HELLO":
		_, _ = conn.Write([]byte("-ERR unknown command 'HELLO'\r\n"))
	case "CLIENT", "PING":
		_, _ = conn.Write([]byte(respOK))
	case "SET":
		s.handleSetCommand(conn, args)
	case "DEL":
		s.handleDelCommand(conn, args)
	case "GET":
		s.handleGetCommand(conn, args)
	default:
		_, _ = conn.Write([]byte(respOK))
	}
}

func (s *fakeRedisServer) handleSetCommand(conn net.Conn, args []string) {
	if len(args) < 3 {
		_, _ = conn.Write([]byte("-ERR syntax\r\n"))
		return
	}
	nx := hasNXOption(args[3:])
	s.mu.Lock()
	_, exists := s.keys[args[1]]
	if nx && exists {
		s.mu.Unlock()
		_, _ = conn.Write([]byte("$-1\r\n"))
		return
	}
	s.keys[args[1]] = args[2]
	s.mu.Unlock()
	_, _ = conn.Write([]byte(respOK))
}

func hasNXOption(options []string) bool {
	for _, opt := range options {
		if strings.EqualFold(opt, "NX") {
			return true
		}
	}
	return false
}

func (s *fakeRedisServer) handleGetCommand(conn net.Conn, args []string) {
	if len(args) < 2 {
		_, _ = conn.Write([]byte("-ERR syntax\r\n"))
		return
	}
	s.mu.Lock()
	value, ok := s.keys[args[1]]
	s.mu.Unlock()
	if !ok {
		_, _ = conn.Write([]byte("$-1\r\n"))
		return
	}
	_, _ = fmt.Fprintf(conn, "$%d\r\n%s\r\n", len(value), value)
}

func (s *fakeRedisServer) handleDelCommand(conn net.Conn, args []string) {
	removed := 0
	s.mu.Lock()
	for _, k := range args[1:] {
		if _, ok := s.keys[k]; ok {
			delete(s.keys, k)
			removed++
		}
	}
	s.mu.Unlock()
	_, _ = fmt.Fprintf(conn, ":%d\r\n", removed)
}

func readRESPArray(r *bufio.Reader) ([]string, error) {
	line, err := r.ReadString('\n')
	if err != nil {
		return nil, err
	}
	line = strings.TrimRight(line, "\r\n")
	if !strings.HasPrefix(line, "*") {
		return nil, io.EOF
	}
	n, err := strconv.Atoi(line[1:])
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, n)
	for i := 0; i < n; i++ {
		lenLine, err := r.ReadString('\n')
		if err != nil {
			return nil, err
		}
		lenLine = strings.TrimRight(lenLine, "\r\n")
		sz, err := strconv.Atoi(strings.TrimPrefix(lenLine, "$"))
		if err != nil {
			return nil, err
		}
		buf := make([]byte, sz+2)
		if _, err := io.ReadFull(r, buf); err != nil {
			return nil, err
		}
		out = append(out, string(buf[:sz]))
	}
	return out, nil
}

func TestIdempotencyMiddlewareTenantIsolationDuplicateAndFailureRelease(t *testing.T) {
	gin.SetMode(gin.TestMode)
	rdb, _ := startFakeRedis(t)

	shouldFail := false
	handlerCalls := 0
	router := gin.New()
	router.Use(func(c *gin.Context) {
		if tid, err := strconv.ParseUint(c.GetHeader("X-Test-Tenant"), 10, 64); err == nil && tid > 0 {
			c.Set(tenant.ContextKey, &tenant.Context{TenantID: tid, Mode: tenant.ModeMulti})
		}
		if uid, err := strconv.ParseUint(c.GetHeader("X-Test-User"), 10, 64); err == nil && uid > 0 {
			c.Set("userId", uid)
		}
		c.Next()
	})
	router.Use(NewIdempotencyMiddleware(rdb).Handle())
	router.POST("/api/v1/business/deploy/tasks/:id/start", func(c *gin.Context) {
		handlerCalls++
		if shouldFail {
			c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"code": 500, "message": "boom"})
			return
		}
		common.Success(c, gin.H{"ok": true})
	})

	doReq := func(tenantID, userID, path, idemKey string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, path, nil)
		req.Header.Set("X-Test-Tenant", tenantID)
		req.Header.Set("X-Test-User", userID)
		req.Header.Set(idempotencyHeader, idemKey)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// 1. First request in tenant 11 succeeds.
	first := doReq("11", "100", "/api/v1/business/deploy/tasks/1/start", "key-shared")
	if first.Code != http.StatusOK {
		t.Fatalf("tenant 11 first request failed: %d %s", first.Code, first.Body.String())
	}
	if handlerCalls != 1 {
		t.Fatalf("expected handler called once, got %d", handlerCalls)
	}

	// 2. Duplicate request with same tenant/user/method/path/key replays the cached response without re-running the handler.
	dup := doReq("11", "100", "/api/v1/business/deploy/tasks/1/start", "key-shared")
	if dup.Code != http.StatusOK || dup.Body.String() != first.Body.String() {
		t.Fatalf("expected replayed 200 response, got %d: %s (first %s)", dup.Code, dup.Body.String(), first.Body.String())
	}
	if dup.Header().Get("X-Idempotency-Replayed") != "true" {
		t.Fatalf("expected replay marker header, got %q", dup.Header().Get("X-Idempotency-Replayed"))
	}
	if handlerCalls != 1 {
		t.Fatalf("duplicate replay must not re-run handler, calls=%d", handlerCalls)
	}

	// 3. Different tenant with same key succeeds (cross-tenant isolation).
	if rec := doReq("22", "100", "/api/v1/business/deploy/tasks/1/start", "key-shared"); rec.Code != http.StatusOK {
		t.Fatalf("tenant 22 blocked by tenant 11 key: %d %s", rec.Code, rec.Body.String())
	}

	// 4. Different user in same tenant with same key succeeds.
	if rec := doReq("11", "200", "/api/v1/business/deploy/tasks/1/start", "key-shared"); rec.Code != http.StatusOK {
		t.Fatalf("different user blocked by same key: %d %s", rec.Code, rec.Body.String())
	}

	// 5. Different path with same key succeeds.
	if rec := doReq("11", "100", "/api/v1/business/deploy/tasks/2/start", "key-shared"); rec.Code != http.StatusOK {
		t.Fatalf("different path blocked by same key: %d %s", rec.Code, rec.Body.String())
	}

	// 6. Downstream >= 400 / aborted releases Redis lock so retry succeeds.
	shouldFail = true
	if rec := doReq("11", "100", "/api/v1/business/deploy/tasks/3/start", "key-retry"); rec.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500 on failing attempt, got %d", rec.Code)
	}
	shouldFail = false
	if rec := doReq("11", "100", "/api/v1/business/deploy/tasks/3/start", "key-retry"); rec.Code != http.StatusOK {
		t.Fatalf("expected retry after failure to succeed, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestIdempotencyMiddlewareFailsClosedWithoutAuthenticatedIdentity(t *testing.T) {
	gin.SetMode(gin.TestMode)
	rdb, _ := startFakeRedis(t)
	calls := 0
	router := gin.New()
	router.Use(NewIdempotencyMiddleware(rdb).Handle())
	router.POST("/api/v1/business/deploy/tasks/:id/start", func(c *gin.Context) {
		calls++
		common.Success(c, gin.H{"ok": true})
	})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/business/deploy/tasks/1/start", nil)
	req.Header.Set(idempotencyHeader, "key-no-auth")
	req.Header.Set("X-Tenant-Id", "11")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden || calls != 0 {
		t.Fatalf("missing identity must fail closed: code=%d calls=%d body=%s", rec.Code, calls, rec.Body.String())
	}
}

func TestIdempotencyMiddlewareScopesKeyByRawQuery(t *testing.T) {
	gin.SetMode(gin.TestMode)
	rdb, _ := startFakeRedis(t)
	calls := 0
	router := gin.New()
	router.Use(func(c *gin.Context) {
		c.Set(tenant.ContextKey, &tenant.Context{TenantID: 11, Mode: tenant.ModeMulti})
		c.Set("userId", uint64(100))
		c.Next()
	})
	router.Use(NewIdempotencyMiddleware(rdb).Handle())
	router.POST("/api/v1/business/deploy/tasks/:id/start", func(c *gin.Context) {
		calls++
		common.Success(c, gin.H{"ok": true, "query": c.Request.URL.RawQuery})
	})
	do := func(q string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/business/deploy/tasks/1/start"+q, nil)
		req.Header.Set(idempotencyHeader, "key-query")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}
	if rec := do("?mode=a"); rec.Code != http.StatusOK {
		t.Fatalf("first query request failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := do("?mode=a"); rec.Code != http.StatusOK || rec.Header().Get("X-Idempotency-Replayed") != "true" {
		t.Fatalf("identical query duplicate must replay: %d %s", rec.Code, rec.Body.String())
	}
	if rec := do("?mode=b"); rec.Code != http.StatusOK || rec.Header().Get("X-Idempotency-Replayed") != "" {
		t.Fatalf("different query must not replay: %d %s", rec.Code, rec.Body.String())
	}
	if calls != 2 {
		t.Fatalf("expected handler calls=2 (one per distinct query), got %d", calls)
	}
}
