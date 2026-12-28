package history

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	commandmodel "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	inspectionmodel "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	remotemodel "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"gorm.io/gorm"
)

const (
	defaultHistoryLimit    = 20
	maxHistoryLimit        = 100
	historyTenantHostWhere = "tenant_id = ? AND host_id = ?"
	historyOrderDesc       = "occurred_at DESC, id DESC"
)

// HostResolver authorizes a host inside the caller's tenant and DataScope.
type HostResolver interface {
	ResolveRemoteTarget(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*host.RemoteTarget, error)
}

// Service aggregates metadata-only operation history for one authorized host.
type Service struct {
	db    *gorm.DB
	hosts HostResolver
}

// NewService builds the unified host operation history service.
func NewService(db *gorm.DB, hosts HostResolver) *Service {
	return &Service{db: db, hosts: hosts}
}

func validCategory(category string) bool {
	switch category {
	case "", CategoryCommand, CategoryInspection, CategoryCollection, CategoryRemote:
		return true
	default:
		return false
	}
}

func (s *Service) commandHistoryItems(ctx context.Context, tenantID, hostID uint64, limit int) ([]sortableItem, error) {
	var rows []commandmodel.Execution
	if err := s.db.WithContext(ctx).
		Where(historyTenantHostWhere, tenantID, hostID).
		Order(historyOrderDesc).Limit(limit).Find(&rows).Error; err != nil {
		return nil, err
	}
	items := make([]sortableItem, 0, len(rows))
	for i := range rows {
		row := &rows[i]
		exitCode := row.ExitCode
		items = append(items, sortableItem{
			occurred: row.OccurredAt,
			sequence: row.ID,
			item: Item{
				ID:          fmt.Sprintf("command:%d", row.ID),
				Category:    CategoryCommand,
				Kind:        "command.execute",
				Operation:   "command.execute",
				Result:      row.Result,
				ErrorKey:    row.ErrorKey,
				Actor:       row.Actor,
				DurationMs:  row.DurationMs,
				OccurredAt:  row.OccurredAt.Format(time.RFC3339),
				ExitCode:    &exitCode,
				OutputBytes: row.OutputBytes,
				Truncated:   row.Truncated,
			},
		})
	}
	return items, nil
}

func (s *Service) inspectionHistoryItems(ctx context.Context, tenantID, hostID uint64, limit int) ([]sortableItem, error) {
	var rows []inspectionmodel.Run
	if err := s.db.WithContext(ctx).
		Where(historyTenantHostWhere, tenantID, hostID).
		Order(historyOrderDesc).Limit(limit).Find(&rows).Error; err != nil {
		return nil, err
	}
	items := make([]sortableItem, 0, len(rows))
	for i := range rows {
		row := &rows[i]
		items = append(items, sortableItem{
			occurred: row.OccurredAt,
			sequence: row.ID,
			item: Item{
				ID:              fmt.Sprintf("inspection:%d", row.ID),
				Category:        CategoryInspection,
				Kind:            "inspection.run",
				Operation:       "inspection.run",
				Result:          row.Result,
				ErrorKey:        row.ErrorKey,
				Actor:           row.Actor,
				DurationMs:      row.DurationMs,
				OccurredAt:      row.OccurredAt.Format(time.RFC3339),
				InspectionRunID: row.ID,
				OverallStatus:   row.OverallStatus,
				CheckCount:      row.CheckCount,
				PassCount:       row.PassCount,
				WarnCount:       row.WarnCount,
				FailCount:       row.FailCount,
				UnknownCount:    row.UnknownCount,
			},
		})
	}
	return items, nil
}

func (s *Service) collectionHistoryItems(ctx context.Context, tenantID, hostID uint64, limit int) ([]sortableItem, error) {
	var rows []host.CollectionRun
	if err := s.db.WithContext(ctx).
		Where(historyTenantHostWhere, tenantID, hostID).
		Order("collected_at DESC, id DESC").Limit(limit).Find(&rows).Error; err != nil {
		return nil, err
	}
	items := make([]sortableItem, 0, len(rows))
	for i := range rows {
		row := &rows[i]
		items = append(items, sortableItem{
			occurred: row.CollectedAt,
			sequence: row.ID,
			item: Item{
				ID:         fmt.Sprintf("collection:%d", row.ID),
				Category:   CategoryCollection,
				Kind:       "host.collect",
				Operation:  "host.collect",
				Result:     row.Status,
				ErrorKey:   row.ErrorKey,
				Actor:      row.Actor,
				DurationMs: row.DurationMs,
				OccurredAt: row.CollectedAt.Format(time.RFC3339),
			},
		})
	}
	return items, nil
}

