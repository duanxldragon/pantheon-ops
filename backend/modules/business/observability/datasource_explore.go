package observability

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
)

const (
	promMatchQueryParam = "match[]"
	msgQueryUnavailable = "observability.query_unavailable"
)

// QueryRangeRequest carries parameters for a Prometheus/VictoriaMetrics query_range call.
type QueryRangeRequest struct {
	Query string `json:"query" form:"query" binding:"required"`
	Start string `json:"start" form:"start"`
	End   string `json:"end" form:"end"`
	Step  string `json:"step" form:"step"`
}

// TimeSeriesPoint is one [timestamp, value] sample in a Prometheus matrix series.
type TimeSeriesPoint struct {
	Timestamp float64 `json:"timestamp"`
	Value     float64 `json:"value"`
}

// TimeSeries represents one labeled metric series for chart rendering.
type TimeSeries struct {
	Metric map[string]string `json:"metric"`
	Points []TimeSeriesPoint `json:"points"`
}

// TraceSearchRequest queries Tempo by traceId or service name and time window.
type TraceSearchRequest struct {
	TraceID     string `json:"traceId"`
	Service     string `json:"service"`
	Start       string `json:"start"`
	End         string `json:"end"`
	MinDuration string `json:"minDuration"`
	MaxDuration string `json:"maxDuration"`
	Limit       int    `json:"limit"`
}

// TraceSpan is a normalized span structure ready for waterfall UI rendering.
type TraceSpan struct {
	TraceID           string            `json:"traceId"`
	SpanID            string            `json:"spanId"`
	ParentSpanID      string            `json:"parentSpanId,omitempty"`
	ServiceName       string            `json:"serviceName"`
	OperationName     string            `json:"operationName"`
	StartTimeUnixNano int64             `json:"startTimeUnixNano"`
	EndTimeUnixNano   int64             `json:"endTimeUnixNano"`
	DurationMs        float64           `json:"durationMs"`
	Status            string            `json:"status"`
	Attributes        map[string]string `json:"attributes,omitempty"`
}

// QueryRange proxies a PromQL range query (/api/v1/query_range).
func (s *DatasourceService) QueryRange(id uint64, req QueryRangeRequest, scopes ...*common.DataScopeReq) (map[string]interface{}, error) {
	return s.QueryRangeContext(context.Background(), id, req, scopes...)
}

// QueryRangeContext proxies a PromQL range query and attaches normalized time-series arrays.
func (s *DatasourceService) QueryRangeContext(ctx context.Context, id uint64, req QueryRangeRequest, scopes ...*common.DataScopeReq) (map[string]interface{}, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	query := strings.TrimSpace(req.Query)
	if query == "" || len(query) > 4096 {
		return nil, errLogQueryInvalid
	}
	now := time.Now().UTC()
	startTs, endTs, err := resolveRangeWindow(req.Start, req.End, now)
	if err != nil {
		return nil, err
	}
	step := strings.TrimSpace(req.Step)
	if step == "" {
		step = autoRangeStep(startTs, endTs)
	}
	record, err := s.datasourceForTypeContext(ctx, id, firstDataScope(scopes), sourceKindPrometheus, sourceKindVictoriaMetrics)
	if err != nil {
		return nil, err
	}
	values := url.Values{
		"query": []string{query},
		"start": []string{strconv.FormatInt(startTs.Unix(), 10)},
		"end":   []string{strconv.FormatInt(endTs.Unix(), 10)},
		"step":  []string{step},
	}
	raw, err := s.proxyJSONContext(ctx, record, "/api/v1/query_range", values)
	if err != nil {
		return nil, err
	}
	raw["series"] = extractPrometheusSeries(raw)
	return raw, nil
}

// ListLabelsContext discovers Prometheus/VictoriaMetrics label names (/api/v1/labels).
func (s *DatasourceService) ListLabelsContext(ctx context.Context, id uint64, start, end string, matches []string, scopes ...*common.DataScopeReq) ([]string, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	record, err := s.datasourceForTypeContext(ctx, id, firstDataScope(scopes), sourceKindPrometheus, sourceKindVictoriaMetrics)
	if err != nil {
		return nil, err
	}
	values := buildDiscoveryValues(start, end, matches)
	raw, err := s.proxyGETJSONContext(ctx, record, "/api/v1/labels", values)
	if err != nil {
		return nil, err
	}
	return extractStringSlice(raw["data"]), nil
}

