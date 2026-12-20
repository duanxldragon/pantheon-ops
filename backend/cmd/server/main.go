package main

import (
	"context"
	"crypto/subtle"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/internal/middleware"
	"github.com/duanxldragon/pantheon-base/backend/modules/auth"
	"github.com/duanxldragon/pantheon-base/backend/modules/business"
	"github.com/duanxldragon/pantheon-base/backend/modules/lowcode"
	"github.com/duanxldragon/pantheon-base/backend/modules/platform"
	"github.com/duanxldragon/pantheon-base/backend/modules/system"
	"github.com/duanxldragon/pantheon-base/backend/modules/system/iam/user"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/logging"
	"github.com/duanxldragon/pantheon-base/backend/pkg/maintenance"
	"github.com/duanxldragon/pantheon-base/backend/pkg/metrics"
	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
	"github.com/duanxldragon/pantheon-base/backend/pkg/requestlimits"
	"github.com/duanxldragon/pantheon-base/backend/pkg/telemetry"
	"github.com/duanxldragon/pantheon-base/backend/pkg/version"

	"github.com/gin-gonic/gin"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"go.uber.org/zap"
)

func main() {
	env := initEnvironment()
	defer logging.Sync()

	logging.Info("Starting Pantheon Base",
		zap.String("version", version.Version),
		zap.String("environment", env),
	)

	if shutdownTracer := initTelemetry(); shutdownTracer != nil {
		defer shutdownTracer()
	}

	initInfrastructure()
	r := buildRouter(env)
	runServer(r)
}

func initEnvironment() string {
	env := os.Getenv("PANTHEON_ENV")
	if env == "" {
		env = "development"
	}
	if err := logging.InitLogger(env); err != nil {
		slog.Error("Failed to initialize logger", "error", err)
		os.Exit(1)
	}
	return env
}

func initTelemetry() func() {
	otlpEndpoint := os.Getenv("OTEL_EXPORTER_OTLP_ENDPOINT")
	if otlpEndpoint == "" {
		return nil
	}
	// No init timeout here: telemetry.InitTracer does not take a context, so a
	// `_, cancel := context.WithTimeout(...)` would bound nothing — the value is
	// discarded and cancel only fires when this function returns. The timeout
	// that matters is on shutdown (below), where tp.Shutdown does accept a ctx.
	tp, err := telemetry.InitTracer("pantheon-base", otlpEndpoint)
	if err != nil {
		logging.Error("Failed to initialize tracer", zap.Error(err))
		return nil
	}
	logging.Info("OpenTelemetry tracer initialized", zap.String("endpoint", otlpEndpoint))
	return func() {
		shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer shutdownCancel()
		if err := tp.Shutdown(shutdownCtx); err != nil {
			logging.Error("Error shutting down tracer", zap.Error(err))
		}
	}
}

func initInfrastructure() {
	common.InitLocationService()
	if err := common.InitSecurityConfig(); err != nil {
		logging.Error("Security configuration invalid", zap.Error(err))
		os.Exit(1)
	}

	dsn := os.Getenv("PANTHEON_DSN")
	if dsn == "" {
		logging.Fatal("PANTHEON_DSN is required")
	}
	database.InitDB(dsn)
	runDatabaseMigrations(dsn)

	if redisAddr := os.Getenv("PANTHEON_REDIS_ADDR"); redisAddr != "" {
		database.InitRedis(redisAddr, os.Getenv("PANTHEON_REDIS_PASSWORD"), 0)
	} else if database.RequireRedis() {
		// Redis stores token sessions and the revocation blacklist; starting
		// without an address is only meaningful for local dev/test. Production
		// (and any deployment that sets PANTHEON_REDIS_REQUIRED=true) must fail
		// fast instead of serving unauthenticated-by-design requests.
		logging.Fatal("PANTHEON_REDIS_ADDR is required (production mode or PANTHEON_REDIS_REQUIRED=true)")
	}
	database.InitCasbin(database.DB)
}

