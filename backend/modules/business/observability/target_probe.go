package observability

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/security/ssrf"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// PrometheusSDGroup matches the standard Prometheus http_sd_configs JSON schema.
type PrometheusSDGroup struct {
	Targets []string          `json:"targets"`
	Labels  map[string]string `json:"labels"`
}

// TargetProbeResult reports the outcome of a live target probe.
type TargetProbeResult struct {
	ID           uint64     `json:"id"`
	HealthStatus string     `json:"healthStatus"`
	Status       string     `json:"status"`
	LatencyMs    int64      `json:"latencyMs"`
	LastProbeAt  *time.Time `json:"lastProbeAt"`
	LastError    string     `json:"lastError,omitempty"`
}

const (
	targetStatusActive    = "active"
	targetStatusUnhealthy = "unhealthy"
)

func defaultTargetProbeValidator() *ssrf.Validator {
	v := ssrf.DefaultValidator()
	basePorts := []int{80, 443, 8080, 8443, 9090, 9100, 9104, 9115, 9121, 9187, 3000, 3100, 3200, 8428, 10250}
	extra := observabilityAllowedPorts()
	seen := make(map[int]struct{}, len(basePorts)+len(extra))
	ports := make([]int, 0, len(basePorts)+len(extra))
	for _, p := range append(basePorts, extra...) {
		if _, ok := seen[p]; !ok {
			ports = append(ports, p)
			seen[p] = struct{}{}
		}
	}
	v.AllowedPorts = ports
	return v
}

// HTTPServiceDiscovery serves enabled MonitoringTargets formatted for Prometheus http_sd_configs.
func (m *ObservabilityModule) HTTPServiceDiscovery(c *gin.Context) {
	base, tenantID, bindErr := m.tenantTargetDB(c)
	if bindErr != nil {
		queryFailure(c, bindErr)
		return
	}
	db := base.Model(&MonitoringTarget{}).
		Scopes(database.WithDataScope(common.GetDataScope(c))).
		Where("enabled = ?", true)
	if bs := strings.TrimSpace(c.Query("businessScopeId")); bs != "" {
		if bsID, err := strconv.ParseUint(bs, 10, 64); err == nil && bsID > 0 {
			db = db.Where("business_scope_id = ?", bsID)
		}
	}
	if tt := strings.TrimSpace(c.Query("targetType")); tt != "" {
		db = db.Where("target_type = ?", tt)
	}
	var targets []MonitoringTarget
	if err := db.Order("id ASC").Find(&targets).Error; err != nil {
		common.FailWithError(c, common.CodeError, err, "observability.list_failed")
		return
	}
	groups := buildPrometheusSDGroups(targets, tenantID)
	c.JSON(http.StatusOK, groups)
}

func buildPrometheusSDGroups(targets []MonitoringTarget, tenantID uint64) []PrometheusSDGroup {
	groups := make([]PrometheusSDGroup, 0, len(targets))
	for _, t := range targets {
		addr, scheme := normalizeSDTargetAddress(t.Endpoint)
		if addr == "" {
			continue
		}
		metricsPath := strings.TrimSpace(t.MetricsPath)
		if metricsPath == "" {
			metricsPath = "/metrics"
		}
		labels := map[string]string{
			"__metrics_path__":  metricsPath,
			"__scheme__":        scheme,
			"tenant_id":         strconv.FormatUint(tenantID, 10),
			"business_scope_id": strconv.FormatUint(t.BusinessScopeID, 10),
			"target_id":         strconv.FormatUint(t.ID, 10),
			"target_type":       t.TargetType,
			"target_name":       t.TargetName,
		}
		if t.HostID > 0 {
			labels["host_id"] = strconv.FormatUint(t.HostID, 10)
		}
		groups = append(groups, PrometheusSDGroup{
			Targets: []string{addr},
			Labels:  labels,
		})
	}
	return groups
}

func normalizeSDTargetAddress(raw string) (hostPort string, scheme string) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", ""
	}
	scheme = "http"
	if strings.Contains(trimmed, "://") {
		parsed, err := url.Parse(trimmed)
		if err != nil || parsed.Host == "" {
			return "", ""
		}
		if parsed.Scheme != "" {
			scheme = strings.ToLower(parsed.Scheme)
		}
		hostPort = parsed.Host
		if !strings.Contains(hostPort, ":") {
			if scheme == "https" {
				hostPort += ":443"
			} else {
				hostPort += ":80"
			}
		}
		return hostPort, scheme
	}
	if _, _, err := net.SplitHostPort(trimmed); err == nil {
		return trimmed, scheme
	}
	return net.JoinHostPort(trimmed, "9100"), scheme
}