// ListLabelValuesContext discovers values for one Prometheus label (/api/v1/label/{name}/values).
func (s *DatasourceService) ListLabelValuesContext(ctx context.Context, id uint64, labelName, start, end string, matches []string, scopes ...*common.DataScopeReq) ([]string, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	labelName = strings.TrimSpace(labelName)
	if labelName == "" || len(labelName) > 256 || strings.ContainsAny(labelName, "/\\\r\n") {
		return nil, errLogQueryInvalid
	}
	record, err := s.datasourceForTypeContext(ctx, id, firstDataScope(scopes), sourceKindPrometheus, sourceKindVictoriaMetrics)
	if err != nil {
		return nil, err
	}
	values := buildDiscoveryValues(start, end, matches)
	raw, err := s.proxyGETJSONContext(ctx, record, "/api/v1/label/"+url.PathEscape(labelName)+"/values", values)
	if err != nil {
		return nil, err
	}
	return extractStringSlice(raw["data"]), nil
}

// ListSeriesContext discovers matching Prometheus time series label sets (/api/v1/series).
func (s *DatasourceService) ListSeriesContext(ctx context.Context, id uint64, matches []string, start, end string, scopes ...*common.DataScopeReq) ([]map[string]string, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if len(matches) == 0 {
		matches = []string{"up"}
	}
	record, err := s.datasourceForTypeContext(ctx, id, firstDataScope(scopes), sourceKindPrometheus, sourceKindVictoriaMetrics)
	if err != nil {
		return nil, err
	}
	values := buildDiscoveryValues(start, end, matches)
	raw, err := s.proxyGETJSONContext(ctx, record, "/api/v1/series", values)
	if err != nil {
		return nil, err
	}
	rows, _ := raw["data"].([]interface{})
	out := make([]map[string]string, 0, len(rows))
	for _, row := range rows {
		m, ok := row.(map[string]interface{})
		if !ok {
			continue
		}
		item := make(map[string]string, len(m))
		for k, v := range m {
			item[k] = fmt.Sprint(v)
		}
		out = append(out, item)
	}
	return out, nil
}

// ListTempoServicesContext returns available service.name values from Tempo.
func (s *DatasourceService) ListTempoServicesContext(ctx context.Context, id uint64, scopes ...*common.DataScopeReq) ([]string, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	record, err := s.datasourceForTypeContext(ctx, id, firstDataScope(scopes), sourceKindTempo)
	if err != nil {
		return nil, err
	}
	raw, err := s.proxyGETJSONContext(ctx, record, "/api/search/tag/service.name/values", nil)
	if err != nil {
		raw, err = s.proxyGETJSONContext(ctx, record, "/api/v2/search/tag/service.name/values", nil)
		if err != nil {
			return nil, err
		}
	}
	var services []string
	if vals, ok := raw["tagValues"]; ok {
		for _, item := range toInterfaceSlice(vals) {
			switch v := item.(type) {
			case string:
				if v != "" {
					services = append(services, v)
				}
			case map[string]interface{}:
				if val, ok := v["value"].(string); ok && val != "" {
					services = append(services, val)
				}
			}
		}
	}
	sort.Strings(services)
	return services, nil
}

