package cmdb

import "github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"

// RegisterRemoteAuditRoutes declares the CMDB WebShell and file manager routes
// as metadata-only Base Audit routes. Upload accepts raw file bytes and other
// handlers accept structured requests; none of them may let the legacy audit
// middleware read or persist request bodies into system_log_oper.
func RegisterRemoteAuditRoutes() error {
	return auditpolicy.RegisterMetadataOnly([]auditpolicy.Route{
		{Method: "POST", Template: cmdbHostWebshellRoutePath},
		{Method: "GET", Template: cmdbHostWebshellAttachPath},
		{Method: "GET", Template: cmdbHostFilesRoutePath},
		{Method: "GET", Template: cmdbHostFileDownloadPath},
		{Method: "POST", Template: cmdbHostFileUploadPath},
		{Method: "POST", Template: cmdbHostFileDirsPath},
		{Method: "POST", Template: cmdbHostFileRenamePath},
		{Method: "DELETE", Template: cmdbHostFilesRoutePath},
		{Method: "POST", Template: cmdbHostCommandRoutePath},
		{Method: "POST", Template: cmdbHostInspectionRoutePath},
		{Method: "GET", Template: cmdbHostInspectionDetailPath},
		{Method: "GET", Template: cmdbHostHistoryRoutePath},
		{Method: "POST", Template: cmdbHostBatchCommandsPath},
		{Method: "POST", Template: cmdbHostBatchInspectionsPath},
		{Method: "GET", Template: cmdbScriptsRoutePath},
		{Method: "GET", Template: cmdbScriptDetailRoutePath},
		{Method: "POST", Template: cmdbScriptsRoutePath},
		{Method: "PUT", Template: cmdbScriptDetailRoutePath},
		{Method: "DELETE", Template: cmdbScriptDetailRoutePath},
		{Method: "POST", Template: cmdbHostScriptCommandRoutePath},
		{Method: "POST", Template: cmdbHostScriptInspectRoutePath},
		{Method: "GET", Template: cmdbSchedulesRoutePath},
		{Method: "POST", Template: cmdbSchedulePreviewRoutePath},
		{Method: "GET", Template: cmdbScheduleDetailRoutePath},
		{Method: "POST", Template: cmdbSchedulesRoutePath},
		{Method: "PUT", Template: cmdbScheduleDetailRoutePath},
		{Method: "DELETE", Template: cmdbScheduleDetailRoutePath},
		{Method: "PATCH", Template: cmdbScheduleStateRoutePath},
		{Method: "POST", Template: cmdbScheduleRunRoutePath},
		{Method: "GET", Template: cmdbScheduleRunsRoutePath},
		{Method: "GET", Template: cmdbAgentsRoutePath},
		{Method: "GET", Template: cmdbAgentDetailRoutePath},
		{Method: "POST", Template: cmdbAgentsRoutePath},
		{Method: "PUT", Template: cmdbAgentDetailRoutePath},
		{Method: "PATCH", Template: cmdbAgentStateRoutePath},
		{Method: "POST", Template: cmdbAgentRotateRoutePath},
		{Method: "DELETE", Template: cmdbAgentDetailRoutePath},
		{Method: "POST", Template: cmdbAgentReportRoutePath},
		{Method: "GET", Template: cmdbHostRecordingsRoutePath},
		{Method: "GET", Template: cmdbHostRecordingDetailPath},
		{Method: "GET", Template: cmdbHostRecordingReplayPath},
		{Method: "GET", Template: cmdbRecordingPolicyPath},
		{Method: "PUT", Template: cmdbRecordingPolicyPath},
	})
}
