package observability

import (
	"sync"

	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
	"github.com/gin-gonic/gin"
)

const (
	observabilityAPIPrefix          = "/api/v1/business/observability"
	obsRouteDatasources             = "/datasources"
	obsRouteDatasourceByID          = "/datasources/:id"
	obsRouteDatasourceQuery         = "/datasources/:id/query"
	obsRouteDatasourceQueryRange    = "/datasources/:id/query-range"
	obsRouteDatasourceLogs          = "/datasources/:id/logs"
	obsRouteDatasourceTraces        = "/datasources/:id/traces"
	obsRouteDatasourceQueryFields   = "/datasources/:id/query-fields"
	obsRouteQueryHistory            = "/query-history"
	obsRouteQueryHistoryByID        = "/query-history/:id"
	obsRouteSavedViews              = "/saved-views"
	obsRouteSavedViewByID           = "/saved-views/:id"
	obsRouteAlertRuleByID           = "/alert-rules/:id"
	obsRouteNotificationChannelByID = "/notification-channels/:id"
)

var auditRegistrationOnce sync.Once
var auditRegistrationErr error

// ProtectedQueryRoutes is the exact, code-owned adopted slice. GETs also
// protect result/correlation privacy, including deprecated expression URLs.
func ProtectedQueryRoutes() []auditpolicy.Route {
	routes := make([]auditpolicy.Route, 0, 30)
	for _, prefix := range []string{observabilityAPIPrefix, "/api/v1/observability"} {
		for _, item := range []auditpolicy.Route{
			{Method: "POST", Template: obsRouteDatasources}, {Method: "GET", Template: obsRouteDatasources},
			{Method: "GET", Template: obsRouteDatasourceByID}, {Method: "PUT", Template: obsRouteDatasourceByID},
			{Method: "DELETE", Template: obsRouteDatasourceByID}, {Method: "POST", Template: "/datasources/:id/test"},
			{Method: "POST", Template: obsRouteDatasourceQuery}, {Method: "POST", Template: obsRouteDatasourceQueryRange},
			{Method: "GET", Template: obsRouteDatasourceQueryRange}, {Method: "POST", Template: "/datasources/:id/query_range"},
			{Method: "GET", Template: "/datasources/:id/labels"}, {Method: "GET", Template: "/datasources/:id/label-values"},
			{Method: "GET", Template: "/datasources/:id/series"}, {Method: "GET", Template: "/datasources/:id/tempo/services"},
			{Method: "POST", Template: obsRouteDatasourceLogs},
			{Method: "POST", Template: obsRouteDatasourceTraces}, {Method: "GET", Template: obsRouteDatasourceQuery},
			{Method: "GET", Template: obsRouteDatasourceLogs}, {Method: "GET", Template: obsRouteDatasourceTraces},
			{Method: "GET", Template: "/datasources/:id/traces/:traceId"}, {Method: "GET", Template: obsRouteDatasourceQueryFields},
		} {
			item.Template = prefix + item.Template
			routes = append(routes, item)
		}
	}
	for _, item := range []auditpolicy.Route{
		{Method: "GET", Template: obsRouteQueryHistory}, {Method: "GET", Template: obsRouteQueryHistoryByID},
		{Method: "DELETE", Template: obsRouteQueryHistory}, {Method: "DELETE", Template: obsRouteQueryHistoryByID},
		{Method: "POST", Template: "/query-history/:id/restore"},
		{Method: "GET", Template: obsRouteSavedViews}, {Method: "GET", Template: obsRouteSavedViewByID},
		{Method: "POST", Template: obsRouteSavedViews}, {Method: "PUT", Template: obsRouteSavedViewByID},
		{Method: "DELETE", Template: obsRouteSavedViewByID}, {Method: "POST", Template: "/saved-views/:id/restore"},
	} {
		item.Template = observabilityAPIPrefix + item.Template
		routes = append(routes, item)
	}
	return routes
}

// IsProtectedQueryRoute reports whether the request targets a protected route.
func IsProtectedQueryRoute(c *gin.Context) bool {
	if c == nil || c.Request == nil {
		return false
	}
	for _, route := range ProtectedQueryRoutes() {
		if c.Request.Method == route.Method && c.FullPath() == route.Template {
			return true
		}
	}
	return false
}