// SearchTempoByFilterContext queries Tempo by traceId (returning normalized waterfall spans)
// or by service + time window (returning traces and waterfall spans when available).
func (s *DatasourceService) SearchTempoByFilterContext(ctx context.Context, id uint64, req TraceSearchRequest, scopes ...*common.DataScopeReq) (map[string]interface{}, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	traceID := strings.TrimSpace(req.TraceID)
	serviceName := strings.TrimSpace(req.Service)
	if traceID == "" && serviceName == "" {
		return nil, errLogQueryInvalid
	}
	if traceID != "" {
		raw, err := s.GetTraceContext(ctx, id, traceID, scopes...)
		if err != nil {
			return nil, err
		}
		spans := ExtractTempoWaterfallSpans(raw)
		return map[string]interface{}{
			"traceId": traceID,
			"spans":   spans,
			"trace":   raw,
		}, nil
	}
	record, err := s.datasourceForTypeContext(ctx, id, firstDataScope(scopes), sourceKindTempo)
	if err != nil {
		return nil, err
	}
	limit := req.Limit
	if limit <= 0 || limit > 1000 {
		limit = 50
	}
	escapedSvc := strings.ReplaceAll(strings.ReplaceAll(serviceName, `\`, `\\`), `"`, `\"`)
	values := url.Values{
		"q":     []string{fmt.Sprintf(`{ resource.service.name = "%s" }`, escapedSvc)},
		"tags":  []string{"service.name=" + serviceName},
		"limit": []string{strconv.Itoa(limit)},
	}
	if req.MinDuration != "" {
		values.Set("minDuration", strings.TrimSpace(req.MinDuration))
	}
	if req.MaxDuration != "" {
		values.Set("maxDuration", strings.TrimSpace(req.MaxDuration))
	}
	if req.Start != "" || req.End != "" {
		if !validLogQueryRange(req.Start, req.End) {
			return nil, errLogQueryInvalid
		}
		startT, endT, err := resolveRangeWindow(req.Start, req.End, time.Now().UTC())
		if err != nil {
			return nil, err
		}
		values.Set("start", strconv.FormatInt(startT.Unix(), 10))
		values.Set("end", strconv.FormatInt(endT.Unix(), 10))
	}
	raw, err := s.proxyGETJSONContext(ctx, record, "/api/search", values)
	if err != nil {
		return nil, err
	}
	raw["spans"] = ExtractTempoWaterfallSpans(raw)
	return raw, nil
}

// proxyGETJSONContext issues an SSRF-checked HTTP GET request to a datasource JSON endpoint.
func (s *DatasourceService) proxyGETJSONContext(parent context.Context, record *PrometheusDatasource, requestPath string, values url.Values) (map[string]interface{}, error) {
	if err := s.recheckRecord(record); err != nil {
		return nil, err
	}
	if err := s.ssrfValidator.ValidateURL(record.URL); err != nil {
		return nil, fmt.Errorf("observability.datasource_invalid_url: %w", err)
	}
	password, err := secrets.Decrypt(record.Password)
	if err != nil {
		return nil, err
	}
	bearerToken, err := secrets.Decrypt(record.BearerToken)
	if err != nil {
		return nil, err
	}
	timeout := normalizeTimeout(record.Timeout)
	ctx, cancel := context.WithTimeout(parent, time.Duration(timeout)*time.Second)
	defer cancel()

	baseURL, err := url.Parse(record.URL)
	if err != nil {
		return nil, err
	}
	baseURL.Path = path.Join(baseURL.Path, requestPath)
	if len(values) > 0 {
		baseURL.RawQuery = values.Encode()
	}
	client := s.ssrfValidator.CreateHTTPClient(time.Duration(timeout) * time.Second)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL.String(), nil)
	if err != nil {
		return nil, err
	}
	applyDatasourceAuth(req, record.Username, password, bearerToken)
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < http.StatusOK || resp.StatusCode >= http.StatusMultipleChoices {
		return nil, fmt.Errorf("observability.datasource_query_status_%d", resp.StatusCode)
	}
	const maxResponseBytes = 8 << 20
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes+1))
	if err != nil {
		return nil, err
	}
	if len(body) > maxResponseBytes {
		return nil, errors.New("observability.datasource_response_too_large")
	}
	var result map[string]interface{}
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, err
	}
	if status, ok := result["status"].(string); ok && status != queryStatusSuccess {
		return nil, errors.New("observability.datasource_query_failed")
	}
	return result, nil
}

// ExtractTempoWaterfallSpans normalizes OTLP trace batches (from Tempo /api/traces/:id)
// into a sorted flat list of TraceSpan items ready for waterfall timeline rendering.
func ExtractTempoWaterfallSpans(payload map[string]interface{}) []TraceSpan {
	if payload == nil {
		return []TraceSpan{}
	}
	batches := toInterfaceSlice(payload["batches"])
	if len(batches) == 0 {
		batches = toInterfaceSlice(payload["resourceSpans"])
	}
	spans := make([]TraceSpan, 0)
	for _, b := range batches {
		batch, ok := b.(map[string]interface{})
		if !ok {
			continue
		}
		spans = append(spans, extractBatchWaterfallSpans(batch)...)
	}
	sort.Slice(spans, func(i, j int) bool {
		return spans[i].StartTimeUnixNano < spans[j].StartTimeUnixNano
	})
	return spans
}