// ProbeTarget executes an SSRF-protected live HTTP/TCP probe against one monitoring target.
func (m *ObservabilityModule) ProbeTarget(c *gin.Context) {
	common.SetAuditMetadata(c, "observability.target.probe", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	base, _, bindErr := m.tenantTargetDB(c)
	if bindErr != nil {
		queryFailure(c, bindErr)
		return
	}
	var target MonitoringTarget
	if err := base.Scopes(database.WithDataScope(common.GetDataScope(c))).First(&target, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			common.FailWithCode(c, http.StatusNotFound, "observability.target_not_found")
			return
		}
		common.FailWithError(c, common.CodeError, err, "observability.probe_failed")
		return
	}
	res, err := m.ProbeTargetRecord(c.Request.Context(), &target, defaultTargetProbeValidator())
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "observability.probe_failed")
		return
	}
	common.Success(c, res)
}

func executeTargetHTTPProbe(ctx context.Context, probeURL string, urlErr error, validator *ssrf.Validator) (healthStatus, status, lastErr string) {
	if urlErr != nil {
		return "down", targetStatusUnhealthy, urlErr.Error()
	}
	if valErr := validator.ValidateURL(probeURL); valErr != nil {
		return "down", targetStatusUnhealthy, "ssrf_blocked: " + valErr.Error()
	}
	probeCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	client := validator.CreateHTTPClient(5 * time.Second)
	req, reqErr := http.NewRequestWithContext(probeCtx, http.MethodGet, probeURL, nil)
	if reqErr != nil {
		return "down", targetStatusUnhealthy, reqErr.Error()
	}
	resp, doErr := client.Do(req)
	if doErr != nil {
		return "down", targetStatusUnhealthy, doErr.Error()
	}
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	_ = resp.Body.Close()
	if resp.StatusCode >= http.StatusOK && resp.StatusCode < http.StatusBadRequest {
		return "up", targetStatusActive, ""
	}
	return "down", targetStatusUnhealthy, fmt.Sprintf("http status %d", resp.StatusCode)
}

// ProbeTargetRecord probes one target using the given SSRF validator and persists its health fields.
func (m *ObservabilityModule) ProbeTargetRecord(ctx context.Context, target *MonitoringTarget, validator *ssrf.Validator) (*TargetProbeResult, error) {
	if target == nil {
		return nil, errors.New("observability.target_not_found")
	}
	if validator == nil {
		validator = defaultTargetProbeValidator()
	}
	probeURL, err := buildTargetProbeURL(target.Endpoint, target.MetricsPath)
	now := time.Now().UTC()
	started := time.Now()
	healthStatus, status, lastErr := executeTargetHTTPProbe(ctx, probeURL, err, validator)

	latency := time.Since(started).Milliseconds()
	target.HealthStatus = healthStatus
	target.Status = status
	target.LastProbeAt = &now
	target.LastError = lastErr
	if healthStatus == "up" {
		target.LastScrapedAt = &now
	}
	if m.db != nil {
		updates := map[string]interface{}{
			"health_status": healthStatus,
			"status":        status,
			"last_probe_at": now,
			"last_error":    lastErr,
		}
		if healthStatus == "up" {
			updates["last_scraped_at"] = now
		}
		if err := m.db.Model(&MonitoringTarget{}).Where("id = ? AND tenant_id = ?", target.ID, target.TenantID).Updates(updates).Error; err != nil {
			return nil, err
		}
	}
	return &TargetProbeResult{
		ID:           target.ID,
		HealthStatus: healthStatus,
		Status:       status,
		LatencyMs:    latency,
		LastProbeAt:  &now,
		LastError:    lastErr,
	}, nil
}

// ProbeDueTargets probes enabled targets whose last probe is older than staleAfter.
func (m *ObservabilityModule) ProbeDueTargets(ctx context.Context, staleAfter time.Duration, validator *ssrf.Validator) int {
	if m.db == nil {
		return 0
	}
	cutoff := time.Now().UTC().Add(-staleAfter)
	var targets []MonitoringTarget
	if err := m.db.Model(&MonitoringTarget{}).
		Where("enabled = ? AND (last_probe_at IS NULL OR last_probe_at < ?)", true, cutoff).
		Limit(100).
		Find(&targets).Error; err != nil {
		return 0
	}
	probed := 0
	for i := range targets {
		if ctx.Err() != nil {
			break
		}
		if _, err := m.ProbeTargetRecord(ctx, &targets[i], validator); err == nil {
			probed++
		}
	}
	return probed
}

// StartTargetProber runs periodic target health probing until ctx is cancelled.
func (m *ObservabilityModule) StartTargetProber(ctx context.Context, interval time.Duration) {
	if interval <= 0 {
		interval = time.Minute
	}
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				m.ProbeDueTargets(ctx, interval, defaultTargetProbeValidator())
			}
		}
	}()
}

func buildTargetProbeURL(endpoint, metricsPath string) (string, error) {
	addr, scheme := normalizeSDTargetAddress(endpoint)
	if addr == "" {
		return "", errors.New("empty target endpoint")
	}
	p := strings.TrimSpace(metricsPath)
	if p == "" {
		p = "/metrics"
	}
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	return scheme + "://" + addr + p, nil
}
