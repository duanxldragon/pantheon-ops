//nolint:revive // Dashboard service intentionally exposes a broad summary facade.
package platform

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/authsession"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/gorm"
)

const (
	summaryPeriodDays          = 7
	dynamicModuleTable         = "system_module_registration"
	dynamicModuleStatusActive  = 1
	authSecurityEventTableName = "system_auth_security_event"
	operationLogTableName      = "system_log_oper"
	condNotDeleted             = "deleted_at IS NULL"
)

type OrgGovernanceTask struct {
	TaskKey               string
	GovernanceScope       string
	GovernanceTag         string
	GovernanceAction      string
	GovernanceScopeLabel  string
	GovernanceTagLabel    string
	GovernanceActionLabel string
	DeptID                uint64
	DeptName              string
	PostName              string
	RelatedUserCount      int
}

// OrgGovernanceTaskLoader supplies the dashboard's org-governance task list.
// It takes the resolved tenant context so the list is confined to the caller's
// tenant in multi mode (contract §3.3); a nil/compat context means global.
type OrgGovernanceTaskLoader interface {
	ListOrgGovernanceTasks(ctx *tenant.Context) ([]OrgGovernanceTask, error)
}

type DashboardServiceOption func(*DashboardService)

type DashboardService struct {
	db                      *gorm.DB
	orgGovernanceTaskLoader OrgGovernanceTaskLoader
	// Scoper carries the per-request tenant context; the read side keeps its
	// own scopedTable whitelist because several dashboard tables have no
	// tenant dimension and must stay unscoped.
	tenant.Scoper
}

func (s *DashboardService) WithTenantContext(ctx *tenant.Context) *DashboardService {
	clone := *s
	clone.TenantCtx = ctx
	return &clone
}

func WithOrgGovernanceTaskLoader(loader OrgGovernanceTaskLoader) DashboardServiceOption {
	return func(s *DashboardService) {
		s.orgGovernanceTaskLoader = loader
	}
}

func NewDashboardService(db *gorm.DB, options ...DashboardServiceOption) *DashboardService {
	s := &DashboardService{db: db}
	for _, option := range options {
		option(s)
	}
	return s
}

func (s *DashboardService) GetSummary() (*SummaryResp, error) {
	return s.GetSummaryForCaller(context.Background(), contracts.DashboardSectionRequest{
		TenantCtx: s.TenantCtx,
	})
}

func (s *DashboardService) GetSummaryForCaller(ctx context.Context, caller contracts.DashboardSectionRequest) (*SummaryResp, error) {
	if s.db == nil {
		return nil, common.NewBadRequest("database.not_initialized")
	}

	now := time.Now()
	since := now.AddDate(0, 0, -summaryPeriodDays)
	todayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	// Read path stays read-only: inactive session sweeps run in pkg/maintenance.
	idleMinutes := authsession.LoadSessionIdleMinutes(s.db, authsession.DefaultSessionIdleMinutes)
	resp := &SummaryResp{
		PeriodDays: summaryPeriodDays,
	}

	hasI18nTable := s.db.Migrator().HasTable("system_i18n")
	hasDynamicModuleTable := s.db.Migrator().HasTable(dynamicModuleTable)
	hasSecurityEventTable := s.db.Migrator().HasTable(authSecurityEventTableName)
	if err := s.loadSummaryCounts(resp, summaryCountsParams{
		Now:                   now,
		Since:                 since,
		TodayStart:            todayStart,
		IdleMinutes:           idleMinutes,
		HasI18nTable:          hasI18nTable,
		HasDynamicModuleTable: hasDynamicModuleTable,
		HasSecurityEventTable: hasSecurityEventTable,
	}); err != nil {
		return nil, err
	}

	if err := s.loadLoginActivity(resp, since); err != nil {
		return nil, err
	}
	if err := s.loadOrgGovernanceTasks(resp); err != nil {
		return nil, err
	}
	if caller.TenantCtx == nil {
		caller.TenantCtx = s.TenantCtx
	}
	if sections, todos := contracts.LoadDashboardSections(ctx, caller); len(sections) > 0 || len(todos) > 0 {
		resp.BusinessSections = sections
		resp.BusinessTodos = todos
	}

	return resp, nil
}