func extractBatchWaterfallSpans(batch map[string]interface{}) []TraceSpan {
	svcName := extractResourceServiceName(batch["resource"])
	scopeSpans := toInterfaceSlice(batch["scopeSpans"])
	if len(scopeSpans) == 0 {
		scopeSpans = toInterfaceSlice(batch["instrumentationLibrarySpans"])
	}
	spans := make([]TraceSpan, 0)
	for _, ss := range scopeSpans {
		scopeMap, ok := ss.(map[string]interface{})
		if !ok {
			continue
		}
		spans = append(spans, extractScopeWaterfallSpans(scopeMap, svcName)...)
	}
	return spans
}

func extractScopeWaterfallSpans(scopeMap map[string]interface{}, svcName string) []TraceSpan {
	rawSpans := toInterfaceSlice(scopeMap["spans"])
	spans := make([]TraceSpan, 0, len(rawSpans))
	for _, sp := range rawSpans {
		spanMap, ok := sp.(map[string]interface{})
		if !ok {
			continue
		}
		spans = append(spans, parseOTLPSpan(spanMap, svcName))
	}
	return spans
}

func parseOTLPSpan(spanMap map[string]interface{}, svcName string) TraceSpan {
	startNano := parseInt64Any(spanMap["startTimeUnixNano"])
	endNano := parseInt64Any(spanMap["endTimeUnixNano"])
	var durMs float64
	if endNano > startNano {
		durMs = float64(endNano-startNano) / 1e6
	}
	status := "ok"
	if stMap, ok := spanMap["status"].(map[string]interface{}); ok {
		if code, ok := stMap["code"].(string); ok && code != "" {
			status = strings.ToLower(strings.TrimPrefix(code, "STATUS_CODE_"))
		} else if num, ok := stMap["code"].(float64); ok && int(num) == 2 {
			status = "error"
		}
	}
	attrs := extractOTLPAttributes(spanMap["attributes"])
	return TraceSpan{
		TraceID:           stringVal(spanMap["traceId"]),
		SpanID:            stringVal(spanMap["spanId"]),
		ParentSpanID:      stringVal(spanMap["parentSpanId"]),
		ServiceName:       svcName,
		OperationName:     stringVal(spanMap["name"]),
		StartTimeUnixNano: startNano,
		EndTimeUnixNano:   endNano,
		DurationMs:        durMs,
		Status:            status,
		Attributes:        attrs,
	}
}

func extractResourceServiceName(res any) string {
	resMap, ok := res.(map[string]interface{})
	if !ok {
		return ""
	}
	attrs := extractOTLPAttributes(resMap["attributes"])
	return attrs["service.name"]
}

func extractOTLPAttributeValue(val any) (string, bool) {
	valMap, ok := val.(map[string]interface{})
	if !ok {
		return "", false
	}
	for _, field := range []string{"stringValue", "intValue", "doubleValue", "boolValue"} {
		if v, exists := valMap[field]; exists && v != nil {
			return fmt.Sprint(v), true
		}
	}
	return "", false
}

func extractOTLPAttributes(raw any) map[string]string {
	list := toInterfaceSlice(raw)
	if len(list) == 0 {
		return nil
	}
	out := make(map[string]string, len(list))
	for _, item := range list {
		m, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		key := stringVal(m["key"])
		if key == "" {
			continue
		}
		if val, ok := extractOTLPAttributeValue(m["value"]); ok {
			out[key] = val
		}
	}
	return out
}

func parsePrometheusSeriesEntry(entry map[string]interface{}) TimeSeries {
	metric := map[string]string{}
	if m, ok := entry["metric"].(map[string]interface{}); ok {
		for k, v := range m {
			metric[k] = fmt.Sprint(v)
		}
	}
	vals, _ := entry["values"].([]interface{})
	points := make([]TimeSeriesPoint, 0, len(vals))
	for _, v := range vals {
		pair, ok := v.([]interface{})
		if !ok || len(pair) < 2 {
			continue
		}
		points = append(points, TimeSeriesPoint{
			Timestamp: parseFloat64Any(pair[0]),
			Value:     parseFloat64Any(pair[1]),
		})
	}
	return TimeSeries{Metric: metric, Points: points}
}

func extractPrometheusSeries(raw map[string]interface{}) []TimeSeries {
	data, ok := raw["data"].(map[string]interface{})
	if !ok {
		return []TimeSeries{}
	}
	rows, ok := data["result"].([]interface{})
	if !ok {
		return []TimeSeries{}
	}
	series := make([]TimeSeries, 0, len(rows))
	for _, row := range rows {
		entry, ok := row.(map[string]interface{})
		if !ok {
			continue
		}
		series = append(series, parsePrometheusSeriesEntry(entry))
	}
	return series
}