func (s *Service) remoteHistoryItems(ctx context.Context, tenantID, hostID uint64, limit int) ([]sortableItem, error) {
	var rows []remotemodel.Event
	if err := s.db.WithContext(ctx).
		Where("tenant_id = ? AND host_id = ? AND (kind LIKE ? OR kind LIKE ? OR kind = ?)",
			tenantID, hostID, "webshell.%", "files.%", "security.host_key").
		Order(historyOrderDesc).Limit(limit).Find(&rows).Error; err != nil {
		return nil, err
	}
	items := make([]sortableItem, 0, len(rows))
	for i := range rows {
		row := &rows[i]
		items = append(items, sortableItem{
			occurred: row.OccurredAt,
			sequence: row.ID,
			item: Item{
				ID:         fmt.Sprintf("remote:%d", row.ID),
				Category:   CategoryRemote,
				Kind:       row.Kind,
				Operation:  row.Operation,
				Result:     row.Result,
				ErrorKey:   row.ErrorKey,
				Actor:      row.Actor,
				DurationMs: row.DurationMs,
				OccurredAt: row.OccurredAt.Format(time.RFC3339),
				Path:       row.Path,
				TargetPath: row.TargetPath,
				Bytes:      row.Bytes,
			},
		})
	}
	return items, nil
}

// List returns recent unified operation history for one authorized host.
func (s *Service) List(ctx context.Context, hostID uint64, category string, limit int, dataScope *common.DataScopeReq) (*ListResponse, error) {
	if s == nil || s.db == nil || s.hosts == nil {
		return nil, errors.New("business.cmdb.history.unavailable")
	}
	category, limit, err := normalizeHistoryListArgs(category, limit)
	if err != nil {
		return nil, err
	}
	if ctx == nil {
		ctx = context.Background()
	}
	target, err := s.hosts.ResolveRemoteTarget(ctx, hostID, dataScope)
	if err != nil {
		return nil, err
	}
	if target == nil || target.HostID == 0 {
		return nil, errors.New("business.cmdb.host.notFound")
	}
	items, err := s.loadHistoryItems(ctx, target.TenantID, target.HostID, category, limit)
	if err != nil {
		return nil, err
	}
	sortHistoryItems(items)
	if len(items) > limit {
		items = items[:limit]
	}
	result := make([]Item, 0, len(items))
	for _, entry := range items {
		result = append(result, entry.item)
	}
	return &ListResponse{Items: result}, nil
}

func normalizeHistoryListArgs(category string, limit int) (string, int, error) {
	category = strings.TrimSpace(category)
	if !validCategory(category) {
		return "", 0, ErrInvalidCategory
	}
	if limit <= 0 {
		limit = defaultHistoryLimit
	}
	if limit > maxHistoryLimit {
		limit = maxHistoryLimit
	}
	return category, limit, nil
}

func (s *Service) loadHistoryItems(ctx context.Context, tenantID, hostID uint64, category string, limit int) ([]sortableItem, error) {
	loaders := []struct {
		category string
		load     func() ([]sortableItem, error)
	}{
		{CategoryCommand, func() ([]sortableItem, error) { return s.commandHistoryItems(ctx, tenantID, hostID, limit) }},
		{CategoryInspection, func() ([]sortableItem, error) { return s.inspectionHistoryItems(ctx, tenantID, hostID, limit) }},
		{CategoryCollection, func() ([]sortableItem, error) { return s.collectionHistoryItems(ctx, tenantID, hostID, limit) }},
		{CategoryRemote, func() ([]sortableItem, error) { return s.remoteHistoryItems(ctx, tenantID, hostID, limit) }},
	}
	items := make([]sortableItem, 0, limit*2)
	for _, loader := range loaders {
		if category != "" && category != loader.category {
			continue
		}
		loaded, loadErr := loader.load()
		if loadErr != nil {
			return nil, loadErr
		}
		items = append(items, loaded...)
	}
	return items, nil
}

func sortHistoryItems(items []sortableItem) {
	sort.SliceStable(items, func(i, j int) bool {
		if items[i].occurred.Equal(items[j].occurred) {
			return items[i].item.ID > items[j].item.ID
		}
		return items[i].occurred.After(items[j].occurred)
	})
}
