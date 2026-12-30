package observability

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts/businessauth"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

const (
	queryOutcomeUpstream  = "upstream"
	queryOutcomeCancelled = "cancelled"
)

// clamped bounds a non-negative ms duration to the uint32 range before storage.
func clamped(d int64) uint32 {
	if d < 0 {
		return 0
	}
	if d > math.MaxUint32 {
		return math.MaxUint32
	}
	return uint32(d)
}

type queryRequestState struct {
	c          *gin.Context
	input      businessauth.Input
	owner      QueryOwner
	datasource *DatasourceService
	workspace  *QueryWorkspaceService
}

func (h *ObservabilityHandler) bindQueryRequest(c *gin.Context) (*queryRequestState, error) {
	input, err := businessauth.FromGin(c)
	tc := tenant.FromGin(c)
	if err != nil || tc == nil || input.Identity.ActorID == 0 || input.Identity.ActorID != common.GetUserID(c) || input.ResourceTenantID != tc.TenantID || input.Resolution != *tc {
		return nil, ErrWorkspaceDenied
	}
	authorized, err := businessauth.Reauthorize(c, nil)
	if err != nil || authorized.DataScope == nil {
		return nil, ErrWorkspaceDenied
	}
	ds, err := h.datasourceService.WithTenantContext(tc)
	if err != nil {
		return nil, err
	}
	ds.db = ds.db.WithContext(c.Request.Context()).Session(&gorm.Session{Logger: logger.Default.LogMode(logger.Silent)})
	owner := QueryOwner{TenantID: tc.TenantID, ActorID: input.Identity.ActorID}
	workspace, err := NewQueryWorkspaceService(ds.db, owner, authorized.DataScope)
	if err != nil {
		return nil, err
	}
	state := &queryRequestState{c: c, input: input, owner: owner, datasource: ds, workspace: workspace}
	ds.checkpoint = state.checkSource
	auditpolicy.SetMetadata(c, auditpolicy.SafeMetadata{TenantID: owner.TenantID, ActorID: owner.ActorID, CatalogVersion: QueryCatalogVersion})
	return state, nil
}
func (s *queryRequestState) refresh() error {
	authorized, err := businessauth.Reauthorize(s.c, nil)
	if err != nil || authorized.DataScope == nil {
		return ErrWorkspaceDenied
	}
	s.workspace.scope = authorized.DataScope
	return nil
}
func sourceReadAction(kind string, id uint64) (businessauth.Action, error) {
	key, path := "", ""
	switch kind {
	case sourceKindPrometheus, sourceKindVictoriaMetrics:
		key = "metric_source:view"
		path = "/query"
	case "loki":
		key = "logs:view"
		path = "/logs"
	case sourceKindTempo:
		key = "traces:view"
		path = "/traces"
	default:
		return businessauth.Action{}, ErrQueryIntent
	}
	return businessauth.Action{Permission: "business:observability:" + key, Method: "GET", Path: observabilityAPIPrefix + "/datasources/" + strconv.FormatUint(id, 10) + path, RouteTemplate: observabilityAPIPrefix + "/datasources/:id" + path}, nil
}
func (s *queryRequestState) checkSource(record *PrometheusDatasource) error {
	if err := s.refresh(); err != nil {
		return err
	}
	if record == nil || record.TenantID != s.owner.TenantID {
		return ErrWorkspaceDenied
	}
	action, err := sourceReadAction(record.Type, record.ID)
	if err != nil {
		return err
	}
	authorized, err := businessauth.Reauthorize(s.c, &action)
	if err != nil || authorized.DataScope == nil {
		return ErrWorkspaceDenied
	}
	s.workspace.scope = authorized.DataScope
	var current PrometheusDatasource
	if err := s.datasource.db.Where("tenant_id = ?", s.owner.TenantID).Scopes(database.WithDataScope(authorized.DataScope)).First(&current, record.ID).Error; err != nil {
		return ErrWorkspaceDenied
	}
	if current.Revision != record.Revision || current.Type != record.Type {
		return ErrWorkspaceConflict
	}
	return nil
}
func queryFailure(c *gin.Context, err error) {
	status, key, outcome := http.StatusInternalServerError, "observability.workspace_unavailable", auditpolicy.OutcomeStorage
	switch {
	case errors.Is(err, ErrWorkspaceDenied), errors.Is(err, gorm.ErrRecordNotFound), errors.Is(err, businessauth.ErrDenied):
		status, key, outcome = http.StatusForbidden, "permission.denied", auditpolicy.OutcomeDenied
	case errors.Is(err, ErrQueryIntent):
		status, key, outcome = http.StatusBadRequest, "param.invalid", auditpolicy.OutcomeInvalid
	case errors.Is(err, ErrWorkspaceConflict):
		status, key, outcome = http.StatusConflict, "observability.workspace_conflict", auditpolicy.OutcomeConflict
	case errors.Is(err, ErrWorkspaceQuota), errors.Is(err, ErrQueryBusy):
		status, key, outcome = http.StatusTooManyRequests, err.Error(), auditpolicy.OutcomeDenied
	}
	auditpolicy.SetOutcome(c, outcome)
	common.FailWithCode(c, status, key)
}
func queryPathID(c *gin.Context) (uint64, error) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		return 0, ErrQueryIntent
	}
	return id, nil
}
func (s *queryRequestState) source(id uint64) (*PrometheusDatasource, error) {
	record, err := s.datasource.datasourceForTypeContext(s.c.Request.Context(), id, s.workspace.scope, sourceKindPrometheus, sourceKindVictoriaMetrics, "loki", sourceKindTempo)
	if err != nil {
		return nil, ErrWorkspaceDenied
	}
	if err := s.checkSource(record); err != nil {
		return nil, err
	}
	auditpolicy.SetMetadata(s.c, auditpolicy.SafeMetadata{TenantID: s.owner.TenantID, ActorID: s.owner.ActorID, DatasourceID: id, CatalogVersion: QueryCatalogVersion})
	return record, nil
}

