package modulegovernance

import (
	"context"
	"errors"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const (
	msgPermissionDenied = "permission.denied"
	msgParamInvalid     = "common.param_invalid"
	msgRequestFailed    = "request.failed"
)

// PermissionChecker reports whether the current request holds one permission.
type PermissionChecker func(c *gin.Context, permission string) bool

// Handler exposes read and update routes for module governance.
type Handler struct {
	service     *Service
	permissions PermissionChecker
}

// NewHandler creates a Handler over the governance service.
func NewHandler(service *Service, checkers ...PermissionChecker) *Handler {
	checker := PermissionChecker(AllowsPermission)
	if len(checkers) > 0 && checkers[0] != nil {
		checker = checkers[0]
	}
	return &Handler{service: service, permissions: checker}
}

// RegisterRoutes mounts governance routes on the authenticated business group.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/modules", h.ListModules)
	r.PUT("/modules/:id/state", h.SetModuleState)
	r.GET("/integrations", h.ListIntegrations)
	r.PUT("/integrations/:id", h.SetIntegration)
	r.GET("/diagnostics", h.Diagnostics)
}

type setModuleStateRequest struct {
	DesiredState DesiredState `json:"desiredState"`
}

type setIntegrationRequest struct {
	Enabled bool `json:"enabled"`
}

type requestScope struct {
	TenantID uint64
	UserID   uint64
}

// AllowsPermission reports whether the current request's authenticated role
// set holds any Casbin API policy generated for the given business key.
func AllowsPermission(c *gin.Context, permissionKey string) bool {
	if c == nil || database.Enforcer == nil {
		return false
	}
	routes := permissionroutes.Lookup(permissionKey)
	if len(routes) == 0 {
		return false
	}
	roleKeys := common.GetRoleKeys(c)
	if len(roleKeys) == 0 {
		roleKeys = []string{"guest"}
	}
	tenantCtx := tenant.FromGin(c)
	for _, roleKey := range roleKeys {
		for _, subject := range tenant.CasbinDomainPolicySubjects(roleKey, tenantCtx) {
			for _, route := range routes {
				allowed, err := database.Enforcer.Enforce(subject, route.Path, route.Method)
				if err == nil && allowed {
					return true
				}
			}
		}
	}
	return false
}

func authorizeRequest(c *gin.Context) (requestScope, context.Context, bool) {
	if c == nil {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return requestScope{}, nil, false
	}
	tenantCtx := tenant.FromGin(c)
	actorID := common.GetUserID(c)
	if tenantCtx == nil || actorID == 0 || tenant.IsTenantScoped(tenantCtx) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return requestScope{}, nil, false
	}
	auditpolicy.SetMetadata(c, auditpolicy.SafeMetadata{TenantID: tenantCtx.TenantID, ActorID: actorID})
	return requestScope{
		TenantID: tenantCtx.TenantID,
		UserID:   actorID,
	}, tenantcontext.With(c.Request.Context(), tenantCtx), true
}

func (h *Handler) requirePermission(c *gin.Context, permission string) bool {
	if h == nil || h.permissions == nil || !h.permissions(c, permission) {
		common.Fail(c, common.CodeForbidden, msgPermissionDenied)
		return false
	}
	return true
}

// ListModules returns catalog, desired and runtime states.
func (h *Handler) ListModules(c *gin.Context) {
	common.SetAuditMetadata(c, "module_governance.modules.list", common.BusinessOther)
	if !h.requirePermission(c, permView) {
		return
	}
	_, reqCtx, ok := authorizeRequest(c)
	if !ok {
		return
	}
	items, err := h.service.ListModules(reqCtx)
	if err != nil {
		failGovernance(c, err)
		return
	}
	common.Success(c, items)
}

// SetModuleState persists a desired state after dependency validation.
func (h *Handler) SetModuleState(c *gin.Context) {
	common.SetAuditMetadata(c, "module_governance.module.state", common.BusinessUpdate)
	if !h.requirePermission(c, permModuleUpd) {
		return
	}
	scope, reqCtx, ok := authorizeRequest(c)
	if !ok {
		return
	}
	var req setModuleStateRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	moduleID := c.Param("id")
	beforeState := string(DesiredEnabled)
	if modules, listErr := h.service.ListModules(reqCtx); listErr == nil {
		for _, item := range modules {
			if item.ModuleID == moduleID {
				beforeState = string(item.DesiredState)
				break
			}
		}
	}
	state, err := h.service.SetDesiredState(reqCtx, moduleID, req.DesiredState, auditActor(c))
	entry := ChangeAuditRecord{
		TenantID:    scope.TenantID,
		TargetType:  "module",
		TargetID:    moduleID,
		Action:      "set_desired_state",
		BeforeState: beforeState,
		AfterState:  string(req.DesiredState),
		Actor:       auditActor(c),
		Result:      "success",
	}
	if err != nil {
		entry.Result = "failed"
		entry.ErrorMessage = governanceErrorKey(err)
		h.service.RecordChangeAudit(reqCtx, entry)
		failGovernance(c, err)
		return
	}
	h.service.RecordChangeAudit(reqCtx, entry)
	common.Success(c, state)
}