func (s *DashboardService) loadLoginActivity(resp *SummaryResp, since time.Time) error {
	var lastSuccessfulLoginAt time.Time
	if err := s.scopedTable("system_log_login").
		Select("login_time").
		Where("status = ?", 1).
		Order("login_time desc").
		Limit(1).
		Scan(&lastSuccessfulLoginAt).Error; err != nil {
		return err
	}
	if !lastSuccessfulLoginAt.IsZero() {
		resp.LastSuccessfulLoginAt = lastSuccessfulLoginAt.Format(time.RFC3339)
	}

	type rawLoginRow struct {
		ID        uint64    `gorm:"column:id"`
		Username  string    `gorm:"column:username"`
		Ipaddr    string    `gorm:"column:ipaddr"`
		Browser   string    `gorm:"column:browser"`
		OS        string    `gorm:"column:os"`
		Status    int       `gorm:"column:status"`
		Msg       string    `gorm:"column:msg"`
		LoginTime time.Time `gorm:"column:login_time"`
	}
	var recentLoginsRaw []rawLoginRow
	if err := s.scopedTable("system_log_login").
		Select("id, username, ipaddr, browser, os, status, msg, login_time").
		Where("login_time >= ?", since).
		Order("login_time desc").
		Limit(20).
		Scan(&recentLoginsRaw).Error; err != nil {
		return err
	}
	resp.RecentLogins = make([]RecentLoginActivityResp, 0, len(recentLoginsRaw))
	for _, r := range recentLoginsRaw {
		resp.RecentLogins = append(resp.RecentLogins, RecentLoginActivityResp{
			ID:        r.ID,
			Username:  r.Username,
			Ipaddr:    r.Ipaddr,
			Browser:   r.Browser,
			OS:        r.OS,
			Status:    r.Status,
			Msg:       r.Msg,
			LoginTime: r.LoginTime.Format(time.RFC3339),
		})
	}
	return nil
}

func (s *DashboardService) loadOrgGovernanceTasks(resp *SummaryResp) error {
	if s.orgGovernanceTaskLoader == nil {
		return nil
	}
	tasks, err := s.orgGovernanceTaskLoader.ListOrgGovernanceTasks(s.TenantCtx)
	if err != nil {
		return err
	}
	resp.OrgGovernanceTaskCount = len(tasks)
	resp.OrgGovernanceTasks = make([]DashboardTodoResp, 0, len(tasks))
	for _, task := range tasks {
		resp.OrgGovernanceTasks = append(resp.OrgGovernanceTasks, buildDashboardTodo(task))
	}
	return nil
}

func buildDashboardTodo(task OrgGovernanceTask) DashboardTodoResp {
	return DashboardTodoResp{
		TaskKey:          task.TaskKey,
		Domain:           task.GovernanceScope,
		Issue:            task.GovernanceTag,
		Action:           task.GovernanceAction,
		ScopeLabel:       task.GovernanceScopeLabel,
		IssueLabel:       task.GovernanceTagLabel,
		ActionLabel:      task.GovernanceActionLabel,
		ResourceLabel:    dashboardTodoResourceLabel(task),
		RelatedUserCount: task.RelatedUserCount,
		RoutePath:        "/system/dept",
		RouteStateDeptID: task.DeptID,
	}
}

func dashboardTodoResourceLabel(task OrgGovernanceTask) string {
	if task.GovernanceScope != "post" || task.PostName == "" {
		return task.DeptName
	}
	if task.DeptName == "" {
		return task.PostName
	}
	return task.PostName + " / " + task.DeptName
}

type summaryCountJob struct {
	count func() (int64, error)
	apply func(int64)
}

type summaryCountsParams struct {
	Now                   time.Time
	Since                 time.Time
	TodayStart            time.Time
	IdleMinutes           int
	HasI18nTable          bool
	HasDynamicModuleTable bool
	HasSecurityEventTable bool
}