// QueryFields returns the catalog field schema supported by a datasource.
func (h *ObservabilityHandler) QueryFields(c *gin.Context) {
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
	catalog, err := queryCatalog(source.Type)
	if err == nil {
		err = state.checkSource(source)
	}
	if err != nil {
		queryFailure(c, err)
		return
	}
	common.Success(c, catalog)
}

// DeprecatedQuery rejects legacy query calls that must be upgraded.
func (h *ObservabilityHandler) DeprecatedQuery(c *gin.Context) {
	if _, err := h.bindQueryRequest(c); err != nil {
		queryFailure(c, err)
		return
	}
	auditpolicy.SetOutcome(c, auditpolicy.OutcomeInvalid)
	common.FailWithCode(c, http.StatusUpgradeRequired, "observability.query_upgrade_required")
}

func isAllowedQueryPathForSource(fullPath, sourceType string) bool {
	if strings.HasSuffix(fullPath, "/query") {
		return sourceType == sourceKindPrometheus || sourceType == sourceKindVictoriaMetrics
	}
	if strings.HasSuffix(fullPath, "/logs") {
		return sourceType == "loki"
	}
	if strings.HasSuffix(fullPath, "/traces") {
		return sourceType == sourceKindTempo
	}
	return true
}

func (h *ObservabilityHandler) bindAndResolveQuerySource(c *gin.Context) (*queryRequestState, uint64, *PrometheusDatasource, error) {
	state, err := h.bindQueryRequest(c)
	if err != nil {
		return nil, 0, nil, err
	}
	id, err := queryPathID(c)
	if err != nil {
		return nil, 0, nil, err
	}
	source, err := state.source(id)
	if err != nil {
		return nil, 0, nil, err
	}
	// Prevent the metric/log/trace action from executing a different source kind.
	if !isAllowedQueryPathForSource(c.FullPath(), source.Type) {
		return nil, 0, nil, ErrQueryIntent
	}
	return state, id, source, nil
}

func classifyRunQueryOutcome(ctx context.Context, started time.Time, err error) (string, uint32) {
	outcome := queryStatusSuccess
	if err != nil {
		outcome = queryOutcomeUpstream
		if ctx.Err() != nil {
			outcome = queryOutcomeCancelled
		}
	}
	duration := time.Since(started).Milliseconds()
	if duration > 30000 {
		duration = 30000
	}
	return outcome, clamped(duration)
}

func buildRunQueryResponse(result map[string]interface{}, limit int, historyMode string, historyID uint64, storageErr error) gin.H {
	capQueryRows(result, limit)
	response := gin.H{"result": result, "historyUnavailable": storageErr != nil}
	if historyMode == "coalesced" && storageErr == nil {
		response["historyId"] = historyID
	}
	return response
}

