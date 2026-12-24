package modulegovernance

import (
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
	"github.com/duanxldragon/pantheon-base/backend/pkg/requestlimits"
)

const (
	modulesRoutePath      = "/api/v1/business/module-governance/modules"
	moduleStateRoutePath  = "/api/v1/business/module-governance/modules/:id/state"
	integrationsRoutePath = "/api/v1/business/module-governance/integrations"
	integrationRoutePath  = "/api/v1/business/module-governance/integrations/:id"
	diagnosticsRoutePath  = "/api/v1/business/module-governance/diagnostics"

	permView      = "business:module-governance:view"
	permModuleUpd = "business:module-governance:module:update"
	permIntegUpd  = "business:module-governance:integration:update"
	permDiagnose  = "business:module-governance:diagnose:view"
)

// RegisterPermissionRoutes binds governance API routes to action permissions.
func RegisterPermissionRoutes() error {
	return permissionroutes.Register("business:module-governance", []permissionroutes.Binding{
		{Permission: permView, Routes: []permissionroutes.Route{
			{Method: "GET", Path: modulesRoutePath},
			{Method: "GET", Path: integrationsRoutePath},
		}},
		{Permission: permModuleUpd, Routes: []permissionroutes.Route{
			{Method: "PUT", Path: moduleStateRoutePath},
		}},
		{Permission: permIntegUpd, Routes: []permissionroutes.Route{
			{Method: "PUT", Path: integrationRoutePath},
		}},
		{Permission: permDiagnose, Routes: []permissionroutes.Route{
			{Method: "GET", Path: diagnosticsRoutePath},
		}},
	})
}

// RegisterAuditRoutes declares governance routes as metadata-only Base Audit
// routes so request bodies are never persisted by the audit middleware.
func RegisterAuditRoutes() error {
	return auditpolicy.RegisterMetadataOnly([]auditpolicy.Route{
		{Method: "GET", Template: modulesRoutePath},
		{Method: "PUT", Template: moduleStateRoutePath},
		{Method: "GET", Template: integrationsRoutePath},
		{Method: "PUT", Template: integrationRoutePath},
		{Method: "GET", Template: diagnosticsRoutePath},
	})
}

// RegisterRequestLimits bounds governance route bodies and durations.
func RegisterRequestLimits() error {
	const shortTimeout = 10 * time.Second
	declarations := []struct {
		method   string
		template string
		policy   requestlimits.Policy
	}{
		{"GET", modulesRoutePath, requestlimits.Policy{Timeout: shortTimeout}},
		{"PUT", moduleStateRoutePath, requestlimits.Policy{MaxBodyBytes: 64 << 10, Timeout: shortTimeout}},
		{"GET", integrationsRoutePath, requestlimits.Policy{Timeout: shortTimeout}},
		{"PUT", integrationRoutePath, requestlimits.Policy{MaxBodyBytes: 64 << 10, Timeout: shortTimeout}},
		{"GET", diagnosticsRoutePath, requestlimits.Policy{Timeout: shortTimeout}},
	}
	for _, item := range declarations {
		if err := requestlimits.Register(requestlimits.Route{Method: item.method, Template: item.template}, item.policy); err != nil {
			return err
		}
	}
	return nil
}