func (s *DashboardService) loadSummaryCounts(resp *SummaryResp, params summaryCountsParams) error {
	jobs := []summaryCountJob{
		{count: func() (int64, error) { return s.countTable("system_user", condNotDeleted) }, apply: func(value int64) { resp.TotalUsers = value }},
		{count: func() (int64, error) { return s.countTable("system_user", "deleted_at IS NULL AND status = ?", 1) }, apply: func(value int64) { resp.EnabledUsers = value }},
		{count: func() (int64, error) { return s.countTable("system_role", condNotDeleted) }, apply: func(value int64) { resp.TotalRoles = value }},
		{count: func() (int64, error) { return s.countTable("system_dept", "deleted_at IS NULL AND is_root = ?", 0) }, apply: func(value int64) { resp.TotalDepts = value }},
		{count: func() (int64, error) { return s.countTable("system_post", condNotDeleted) }, apply: func(value int64) { resp.TotalPosts = value }},
		{count: func() (int64, error) { return s.countTable("system_dict_type", condNotDeleted) }, apply: func(value int64) { resp.TotalDictTypes = value }},
		{count: func() (int64, error) { return s.countTable("system_setting", "") }, apply: func(value int64) { resp.TotalSettings = value }},
		{count: func() (int64, error) { return s.countTable("system_menu", "is_visible = ? AND type <> ?", 1, "F") }, apply: func(value int64) { resp.VisibleMenuCount = value }},
		{count: func() (int64, error) {
			return countQuery(authsession.ApplyActiveScope(
				s.scopedTable("system_user_session"), "", params.Now, params.IdleMinutes))
		}, apply: func(value int64) { resp.ActiveSessionCount = value }},
		{count: func() (int64, error) {
			return s.countTable("system_log_login", "status = ? AND login_time >= ?", 1, params.Since)
		}, apply: func(value int64) { resp.LoginSuccessCount = value }},
		{count: func() (int64, error) {
			return s.countTable("system_log_login", "status = ? AND login_time >= ?", 0, params.Since)
		}, apply: func(value int64) { resp.LoginFailureCount = value }},
		{count: func() (int64, error) {
			return s.countTable(operationLogTableName, "oper_time >= ?", params.TodayStart)
		}, apply: func(value int64) { resp.TodayOperationCount = value }},
	}

	if params.HasI18nTable {
		jobs = append(jobs, summaryCountJob{
			count: func() (int64, error) { return s.countTable("system_i18n", "") },
			apply: func(value int64) { resp.TotalI18nEntries = value },
		})
	}

	if params.HasDynamicModuleTable {
		jobs = append(jobs, summaryCountJob{
			count: func() (int64, error) {
				return s.countTable(dynamicModuleTable, "status = ?", dynamicModuleStatusActive)
			},
			apply: func(value int64) { resp.ActiveModuleCount = value },
		})
	}

	if params.HasSecurityEventTable {
		jobs = append(jobs,
			summaryCountJob{
				count: func() (int64, error) { return s.countTable(authSecurityEventTableName, "") },
				apply: func(value int64) { resp.TotalSecurityEventCount = value },
			},
			summaryCountJob{
				count: func() (int64, error) {
					return s.countTable(authSecurityEventTableName, "acknowledged_at IS NULL")
				},
				apply: func(value int64) { resp.PendingSecurityEventCount = value },
			},
		)
	}

	var wg sync.WaitGroup
	var mu sync.Mutex
	errs := make([]error, 0, len(jobs))

	for _, job := range jobs {
		wg.Add(1)
		go func(j summaryCountJob) {
			defer wg.Done()
			defer func() {
				if r := recover(); r != nil {
					mu.Lock()
					errs = append(errs, fmt.Errorf("dashboard query panic: %v", r))
					mu.Unlock()
				}
			}()
			count, err := j.count()
			if err != nil {
				mu.Lock()
				errs = append(errs, err)
				mu.Unlock()
				return
			}
			mu.Lock()
			j.apply(count)
			mu.Unlock()
		}(job)
	}
	wg.Wait()

	if len(errs) > 0 {
		return errs[0]
	}
	return nil
}

func (s *DashboardService) countTable(tableName, where string, args ...interface{}) (int64, error) {
	var count int64
	query := s.scopedTable(tableName)
	if where != "" {
		query = query.Where(where, args...)
	}
	if err := query.Count(&count).Error; err != nil {
		return 0, err
	}
	return count, nil
}

// tenantScopedTables is the set of tables that carry a tenant_id column
// (contract §2.3). The dashboard counts only for these tables are confined per
// tenant. The shared catalogues — system_menu, system_i18n and
// system_module_registration — have no tenant dimension and stay unscoped.
var tenantScopedTables = map[string]struct{}{
	"system_user":               {},
	"system_role":               {},
	"system_dept":               {},
	"system_post":               {},
	"system_dict_type":          {},
	"system_dict_item":          {},
	"system_setting":            {},
	"system_user_session":       {},
	"system_log_login":          {},
	"system_log_oper":           {},
	authSecurityEventTableName:  {},
	"system_auth_mfa_challenge": {},
	"system_user_role":          {},
	"system_role_menu":          {},
	"system_role_permission":    {},
	"system_role_data_scope":    {},
	"tenant_memberships":        {},
}

func (s *DashboardService) scopedTable(tableName string) *gorm.DB {
	q := s.db.Table(tableName)
	if _, ok := tenantScopedTables[tableName]; ok {
		q = q.Scopes(tenant.WithTenantScope(s.TenantCtx))
	}
	return q
}

func countQuery(q *gorm.DB) (int64, error) {
	var count int64
	if err := q.Count(&count).Error; err != nil {
		return 0, err
	}
	return count, nil
}