// RunQuery executes a query against a datasource and records its workspace history.
func (h *ObservabilityHandler) RunQuery(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 30*time.Second)
	defer cancel()
	c.Request = c.Request.WithContext(ctx)
	state, id, source, err := h.bindAndResolveQuerySource(c)
	if err != nil {
		queryFailure(c, err)
		return
	}
	rawBody, readErr := io.ReadAll(io.LimitReader(c.Request.Body, 1<<20))
	if readErr != nil {
		queryFailure(c, ErrQueryIntent)
		return
	}
	if source.Type == sourceKindTempo && isDirectTempoFilterPayload(rawBody) {
		h.runDirectTempoSearch(ctx, c, state, id, source, rawBody)
		return
	}
	request, compiled, intent, limit, mode, err := decodeRunQuery(bytes.NewReader(rawBody), source.Type, time.Now().UTC())
	if err != nil {
		queryFailure(c, err)
		return
	}
	permit, err := AcquireQueryPermit(ctx, database.RDB, state.owner)
	if err != nil {
		queryFailure(c, err)
		return
	}
	defer func() { _ = permit.Release() }()
	if err := state.checkSource(source); err != nil {
		queryFailure(c, err)
		return
	}
	started := time.Now()
	var result map[string]interface{}
	switch source.Type {
	case sourceKindPrometheus, sourceKindVictoriaMetrics:
		result, err = state.datasource.QueryContext(ctx, id, compiled.Expression, state.workspace.scope)
	case "loki":
		result, err = state.datasource.QueryLogsContext(ctx, id, compiled.Expression, compiled.Start.Format(time.RFC3339Nano), compiled.End.Format(time.RFC3339Nano), limit, state.workspace.scope)
	case sourceKindTempo:
		result, err = state.datasource.SearchTracesContext(ctx, id, compiled.Expression, compiled.Start.Format(time.RFC3339Nano), compiled.End.Format(time.RFC3339Nano), limit, state.workspace.scope)
	}
	if releaseErr := state.checkSource(source); releaseErr != nil {
		queryFailure(c, releaseErr)
		return
	}
	outcome, durationMS := classifyRunQueryOutcome(ctx, started, err)
	history, storageErr := state.workspace.AppendHistory(ctx, HistoryInput{HistoryMode: request.HistoryMode, HistoryID: request.HistoryID, DatasourceID: id, SourceRevision: source.Revision, SourceKind: source.Type, Time: intent, Limit: limit, ResultMode: mode, Outcome: outcome, DurationMS: durationMS, Recipe: request.Recipe})
	// Every slow storage operation has a fresh response-release checkpoint too.
	if releaseErr := state.checkSource(source); releaseErr != nil {
		queryFailure(c, releaseErr)
		return
	}
	if err != nil {
		auditpolicy.SetOutcome(c, auditpolicy.OutcomeUpstream)
		common.FailWithCode(c, http.StatusBadGateway, msgQueryUnavailable)
		return
	}
	common.Success(c, buildRunQueryResponse(result, limit, request.HistoryMode, history.ID, storageErr))
}

func capStreamValues(row any, left int) int {
	stream, ok := row.(map[string]interface{})
	if !ok {
		return left
	}
	values, ok := stream["values"].([]interface{})
	if !ok {
		return left
	}
	n := len(values)
	if n > left {
		n = left
	}
	stream["values"] = values[:n]
	return left - n
}

func capDataResultRows(result map[string]interface{}, limit int) {
	data, ok := result["data"].(map[string]interface{})
	if !ok {
		return
	}
	rows, ok := data["result"].([]interface{})
	if !ok {
		return
	}
	if len(rows) > limit {
		rows = rows[:limit]
		data["result"] = rows
	}
	left := limit
	for _, row := range rows {
		left = capStreamValues(row, left)
	}
}

func capQueryRows(result map[string]interface{}, limit int) {
	capDataResultRows(result, limit)
	if rows, ok := result["traces"].([]interface{}); ok && len(rows) > limit {
		result["traces"] = rows[:limit]
	}
}

func isDirectTempoFilterPayload(raw []byte) bool {
	var probe map[string]json.RawMessage
	if err := json.Unmarshal(raw, &probe); err != nil {
		return false
	}
	if _, hasRecipe := probe["recipe"]; hasRecipe {
		return false
	}
	if _, hasRaw := probe["rawQuery"]; hasRaw {
		return false
	}
	_, hasTraceID := probe["traceId"]
	_, hasService := probe["service"]
	return hasTraceID || hasService
}

