package cmdb

import (
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared"
	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
)

const (
	cmdbHostDetailRoutePath         = "/api/v1/business/cmdb/hosts/:id"
	cmdbHostCollectionRunsRoutePath = "/api/v1/business/cmdb/hosts/:id/collection-runs"
	cmdbHostTrustKeyRoutePath       = "/api/v1/business/cmdb/hosts/:id/collect/trust-host-key"
	cmdbHostBatchLabelsRoutePath    = "/api/v1/business/cmdb/hosts/batch/labels"
	cmdbHostWebshellRoutePath       = "/api/v1/business/cmdb/hosts/:id/webshell/sessions"
	cmdbHostWebshellAttachPath      = "/api/v1/business/cmdb/hosts/:id/webshell/sessions/:sessionId/ws"
	cmdbHostRecordingsRoutePath     = "/api/v1/business/cmdb/hosts/:id/recordings"
	cmdbHostRecordingDetailPath     = "/api/v1/business/cmdb/hosts/:id/recordings/:recordingId"
	cmdbHostRecordingReplayPath     = "/api/v1/business/cmdb/hosts/:id/recordings/:recordingId/replay"
	cmdbRecordingPolicyPath         = "/api/v1/business/cmdb/recording/policy"
	cmdbHostFilesRoutePath          = "/api/v1/business/cmdb/hosts/:id/files"
	cmdbHostFileDownloadPath        = "/api/v1/business/cmdb/hosts/:id/files/download"
	cmdbHostFileUploadPath          = "/api/v1/business/cmdb/hosts/:id/files/upload"
	cmdbHostFileDirsPath            = "/api/v1/business/cmdb/hosts/:id/files/directories"
	cmdbHostFileRenamePath          = "/api/v1/business/cmdb/hosts/:id/files/rename"
	cmdbHostCommandRoutePath        = "/api/v1/business/cmdb/hosts/:id/commands"
	cmdbHostInspectionRoutePath     = "/api/v1/business/cmdb/hosts/:id/inspections"
	cmdbHostInspectionDetailPath    = "/api/v1/business/cmdb/hosts/:id/inspections/:runId"
	cmdbHostBatchCommandsPath       = "/api/v1/business/cmdb/hosts/batch/commands"
	cmdbHostBatchInspectionsPath    = "/api/v1/business/cmdb/hosts/batch/inspections"
	cmdbHostHistoryRoutePath        = "/api/v1/business/cmdb/hosts/:id/operations/history"
	cmdbScriptsRoutePath            = "/api/v1/business/cmdb/scripts"
	cmdbScriptDetailRoutePath       = "/api/v1/business/cmdb/scripts/:id"
	cmdbHostScriptCommandRoutePath  = "/api/v1/business/cmdb/hosts/:id/scripts/commands/:scriptId"
	cmdbHostScriptInspectRoutePath  = "/api/v1/business/cmdb/hosts/:id/scripts/inspections/:scriptId"
	cmdbSchedulesRoutePath          = "/api/v1/business/cmdb/schedules"
	cmdbSchedulePreviewRoutePath    = "/api/v1/business/cmdb/schedules/preview"
	cmdbScheduleDetailRoutePath     = "/api/v1/business/cmdb/schedules/:id"
	cmdbScheduleStateRoutePath      = "/api/v1/business/cmdb/schedules/:id/state"
	cmdbScheduleRunRoutePath        = "/api/v1/business/cmdb/schedules/:id/run"
	cmdbScheduleRunsRoutePath       = "/api/v1/business/cmdb/schedules/:id/runs"
	cmdbAgentsRoutePath             = "/api/v1/business/cmdb/agents"
	cmdbAgentDetailRoutePath        = "/api/v1/business/cmdb/agents/:id"
	cmdbAgentStateRoutePath         = "/api/v1/business/cmdb/agents/:id/state"
	cmdbAgentRotateRoutePath        = "/api/v1/business/cmdb/agents/:id/rotate"
	cmdbAgentReportRoutePath        = "/api/v1/business/cmdb/agent/report"
	cmdbGroupDetailRoutePath        = "/api/v1/business/cmdb/groups/:id"
)