func resolveRangeWindow(startStr, endStr string, now time.Time) (time.Time, time.Time, error) {
	if strings.TrimSpace(startStr) == "" && strings.TrimSpace(endStr) == "" {
		return now.Add(-1 * time.Hour), now, nil
	}
	parse := func(v string) (time.Time, error) {
		v = strings.TrimSpace(v)
		if t, err := time.Parse(time.RFC3339Nano, v); err == nil {
			return t, nil
		}
		if f, err := strconv.ParseFloat(v, 64); err == nil && f > 0 {
			if f > 1e12 {
				return time.Unix(0, int64(f)), nil
			}
			sec := int64(f)
			nsec := int64((f - float64(sec)) * 1e9)
			return time.Unix(sec, nsec).UTC(), nil
		}
		return time.Time{}, errLogQueryInvalid
	}
	startT, err := parse(startStr)
	if err != nil {
		return time.Time{}, time.Time{}, errLogQueryInvalid
	}
	endT, err := parse(endStr)
	if err != nil {
		return time.Time{}, time.Time{}, errLogQueryInvalid
	}
	if !endT.After(startT) || endT.Sub(startT) > 7*24*time.Hour {
		return time.Time{}, time.Time{}, errLogQueryInvalid
	}
	return startT, endT, nil
}

func autoRangeStep(startT, endT time.Time) string {
	secs := int64(endT.Sub(startT).Seconds() / 240)
	if secs < 15 {
		secs = 15
	}
	return strconv.FormatInt(secs, 10) + "s"
}

func buildDiscoveryValues(start, end string, matches []string) url.Values {
	values := url.Values{}
	if strings.TrimSpace(start) != "" {
		values.Set("start", strings.TrimSpace(start))
	}
	if strings.TrimSpace(end) != "" {
		values.Set("end", strings.TrimSpace(end))
	}
	for _, m := range matches {
		if trimmed := strings.TrimSpace(m); trimmed != "" {
			values.Add(promMatchQueryParam, trimmed)
		}
	}
	return values
}

func extractStringSlice(raw any) []string {
	list := toInterfaceSlice(raw)
	out := make([]string, 0, len(list))
	for _, item := range list {
		if s, ok := item.(string); ok {
			out = append(out, s)
		}
	}
	return out
}

func toInterfaceSlice(v any) []interface{} {
	if list, ok := v.([]interface{}); ok {
		return list
	}
	return nil
}

func stringVal(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	return ""
}

func parseInt64Any(v any) int64 {
	switch val := v.(type) {
	case float64:
		return int64(val)
	case int64:
		return val
	case string:
		n, _ := strconv.ParseInt(val, 10, 64)
		return n
	default:
		return 0
	}
}

func parseFloat64Any(v any) float64 {
	switch val := v.(type) {
	case float64:
		return val
	case int64:
		return float64(val)
	case string:
		f, _ := strconv.ParseFloat(val, 64)
		return f
	default:
		return 0
	}
}

// QueryRangeDatasource handles PromQL range queries for charts.
func (h *ObservabilityHandler) QueryRangeDatasource(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 30*time.Second)
	defer cancel()
	c.Request = c.Request.WithContext(ctx)
	state, err := h.bindQueryRequest(c)
	if err != nil {
		queryFailure(c, err)
		return
	}
	id, err := queryPathID(c)
	if err != nil {
		queryFailure(c, err)
		return
	}
	source, err := state.source(id)
	if err != nil {
		queryFailure(c, err)
		return
	}
	var req QueryRangeRequest
	if c.Request.Method == http.MethodGet {
		err = c.ShouldBindQuery(&req)
	} else {
		err = c.ShouldBindJSON(&req)
	}
	if err != nil {
		queryFailure(c, ErrQueryIntent)
		return
	}
	result, err := state.datasource.QueryRangeContext(ctx, id, req, state.workspace.scope)
	if err != nil {
		if errors.Is(err, errLogQueryInvalid) {
			queryFailure(c, ErrQueryIntent)
			return
		}
		common.FailWithCode(c, http.StatusBadGateway, msgQueryUnavailable)
		return
	}
	if checkErr := state.checkSource(source); checkErr != nil {
		queryFailure(c, checkErr)
		return
	}
	common.Success(c, result)
}