func (h *ObservabilityHandler) runDirectTempoSearch(ctx context.Context, c *gin.Context, state *queryRequestState, id uint64, source *PrometheusDatasource, rawBody []byte) {
	var req TraceSearchRequest
	if err := json.Unmarshal(rawBody, &req); err != nil {
		queryFailure(c, ErrQueryIntent)
		return
	}
	result, err := state.datasource.SearchTempoByFilterContext(ctx, id, req, state.workspace.scope)
	if err != nil {
		if errors.Is(err, errLogQueryInvalid) {
			queryFailure(c, ErrQueryIntent)
			return
		}
		auditpolicy.SetOutcome(c, auditpolicy.OutcomeUpstream)
		common.FailWithCode(c, http.StatusBadGateway, msgQueryUnavailable)
		return
	}
	if releaseErr := state.checkSource(source); releaseErr != nil {
		queryFailure(c, releaseErr)
		return
	}
	common.Success(c, gin.H{"result": result})
}

// QueryHistory reads the query history workspace list.
func (h *ObservabilityHandler) QueryHistory(c *gin.Context) { h.readWorkspace(c, false) }

// SavedViews reads the saved-view workspace list.
func (h *ObservabilityHandler) SavedViews(c *gin.Context) { h.readWorkspace(c, true) }
func optionalQueryPathID(c *gin.Context) (uint64, error) {
	if c.Param("id") == "" {
		return 0, nil
	}
	return queryPathID(c)
}

func decodeAndCompileStoredRecipe(raw []byte, sourceType string) (QueryRecipe, error) {
	recipe, err := DecodeQueryRecipe(bytes.NewReader(raw))
	if err != nil {
		return QueryRecipe{}, err
	}
	if _, err := CompileQueryRecipe(recipe, sourceType, time.Now().UTC()); err != nil {
		return QueryRecipe{}, err
	}
	return recipe, nil
}

func readWorkspaceViews(ctx context.Context, state *queryRequestState, id uint64, page, size int, sources map[uint64]*PrometheusDatasource) ([]SavedViewDTO, int64, error) {
	rows, total, err := state.workspace.Views(ctx, id, page, size)
	if err != nil {
		return []SavedViewDTO{}, total, err
	}
	dtos := make([]SavedViewDTO, 0, len(rows))
	for _, row := range rows {
		source, err := state.source(row.DatasourceID)
		if err != nil {
			return nil, 0, err
		}
		sources[source.ID] = source
		recipe, err := decodeAndCompileStoredRecipe(row.Recipe, source.Type)
		if err != nil {
			return nil, 0, err
		}
		dtos = append(dtos, SavedViewDTO{ID: row.ID, DatasourceID: row.DatasourceID, Revision: row.Revision, Recipe: recipe, UpdatedAt: row.UpdatedAt})
	}
	return dtos, total, nil
}

func buildHistoryDTO(row QueryHistory, sourceType string) (HistoryDTO, error) {
	dto := HistoryDTO{
		ID:                    row.ID,
		DatasourceID:          row.DatasourceID,
		SourceKind:            row.SourceKind,
		Limit:                 row.Limit,
		ResultMode:            row.ResultMode,
		Outcome:               row.Outcome,
		DurationMS:            row.DurationMS,
		CreatedAt:             row.CreatedAt,
		ExpressionUnavailable: len(row.Recipe) == 0,
	}
	if json.Unmarshal(row.Time, &dto.Time) != nil {
		return HistoryDTO{}, ErrQueryIntent
	}
	if _, _, err := queryTimeBounds(dto.Time, time.Now().UTC()); err != nil {
		return HistoryDTO{}, err
	}
	if len(row.Recipe) > 0 {
		recipe, err := decodeAndCompileStoredRecipe(row.Recipe, sourceType)
		if err != nil {
			return HistoryDTO{}, err
		}
		dto.Recipe = &recipe
	}
	return dto, nil
}

func readWorkspaceHistory(ctx context.Context, state *queryRequestState, id uint64, page, size int, sources map[uint64]*PrometheusDatasource) ([]HistoryDTO, int64, error) {
	rows, total, err := state.workspace.History(ctx, id, page, size)
	if err != nil {
		return []HistoryDTO{}, total, err
	}
	dtos := make([]HistoryDTO, 0, len(rows))
	for _, row := range rows {
		source, err := state.source(row.DatasourceID)
		if err != nil {
			return nil, 0, err
		}
		sources[source.ID] = source
		dto, err := buildHistoryDTO(row, source.Type)
		if err != nil {
			return nil, 0, err
		}
		dtos = append(dtos, dto)
	}
	return dtos, total, nil
}

func verifyWorkspaceSources(state *queryRequestState, sources map[uint64]*PrometheusDatasource) error {
	if err := state.refresh(); err != nil {
		return err
	}
	for _, source := range sources {
		if err := state.checkSource(source); err != nil {
			return err
		}
	}
	return nil
}