// RegisterQueryPolicies installs the query audit and permission policies once.
func RegisterQueryPolicies() error {
	auditRegistrationOnce.Do(func() {
		auditRegistrationErr = auditpolicy.RegisterMetadataOnly(ProtectedQueryRoutes())
		if auditRegistrationErr != nil {
			return
		}
		var bindings []permissionroutes.Binding
		for _, item := range []struct {
			key    string
			routes []permissionroutes.Route
		}{
			{"metric_source:view", []permissionroutes.Route{
				{Method: "GET", Path: obsRouteDatasources}, {Method: "GET", Path: obsRouteDatasourceByID},
				{Method: "GET", Path: obsRouteDatasourceQueryFields}, {Method: "GET", Path: obsRouteDatasourceQuery},
				{Method: "POST", Path: obsRouteDatasourceQuery}, {Method: "POST", Path: obsRouteDatasourceQueryRange},
				{Method: "GET", Path: obsRouteDatasourceQueryRange}, {Method: "POST", Path: "/datasources/:id/query_range"},
				{Method: "GET", Path: "/datasources/:id/labels"}, {Method: "GET", Path: "/datasources/:id/label-values"},
				{Method: "GET", Path: "/datasources/:id/series"}, {Method: "POST", Path: "/datasources/:id/test"},
				{Method: "GET", Path: "/targets"}, {Method: "GET", Path: "/targets/http-sd"},
				{Method: "GET", Path: "/monitoring-targets/http-sd"},
			}},
			{"metric_source:create", []permissionroutes.Route{{Method: "POST", Path: obsRouteDatasources}, {Method: "POST", Path: "/targets"}}},
			{"metric_source:update", []permissionroutes.Route{
				{Method: "PUT", Path: obsRouteDatasourceByID},
				{Method: "POST", Path: "/targets/:id/probe"},
				{Method: "POST", Path: "/monitoring-targets/:id/probe"},
			}},
			{"metric_source:delete", []permissionroutes.Route{{Method: "DELETE", Path: obsRouteDatasourceByID}, {Method: "DELETE", Path: "/targets/:id"}}},
			{"alert_rule:view", []permissionroutes.Route{{Method: "GET", Path: "/alert-rules"}, {Method: "GET", Path: obsRouteAlertRuleByID}}},
			{"alert_rule:create", []permissionroutes.Route{{Method: "POST", Path: "/alert-rules"}}},
			{"alert_rule:update", []permissionroutes.Route{{Method: "PUT", Path: obsRouteAlertRuleByID}, {Method: "PATCH", Path: "/alert-rules/:id/toggle"}}},
			{"alert_rule:delete", []permissionroutes.Route{{Method: "DELETE", Path: obsRouteAlertRuleByID}}},
			{"alert_record:view", []permissionroutes.Route{{Method: "GET", Path: "/alert-events"}, {Method: "GET", Path: "/alert-events/:id"}}},
			{"alert_record:update", []permissionroutes.Route{
				{Method: "POST", Path: "/alert-events/:id/ack"},
				{Method: "POST", Path: "/alert-events/:id/silence"},
				{Method: "POST", Path: "/alert-events/:id/resolve"},
				{Method: "POST", Path: "/alert-events/:id/close"},
			}},
			{"notification:update", []permissionroutes.Route{{Method: "POST", Path: "/notification-channels"}, {Method: "GET", Path: "/notification-channels"}, {Method: "GET", Path: obsRouteNotificationChannelByID}, {Method: "PUT", Path: obsRouteNotificationChannelByID}, {Method: "DELETE", Path: obsRouteNotificationChannelByID}, {Method: "POST", Path: "/notification-channels/:id/test"}}},
			{"logs:view", []permissionroutes.Route{{Method: "POST", Path: obsRouteDatasourceLogs}, {Method: "GET", Path: obsRouteDatasourceLogs}, {Method: "GET", Path: obsRouteDatasourceQueryFields}}},
			{"traces:view", []permissionroutes.Route{{Method: "POST", Path: obsRouteDatasourceTraces}, {Method: "GET", Path: obsRouteDatasourceTraces}, {Method: "GET", Path: "/datasources/:id/traces/:traceId"}, {Method: "GET", Path: "/datasources/:id/tempo/services"}, {Method: "GET", Path: obsRouteDatasourceQueryFields}}},
			{"query-history:view", []permissionroutes.Route{{Method: "GET", Path: obsRouteQueryHistory}, {Method: "GET", Path: obsRouteQueryHistoryByID}}},
			{"query-history:delete", []permissionroutes.Route{{Method: "DELETE", Path: obsRouteQueryHistory}, {Method: "DELETE", Path: obsRouteQueryHistoryByID}}},
			{"query-history:restore", []permissionroutes.Route{{Method: "POST", Path: "/query-history/:id/restore"}}},
			{"saved-view:view", []permissionroutes.Route{{Method: "GET", Path: obsRouteSavedViews}, {Method: "GET", Path: obsRouteSavedViewByID}}},
			{"saved-view:create", []permissionroutes.Route{{Method: "POST", Path: obsRouteSavedViews}}},
			{"saved-view:update", []permissionroutes.Route{{Method: "PUT", Path: obsRouteSavedViewByID}}},
			{"saved-view:delete", []permissionroutes.Route{{Method: "DELETE", Path: obsRouteSavedViewByID}}},
			{"saved-view:restore", []permissionroutes.Route{{Method: "POST", Path: "/saved-views/:id/restore"}}},
		} {
			for i := range item.routes {
				item.routes[i].Path = observabilityAPIPrefix + item.routes[i].Path
			}
			bindings = append(bindings, permissionroutes.Binding{Permission: "business:observability:" + item.key, Routes: item.routes})
		}
		auditRegistrationErr = permissionroutes.Register("business:observability", bindings)
	})
	return auditRegistrationErr
}