// Register the existing CMDB keys. Base enforces business routes against the
// Gin route template and permissionroutes.Covers lets a :param policy segment
// cover only :param route segments, so a detail grant (GET /hosts/:id) never
// reaches a static sibling such as /hosts/export or /hosts/import-template.
// Detail reads use the seeded host/group detail keys.
func registerHostPermissionRoutes() error {
	return permissionroutes.Register("business:cmdb", []permissionroutes.Binding{
		{Permission: "business:cmdb:host:view", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/cmdb/hosts"},
		}},
		shared.DetailBinding("business:cmdb:host:detail", cmdbHostDetailRoutePath, cmdbHostCollectionRunsRoutePath),
		{Permission: "business:cmdb:host:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/cmdb/hosts"},
		}},
		{Permission: "business:cmdb:host:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: cmdbHostDetailRoutePath},
			{Method: "POST", Path: cmdbHostBatchLabelsRoutePath},
		}},
		{Permission: "business:cmdb:host:trust-key", Routes: []permissionroutes.Route{
			{Method: "POST", Path: cmdbHostTrustKeyRoutePath},
		}},
		{Permission: "business:cmdb:host:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: cmdbHostDetailRoutePath},
		}},
		{Permission: "business:cmdb:host:collect", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/cmdb/hosts/:id/collect"},
		}},
		{Permission: "business:cmdb:host:status", Routes: []permissionroutes.Route{
			{Method: "PATCH", Path: "/api/v1/business/cmdb/hosts/:id/status"},
			{Method: "PATCH", Path: "/api/v1/business/cmdb/hosts/:id/state"},
		}},
		{Permission: "business:cmdb:host:export", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/cmdb/hosts/export"},
		}},
		{Permission: "business:cmdb:host:import", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/cmdb/hosts/import-template"},
			{Method: "POST", Path: "/api/v1/business/cmdb/hosts/import/preview"},
			{Method: "POST", Path: "/api/v1/business/cmdb/hosts/import"},
		}},
		{Permission: "business:cmdb:host:webshell", Routes: []permissionroutes.Route{
			{Method: "POST", Path: cmdbHostWebshellRoutePath},
			{Method: "GET", Path: cmdbHostWebshellAttachPath},
		}},
		{Permission: "business:cmdb:host:recording", Routes: []permissionroutes.Route{
			{Method: "GET", Path: cmdbHostRecordingsRoutePath},
			{Method: "GET", Path: cmdbHostRecordingDetailPath},
			{Method: "GET", Path: cmdbHostRecordingReplayPath},
			{Method: "GET", Path: cmdbRecordingPolicyPath},
		}},
		{Permission: "business:cmdb:host:recording-config", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: cmdbRecordingPolicyPath},
		}},
		{Permission: "business:cmdb:host:file-read", Routes: []permissionroutes.Route{
			{Method: "GET", Path: cmdbHostFilesRoutePath},
			{Method: "GET", Path: cmdbHostFileDownloadPath},
		}},
		{Permission: "business:cmdb:host:file-write", Routes: []permissionroutes.Route{
			{Method: "POST", Path: cmdbHostFileUploadPath},
			{Method: "POST", Path: cmdbHostFileDirsPath},
			{Method: "POST", Path: cmdbHostFileRenamePath},
			{Method: "DELETE", Path: cmdbHostFilesRoutePath},
		}},
		{Permission: "business:cmdb:host:command-exec", Routes: []permissionroutes.Route{
			{Method: "POST", Path: cmdbHostCommandRoutePath},
			{Method: "POST", Path: cmdbHostBatchCommandsPath},
			{Method: "POST", Path: cmdbHostScriptCommandRoutePath},
		}},
		{Permission: "business:cmdb:host:inspect", Routes: []permissionroutes.Route{
			{Method: "POST", Path: cmdbHostInspectionRoutePath},
			{Method: "POST", Path: cmdbHostBatchInspectionsPath},
			{Method: "POST", Path: cmdbHostScriptInspectRoutePath},
		}},
		{Permission: "business:cmdb:script:view", Routes: []permissionroutes.Route{
			{Method: "GET", Path: cmdbScriptsRoutePath},
			{Method: "GET", Path: cmdbScriptDetailRoutePath},
		}},
		{Permission: "business:cmdb:script:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: cmdbScriptsRoutePath},
		}},
		{Permission: "business:cmdb:script:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: cmdbScriptDetailRoutePath},
		}},
		{Permission: "business:cmdb:script:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: cmdbScriptDetailRoutePath},
		}},
		{Permission: "business:cmdb:schedule:view", Routes: []permissionroutes.Route{
			{Method: "GET", Path: cmdbSchedulesRoutePath},
			{Method: "GET", Path: cmdbScheduleDetailRoutePath},
			{Method: "GET", Path: cmdbScheduleRunsRoutePath},
			{Method: "POST", Path: cmdbSchedulePreviewRoutePath},
		}},
		{Permission: "business:cmdb:schedule:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: cmdbSchedulesRoutePath},
		}},
		{Permission: "business:cmdb:schedule:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: cmdbScheduleDetailRoutePath},
			{Method: "PATCH", Path: cmdbScheduleStateRoutePath},
		}},
		{Permission: "business:cmdb:schedule:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: cmdbScheduleDetailRoutePath},
		}},
		{Permission: "business:cmdb:schedule:run", Routes: []permissionroutes.Route{
			{Method: "POST", Path: cmdbScheduleRunRoutePath},
		}},
		{Permission: "business:cmdb:agent:view", Routes: []permissionroutes.Route{
			{Method: "GET", Path: cmdbAgentsRoutePath},
			{Method: "GET", Path: cmdbAgentDetailRoutePath},
		}},
		{Permission: "business:cmdb:agent:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: cmdbAgentsRoutePath},
		}},
		{Permission: "business:cmdb:agent:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: cmdbAgentDetailRoutePath},
			{Method: "PATCH", Path: cmdbAgentStateRoutePath},
			{Method: "POST", Path: cmdbAgentRotateRoutePath},
		}},
		{Permission: "business:cmdb:agent:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: cmdbAgentDetailRoutePath},
		}},
		{Permission: "business:cmdb:host:history", Routes: []permissionroutes.Route{
			{Method: "GET", Path: cmdbHostInspectionDetailPath},
			{Method: "GET", Path: cmdbHostHistoryRoutePath},
		}},
		{Permission: "business:cmdb:group:view", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/cmdb/groups"},
		}},
		shared.DetailBinding("business:cmdb:group:detail", cmdbGroupDetailRoutePath, "/api/v1/business/cmdb/groups/:id/members"),
		{Permission: "business:cmdb:group:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/cmdb/groups"},
		}},
		{Permission: "business:cmdb:group:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: cmdbGroupDetailRoutePath},
		}},
		{Permission: "business:cmdb:group:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: cmdbGroupDetailRoutePath},
		}},
		{Permission: "business:cmdb:group:export", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/cmdb/groups/export"},
		}},
		{Permission: "business:cmdb:group:import", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/cmdb/groups/import-template"},
			{Method: "POST", Path: "/api/v1/business/cmdb/groups/import"},
		}},
		{Permission: "business:cmdb:label:view", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/cmdb/labels"},
			{Method: "GET", Path: "/api/v1/business/cmdb/labels/options"},
		}},
		{Permission: "business:cmdb:label:create", Routes: []permissionroutes.Route{
			{Method: "POST", Path: "/api/v1/business/cmdb/labels"},
		}},
		{Permission: "business:cmdb:label:update", Routes: []permissionroutes.Route{
			{Method: "PUT", Path: "/api/v1/business/cmdb/labels/:id"},
		}},
		{Permission: "business:cmdb:label:delete", Routes: []permissionroutes.Route{
			{Method: "DELETE", Path: "/api/v1/business/cmdb/labels/:id"},
		}},
		{Permission: "business:cmdb:label:export", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/cmdb/labels/export"},
		}},
		{Permission: "business:cmdb:label:import", Routes: []permissionroutes.Route{
			{Method: "GET", Path: "/api/v1/business/cmdb/labels/import-template"},
			{Method: "POST", Path: "/api/v1/business/cmdb/labels/import"},
		}},
	})
}