func runDatabaseMigrations(dsn string) {
	if database.ShouldAutoMigrate() {
		slog.Info("PANTHEON_AUTO_MIGRATE=true: using GORM AutoMigrate (dev mode)")
		return
	}
	if err := database.RunMigrations(dsn); err != nil {
		slog.Error("database migration failed", "error", err)
		os.Exit(1)
	}
}

func buildRouter(env string) *gin.Engine {
	// FIX-6: gin defaults to debug mode unless GIN_MODE is set; a production
	// deployment that forgets the env var would otherwise log every request
	// verbosely (and print debug startup output). PANTHEON_ENV is the single
	// source of truth here, so pin release mode to the same check the metrics
	// gate uses.
	if isProductionEnv(env) {
		gin.SetMode(gin.ReleaseMode)
	}
	r := gin.New()
	r.Use(middleware.MetadataAwareLogger(), middleware.MetadataAwareRecovery())
	r.Use(middleware.SecurityHeadersMiddleware())
	r.Use(middleware.CSPNonceMiddleware()) // Generate nonce before CSP
	r.Use(middleware.CSPMiddleware())
	r.Use(middleware.RequestContextMiddleware(), middleware.OperationLogMiddleware(database.DB))
	r.Use(middleware.BusinessTelemetryMiddleware())
	r.Use(middleware.BodySizeLimit(middleware.DefaultMaxBodyBytes))
	r.Use(middleware.CORSMiddleware())
	r.Use(middleware.LegacyTelemetryMiddleware("pantheon-base"))
	r.Use(middleware.PrometheusMiddleware())
	r.Use(middleware.CSRFMiddleware())
	registerMetricsRoute(r, env)
	platform.RegisterRootHealthRoutes(r, database.DB)
	registerAPIRoutes(r)
	// Provider-owned permission route bindings are compiled startup
	// declarations; freeze them at the same seal point as the other registries
	// so a running process cannot change the IAM desired-state policy set.
	// Boundary rule: docs/designs/PERMISSION_WORKBENCH_GOVERNANCE_DESIGN.md section 7.
	if err := permissionroutes.Seal(); err != nil {
		panic(err)
	}
	if err := contracts.SealBusinessTenantProviders(); err != nil {
		panic(err)
	}
	if err := requestlimits.ValidateRoutes(r.Routes()); err != nil {
		panic(err)
	}
	if err := requestlimits.Seal(); err != nil {
		panic(err)
	}
	if err := auditpolicy.ValidateRoutes(r.Routes()); err != nil {
		panic(err)
	}
	if err := auditpolicy.Seal(); err != nil {
		panic(err)
	}
	return r
}

func registerMetricsRoute(r *gin.Engine, env string) {
	if !shouldExposeMetrics(env) {
		logging.Warn("Prometheus metrics endpoint disabled; set PANTHEON_METRICS_BEARER_TOKEN or PANTHEON_METRICS_PUBLIC=true to expose it")
		return
	}
	r.GET("/metrics", metricsAccessMiddleware(), gin.WrapH(promhttp.Handler()))
}

func registerAPIRoutes(r *gin.Engine) {
	api := r.Group("/api/v1")
	if envFlag("PANTHEON_API_RATE_LIMIT_ENABLED") != envFlagFalse {
		api.Use(middleware.RateLimiter(middleware.RateLimiterConfig{
			MaxRequests: envIntDefault("PANTHEON_API_RATE_LIMIT_MAX", 6000),
			Window:      time.Duration(envIntDefault("PANTHEON_API_RATE_LIMIT_WINDOW_SECONDS", 60)) * time.Second,
			Store:       middleware.NewRedisRateLimitStore(),
		}))
	}
	platform.RegisterPlatformRoutes(api, database.DB, platformDeptGovernanceTaskLoader{db: database.DB})
	lowcode.InitLowcodeModule(api, database.DB)
	system.InitSystemModule(api, database.DB)
	// Composition root: auth consumes system user credentials through the
	// pkg/contracts/authuser port, implemented by the module that owns the
	// system_user table. Neither module imports the other.
	// Boundary rule: docs/designs/REPOSITORY_LAYOUT.md §8.2.
	auth.InitAuthModule(api, database.DB, user.NewCredentialRepository(database.DB))
	business.InitBusinessModules(api, database.DB)
}