// ListIntegrations returns integration descriptors and effective switches.
func (h *Handler) ListIntegrations(c *gin.Context) {
	common.SetAuditMetadata(c, "module_governance.integrations.list", common.BusinessOther)
	if !h.requirePermission(c, permView) {
		return
	}
	_, reqCtx, ok := authorizeRequest(c)
	if !ok {
		return
	}
	items, err := h.service.ListIntegrations(reqCtx)
	if err != nil {
		failGovernance(c, err)
		return
	}
	common.Success(c, items)
}

// SetIntegration validates and persists one integration switch.
func (h *Handler) SetIntegration(c *gin.Context) {
	common.SetAuditMetadata(c, "module_governance.integration.update", common.BusinessUpdate)
	if !h.requirePermission(c, permIntegUpd) {
		return
	}
	scope, reqCtx, ok := authorizeRequest(c)
	if !ok {
		return
	}
	var req setIntegrationRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	integrationID := c.Param("id")
	beforeState := "unknown"
	if items, listErr := h.service.ListIntegrations(reqCtx); listErr == nil {
		for _, item := range items {
			if item.IntegrationID == integrationID {
				if item.Enabled {
					beforeState = "enabled"
				} else {
					beforeState = "disabled"
				}
				break
			}
		}
	}
	afterState := "disabled"
	if req.Enabled {
		afterState = "enabled"
	}
	cfg, err := h.service.SetIntegrationEnabled(reqCtx, integrationID, req.Enabled, auditActor(c))
	entry := ChangeAuditRecord{
		TenantID:    scope.TenantID,
		TargetType:  "integration",
		TargetID:    integrationID,
		Action:      "set_integration",
		BeforeState: beforeState,
		AfterState:  afterState,
		Actor:       auditActor(c),
		Result:      "success",
	}
	if err != nil {
		entry.Result = "failed"
		entry.ErrorMessage = governanceErrorKey(err)
		h.service.RecordChangeAudit(reqCtx, entry)
		failGovernance(c, err)
		return
	}
	h.service.RecordChangeAudit(reqCtx, entry)
	common.Success(c, cfg)
}

// Diagnostics returns read-only runtime diagnostics for visible modules.
func (h *Handler) Diagnostics(c *gin.Context) {
	common.SetAuditMetadata(c, "module_governance.diagnostics.view", common.BusinessOther)
	if !h.requirePermission(c, permDiagnose) {
		return
	}
	_, reqCtx, ok := authorizeRequest(c)
	if !ok {
		return
	}
	items, err := h.service.ListModules(reqCtx)
	if err != nil {
		failGovernance(c, err)
		return
	}
	common.Success(c, DiagnosticsResponse{
		Modules:         items,
		Plan:            h.service.PlanSnapshot(),
		PlanEntries:     h.service.BuildPlanEntries(items),
		BackgroundTasks: h.service.allTasks(),
	})
}

func auditActor(c *gin.Context) string {
	if c == nil {
		return ""
	}
	return strings.TrimSpace(c.GetString("username"))
}

func failGovernance(c *gin.Context, err error) {
	key := governanceErrorKey(err)
	code := common.CodeError
	switch key {
	case ErrKeyUnknownModule, ErrKeyInvalidIntegration:
		code = common.CodeNotFound
	case ErrKeyNotDisableable, ErrKeyIntegrationRequired, ErrKeyIntegrationPrereq, ErrKeyModuleDisabled:
		code = common.CodeForbidden
	case ErrKeyInvalidState, ErrKeyDependencyMissing, ErrKeyDependencyCycle, ErrKeyDependencyConflict, ErrKeyInvalidDependencyMode:
		code = common.CodeParamInvalid
	}
	common.Fail(c, code, key)
}

func governanceErrorKey(err error) string {
	if err == nil {
		return msgRequestFailed
	}
	var ve *ValidationError
	if errors.As(err, &ve) {
		return ve.Key
	}
	var ves ValidationErrors
	if errors.As(err, &ves) && len(ves) > 0 {
		return ves[0].Key
	}
	message := strings.TrimSpace(common.ErrMessage(err))
	if strings.HasPrefix(message, "business.") || strings.HasPrefix(message, "common.") || strings.HasPrefix(message, "permission.") {
		return message
	}
	return msgRequestFailed
}
