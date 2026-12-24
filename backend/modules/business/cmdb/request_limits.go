package cmdb

import (
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/batch"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/schedule"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/script"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/requestlimits"
)

// RegisterRemoteRequestLimits declares the bounded Base request limits for the
// CMDB WebShell and file manager routes. Unregistered routes keep Base's
// 10 MiB body cap and 30-second context/connection defaults.
func RegisterRemoteRequestLimits(limits remoteaccess.Limits) error {
	normalized := limits.WithDefaults()
	shortTimeout := 60 * time.Second
	type declaration struct {
		method   string
		template string
		policy   requestlimits.Policy
	}
	declarations := []declaration{
		{
			method:   "POST",
			template: cmdbHostWebshellRoutePath,
			policy:   requestlimits.Policy{Timeout: shortTimeout},
		},
		{
			method:   "GET",
			template: cmdbHostWebshellAttachPath,
			policy:   requestlimits.Policy{Timeout: normalized.ShellMaxDuration + time.Minute},
		},
		{
			method:   "GET",
			template: cmdbHostRecordingsRoutePath,
			policy:   requestlimits.Policy{Timeout: shortTimeout},
		},
		{
			method:   "GET",
			template: cmdbHostRecordingDetailPath,
			policy:   requestlimits.Policy{Timeout: shortTimeout},
		},
		{
			method:   "GET",
			template: cmdbHostRecordingReplayPath,
			policy:   requestlimits.Policy{Timeout: shortTimeout},
		},
		{
			method:   "GET",
			template: cmdbRecordingPolicyPath,
			policy:   requestlimits.Policy{Timeout: 10 * time.Second},
		},
		{
			method:   "PUT",
			template: cmdbRecordingPolicyPath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
		{
			method:   "GET",
			template: cmdbHostFilesRoutePath,
			policy:   requestlimits.Policy{Timeout: shortTimeout},
		},
		{
			method:   "GET",
			template: cmdbHostFileDownloadPath,
			policy:   requestlimits.Policy{Timeout: normalized.FileTransferTimeout},
		},
		{
			method:   "POST",
			template: cmdbHostFileUploadPath,
			policy: requestlimits.Policy{
				MaxBodyBytes: normalized.MaxUploadBytes,
				Timeout:      normalized.FileTransferTimeout,
			},
		},
		{
			method:   "POST",
			template: cmdbHostFileDirsPath,
			policy:   requestlimits.Policy{Timeout: shortTimeout},
		},
		{
			method:   "POST",
			template: cmdbHostFileRenamePath,
			policy:   requestlimits.Policy{Timeout: shortTimeout},
		},
		{
			method:   "DELETE",
			template: cmdbHostFilesRoutePath,
			policy:   requestlimits.Policy{Timeout: shortTimeout},
		},
		{
			method:   "POST",
			template: cmdbHostCommandRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      normalized.CommandMaxDuration + 5*time.Second,
			},
		},
		{
			method:   "POST",
			template: cmdbHostInspectionRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      normalized.CommandMaxDuration + 5*time.Second,
			},
		},
		{
			method:   "GET",
			template: cmdbHostInspectionDetailPath,
			policy:   requestlimits.Policy{Timeout: shortTimeout},
		},
		{
			method:   "GET",
			template: cmdbHostHistoryRoutePath,
			policy:   requestlimits.Policy{Timeout: shortTimeout},
		},
		{
			method:   "POST",
			template: cmdbHostBatchCommandsPath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      batch.MaxRequestDuration,
			},
		},
		{
			method:   "POST",
			template: cmdbHostBatchInspectionsPath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      batch.MaxRequestDuration,
			},
		},
		{
			method:   "GET",
			template: cmdbScriptsRoutePath,
			policy:   requestlimits.Policy{Timeout: 10 * time.Second},
		},
		{
			method:   "GET",
			template: cmdbScriptDetailRoutePath,
			policy:   requestlimits.Policy{Timeout: 10 * time.Second},
		},
		{
			method:   "POST",
			template: cmdbScriptsRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
		{
			method:   "PUT",
			template: cmdbScriptDetailRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
		{
			method:   "DELETE",
			template: cmdbScriptDetailRoutePath,
			policy:   requestlimits.Policy{Timeout: 10 * time.Second},
		},
		{
			method:   "POST",
			template: cmdbHostScriptCommandRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      normalized.CommandMaxDuration + 5*time.Second,
			},
		},
		{
			method:   "POST",
			template: cmdbHostScriptInspectRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      script.MaxInspectionRequestDuration,
			},
		},
		{
			method:   "GET",
			template: cmdbSchedulesRoutePath,
			policy:   requestlimits.Policy{Timeout: 10 * time.Second},
		},
		{
			method:   "GET",
			template: cmdbScheduleDetailRoutePath,
			policy:   requestlimits.Policy{Timeout: 10 * time.Second},
		},
		{
			method:   "GET",
			template: cmdbScheduleRunsRoutePath,
			policy:   requestlimits.Policy{Timeout: 10 * time.Second},
		},
		{
			method:   "POST",
			template: cmdbSchedulePreviewRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
		{
			method:   "POST",
			template: cmdbSchedulesRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
		{
			method:   "PUT",
			template: cmdbScheduleDetailRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
		{
			method:   "PATCH",
			template: cmdbScheduleStateRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
		{
			method:   "DELETE",
			template: cmdbScheduleDetailRoutePath,
			policy:   requestlimits.Policy{Timeout: 10 * time.Second},
		},
		{
			method:   "POST",
			template: cmdbScheduleRunRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      schedule.MaxRunRequestDuration,
			},
		},
		{
			method:   "GET",
			template: cmdbAgentsRoutePath,
			policy:   requestlimits.Policy{Timeout: 10 * time.Second},
		},
		{
			method:   "GET",
			template: cmdbAgentDetailRoutePath,
			policy:   requestlimits.Policy{Timeout: 10 * time.Second},
		},
		{
			method:   "POST",
			template: cmdbAgentsRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
		{
			method:   "PUT",
			template: cmdbAgentDetailRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
		{
			method:   "PATCH",
			template: cmdbAgentStateRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
		{
			method:   "POST",
			template: cmdbAgentRotateRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
		{
			method:   "DELETE",
			template: cmdbAgentDetailRoutePath,
			policy:   requestlimits.Policy{Timeout: 10 * time.Second},
		},
		{
			method:   "POST",
			template: cmdbAgentReportRoutePath,
			policy: requestlimits.Policy{
				MaxBodyBytes: 64 << 10,
				Timeout:      10 * time.Second,
			},
		},
	}
	for _, item := range declarations {
		if err := requestlimits.Register(requestlimits.Route{
			Method:   item.method,
			Template: item.template,
		}, item.policy); err != nil {
			return err
		}
	}
	return nil
}