func runServer(r *gin.Engine) {
	port := os.Getenv("PANTHEON_PORT")
	if port == "" {
		port = "8080"
	}
	slog.Info("starting server", "port", port)
	server := &http.Server{
		Addr:              ":" + port,
		Handler:           r,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	// 优雅停机：SIGINT/SIGTERM 后先停止接收连接并等在途请求完成，
	// 再排空操作日志异步队列，避免部署时丢请求、丢审计日志。
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			slog.Error("failed to run server", "error", err)
			stop()
		}
	}()

	// Background maintenance: retention sweeps and session inventory governance
	// run here on their own schedule instead of inside list/read handlers
	// (task 2026-09-22-request-path-maintenance).
	if envFlag("PANTHEON_MAINTENANCE_ENABLED") == envFlagFalse {
		slog.Warn("background maintenance disabled by PANTHEON_MAINTENANCE_ENABLED=false")
	} else {
		if database.RDB != nil {
			maintenance.Default().SetLocker(maintenance.NewRedisLocker(database.RDB))
		}
		interval := time.Duration(envIntDefault("PANTHEON_MAINTENANCE_INTERVAL_SECONDS", int(maintenance.DefaultInterval/time.Second))) * time.Second
		slog.Info("background maintenance enabled", "interval", interval.String())
		go maintenance.Run(ctx, maintenance.Default(), interval)
	}

	<-ctx.Done()
	slog.Info("shutdown signal received; draining")

	shutdownTimeout := time.Duration(envIntDefault("PANTHEON_SHUTDOWN_TIMEOUT_SECONDS", 15)) * time.Second
	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		slog.Error("http server shutdown error", "error", err)
	}
	contracts.RunShutdownHooks(shutdownCtx)
	middleware.ShutdownOperationLog(shutdownCtx)
	metrics.StopDBMetricsCollector() // Stop DB metrics goroutine
	database.CloseRedis()
	slog.Info("server stopped")
}

func envIntDefault(name string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(name))
	if raw == "" {
		return fallback
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value <= 0 {
		return fallback
	}
	return value
}

func shouldExposeMetrics(env string) bool {
	if envFlag("PANTHEON_METRICS_ENABLED") == envFlagFalse {
		return false
	}
	if !isProductionEnv(env) {
		return true
	}
	if strings.TrimSpace(os.Getenv("PANTHEON_METRICS_BEARER_TOKEN")) != "" {
		return true
	}
	return envFlag("PANTHEON_METRICS_PUBLIC") == envFlagTrue
}

// isProductionEnv mirrors the existing PANTHEON_ENV production check.
func isProductionEnv(env string) bool {
	return strings.EqualFold(strings.TrimSpace(env), "production")
}

func metricsAccessMiddleware() gin.HandlerFunc {
	expectedToken := strings.TrimSpace(os.Getenv("PANTHEON_METRICS_BEARER_TOKEN"))
	return func(c *gin.Context) {
		if expectedToken == "" {
			c.Next()
			return
		}
		header := strings.TrimSpace(c.GetHeader("Authorization"))
		expected := "Bearer " + expectedToken
		if subtle.ConstantTimeCompare([]byte(header), []byte(expected)) != 1 {
			c.AbortWithStatus(http.StatusUnauthorized)
			return
		}
		c.Next()
	}
}

const (
	envFlagTrue  = "true"
	envFlagFalse = "false"
)

func envFlag(name string) string {
	switch strings.ToLower(strings.TrimSpace(os.Getenv(name))) {
	case "1", envFlagTrue, "yes", "on":
		return envFlagTrue
	case "0", envFlagFalse, "no", "off":
		return envFlagFalse
	default:
		return ""
	}
}