// DatasourceLabels handles Prometheus label name discovery.
func (h *ObservabilityHandler) DatasourceLabels(c *gin.Context) {
	state, source, id, ok := h.resolvePromDiscoverySource(c)
	if !ok {
		return
	}
	labels, err := state.datasource.ListLabelsContext(c.Request.Context(), id, c.Query("start"), c.Query("end"), c.QueryArray(promMatchQueryParam), state.workspace.scope)
	if err != nil {
		common.FailWithCode(c, http.StatusBadGateway, msgQueryUnavailable)
		return
	}
	if checkErr := state.checkSource(source); checkErr != nil {
		queryFailure(c, checkErr)
		return
	}
	common.Success(c, gin.H{"labels": labels})
}

// DatasourceLabelValues handles Prometheus label values discovery.
func (h *ObservabilityHandler) DatasourceLabelValues(c *gin.Context) {
	state, source, id, ok := h.resolvePromDiscoverySource(c)
	if !ok {
		return
	}
	labelName := strings.TrimSpace(c.Query("label"))
	if labelName == "" {
		labelName = strings.TrimSpace(c.Query("name"))
	}
	if labelName == "" {
		queryFailure(c, ErrQueryIntent)
		return
	}
	values, err := state.datasource.ListLabelValuesContext(c.Request.Context(), id, labelName, c.Query("start"), c.Query("end"), c.QueryArray(promMatchQueryParam), state.workspace.scope)
	if err != nil {
		if errors.Is(err, errLogQueryInvalid) {
			queryFailure(c, ErrQueryIntent)
			return
		}
		common.FailWithCode(c, http.StatusBadGateway, msgQueryUnavailable)
		return
	}
	if checkErr := state.checkSource(source); checkErr != nil {
		queryFailure(c, checkErr)
		return
	}
	common.Success(c, gin.H{"label": labelName, "values": values})
}

// DatasourceSeries handles Prometheus series metadata discovery.
func (h *ObservabilityHandler) DatasourceSeries(c *gin.Context) {
	state, source, id, ok := h.resolvePromDiscoverySource(c)
	if !ok {
		return
	}
	matches := c.QueryArray(promMatchQueryParam)
	if len(matches) == 0 {
		if single := strings.TrimSpace(c.Query("match")); single != "" {
			matches = []string{single}
		}
	}
	series, err := state.datasource.ListSeriesContext(c.Request.Context(), id, matches, c.Query("start"), c.Query("end"), state.workspace.scope)
	if err != nil {
		common.FailWithCode(c, http.StatusBadGateway, msgQueryUnavailable)
		return
	}
	if checkErr := state.checkSource(source); checkErr != nil {
		queryFailure(c, checkErr)
		return
	}
	common.Success(c, gin.H{"series": series})
}

// TempoServices handles Tempo service name discovery.
func (h *ObservabilityHandler) TempoServices(c *gin.Context) {
	state, err := h.bindQueryRequest(c)
	if err != nil {
		queryFailure(c, err)
		return
	}
	id, err := queryPathID(c)
	if err != nil {
		queryFailure(c, err)
		return
	}
	source, err := state.source(id)
	if err != nil {
		queryFailure(c, err)
		return
	}
	if source.Type != sourceKindTempo {
		queryFailure(c, ErrQueryIntent)
		return
	}
	services, err := state.datasource.ListTempoServicesContext(c.Request.Context(), id, state.workspace.scope)
	if err != nil {
		common.FailWithCode(c, http.StatusBadGateway, msgQueryUnavailable)
		return
	}
	if checkErr := state.checkSource(source); checkErr != nil {
		queryFailure(c, checkErr)
		return
	}
	common.Success(c, gin.H{"services": services})
}

func (h *ObservabilityHandler) resolvePromDiscoverySource(c *gin.Context) (*queryRequestState, *PrometheusDatasource, uint64, bool) {
	state, err := h.bindQueryRequest(c)
	if err != nil {
		queryFailure(c, err)
		return nil, nil, 0, false
	}
	id, err := queryPathID(c)
	if err != nil {
		queryFailure(c, err)
		return nil, nil, 0, false
	}
	source, err := state.source(id)
	if err != nil {
		queryFailure(c, err)
		return nil, nil, 0, false
	}
	if source.Type != sourceKindPrometheus && source.Type != sourceKindVictoriaMetrics {
		queryFailure(c, ErrQueryIntent)
		return nil, nil, 0, false
	}
	return state, source, id, true
}