func (h *ObservabilityHandler) readWorkspace(c *gin.Context, view bool) {
	state, err := h.bindQueryRequest(c)
	if err != nil {
		queryFailure(c, err)
		return
	}
	if c.Request.Method == http.MethodPost && c.Request.ContentLength != 0 {
		var empty struct{}
		if err := strictQueryJSON(c.Request.Body, &empty); err != nil {
			queryFailure(c, err)
			return
		}
	}
	id, err := optionalQueryPathID(c)
	if err != nil {
		queryFailure(c, err)
		return
	}
	page, _ := strconv.Atoi(c.Query("page"))
	size, _ := strconv.Atoi(c.Query("pageSize"))
	var items any
	var total int64
	sources := map[uint64]*PrometheusDatasource{}
	if view {
		items, total, err = readWorkspaceViews(c.Request.Context(), state, id, page, size, sources)
	} else {
		items, total, err = readWorkspaceHistory(c.Request.Context(), state, id, page, size, sources)
	}
	if err == nil {
		err = verifyWorkspaceSources(state, sources)
	}
	if err != nil {
		queryFailure(c, err)
		return
	}
	// Restore deliberately returns intent only; it never touches the provider.
	common.Success(c, gin.H{"items": items, "total": total, "catalogVersion": QueryCatalogVersion})
}

// SaveView persists a query as a saved view.
func (h *ObservabilityHandler) SaveView(c *gin.Context) {
	if c.Param("id") != "" {
		common.SetAuditMetadata(c, "observability.saved_view.audit.update", common.BusinessUpdate)
	} else {
		common.SetAuditMetadata(c, "observability.saved_view.audit.create", common.BusinessInsert)
	}
	state, err := h.bindQueryRequest(c)
	if err != nil {
		queryFailure(c, err)
		return
	}
	var request SaveViewRequest
	if err := strictQueryJSON(c.Request.Body, &request); err != nil {
		queryFailure(c, err)
		return
	}
	var id uint64
	if c.Param("id") != "" {
		id, err = queryPathID(c)
		if err != nil {
			queryFailure(c, err)
			return
		}
	}
	if request.DatasourceID == 0 || (id == 0 && request.ExpectedRevision != 0) || (id != 0 && request.ExpectedRevision == 0) {
		queryFailure(c, ErrQueryIntent)
		return
	}
	source, err := state.source(request.DatasourceID)
	if err != nil {
		queryFailure(c, err)
		return
	}
	row, err := state.workspace.Save(c.Request.Context(), source.ID, id, request.ExpectedRevision, request.Recipe)
	if err == nil {
		err = state.checkSource(source)
	}
	if err != nil {
		queryFailure(c, err)
		return
	}
	recipe, err := DecodeQueryRecipe(bytes.NewReader(row.Recipe))
	if err != nil {
		queryFailure(c, err)
		return
	}
	auditpolicy.SetMetadata(c, auditpolicy.SafeMetadata{TenantID: state.owner.TenantID, ActorID: state.owner.ActorID, DatasourceID: source.ID, ViewID: row.ID, CatalogVersion: QueryCatalogVersion})
	common.Success(c, SavedViewDTO{ID: row.ID, DatasourceID: row.DatasourceID, Revision: row.Revision, Recipe: recipe, UpdatedAt: row.UpdatedAt})
}

// DeleteHistory removes a query history entry.
func (h *ObservabilityHandler) DeleteHistory(c *gin.Context) {
	common.SetAuditMetadata(c, "observability.query_history.audit.delete", common.BusinessDelete)
	h.deleteWorkspace(c, false)
}

// DeleteView removes a saved view.
func (h *ObservabilityHandler) DeleteView(c *gin.Context) {
	common.SetAuditMetadata(c, "observability.saved_view.audit.delete", common.BusinessDelete)
	h.deleteWorkspace(c, true)
}
func (h *ObservabilityHandler) deleteWorkspace(c *gin.Context, view bool) {
	state, err := h.bindQueryRequest(c)
	if err != nil {
		queryFailure(c, err)
		return
	}
	var id uint64
	if c.Param("id") != "" {
		id, err = queryPathID(c)
		if err != nil {
			queryFailure(c, err)
			return
		}
	}
	err = state.workspace.Delete(c.Request.Context(), view, id)
	if err == nil {
		err = state.refresh()
	}
	if err != nil {
		queryFailure(c, err)
		return
	}
	common.Success(c, gin.H{"deleted": true})
}
