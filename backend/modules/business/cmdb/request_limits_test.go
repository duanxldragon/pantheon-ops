package cmdb

import (
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/agent"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/batch"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/filemanager"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/history"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/recording"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/schedule"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/script"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/webshell"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/requestlimits"

	"github.com/gin-gonic/gin"
)

func TestRemoteRequestLimitsMatchRegisteredRoutes(t *testing.T) {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	group := engine.Group("/api/v1/business/cmdb")
	host.NewHostHandler(nil).RegisterRoutes(group)
	webshell.NewHandler(nil).RegisterRoutes(group)
	filemanager.NewHandler(nil).RegisterRoutes(group)
	command.NewHandler(nil).RegisterRoutes(group)
	inspection.NewHandler(nil).RegisterRoutes(group)
	history.NewHandler(nil).RegisterRoutes(group)
	batch.NewHandler(nil).RegisterRoutes(group)
	script.NewHandler(nil).RegisterRoutes(group)
	schedule.NewHandler(nil).RegisterRoutes(group)
	agent.NewHandler(nil).RegisterRoutes(group)
	agent.NewHandler(nil).RegisterReportRoute(engine.Group("/api/v1"))
	recording.NewHandler(nil).RegisterRoutes(group)

	limits := remoteaccess.DefaultLimits()
	if err := RegisterRemoteRequestLimits(limits); err != nil {
		t.Fatalf("register remote request limits: %v", err)
	}
	if err := requestlimits.ValidateRoutes(engine.Routes()); err != nil {
		t.Fatalf("remote request limit declarations must match real routes: %v", err)
	}
	snapshot := requestlimits.Snapshot()
	assertHostRemoteRequestLimits(t, snapshot, limits)
	assertBatchRequestLimits(t, snapshot)
	assertScriptRequestLimits(t, snapshot, limits)
	assertScheduleRequestLimits(t, snapshot)
	assertAgentRequestLimits(t, snapshot)
}

func assertHostRemoteRequestLimits(t *testing.T, snapshot map[requestlimits.Route]requestlimits.Policy, limits remoteaccess.Limits) {
	t.Helper()
	upload := snapshot[requestlimits.Route{Method: "POST", Template: cmdbHostFileUploadPath}]
	if upload.MaxBodyBytes != limits.MaxUploadBytes || upload.Timeout != limits.FileTransferTimeout {
		t.Fatalf("unexpected upload policy: %+v", upload)
	}
	ws := snapshot[requestlimits.Route{Method: "GET", Template: cmdbHostWebshellAttachPath}]
	if ws.Timeout < limits.ShellMaxDuration {
		t.Fatalf("websocket route timeout must cover max shell duration: %+v", ws)
	}
	download := snapshot[requestlimits.Route{Method: "GET", Template: cmdbHostFileDownloadPath}]
	if download.Timeout != limits.FileTransferTimeout || download.MaxBodyBytes != 0 {
		t.Fatalf("unexpected download policy: %+v", download)
	}
	commandPolicy := snapshot[requestlimits.Route{Method: "POST", Template: cmdbHostCommandRoutePath}]
	if commandPolicy.MaxBodyBytes != 64<<10 || commandPolicy.Timeout < limits.CommandMaxDuration {
		t.Fatalf("unexpected command policy: %+v", commandPolicy)
	}
	inspectionPolicy := snapshot[requestlimits.Route{Method: "POST", Template: cmdbHostInspectionRoutePath}]
	if inspectionPolicy.MaxBodyBytes != 64<<10 || inspectionPolicy.Timeout < limits.CommandMaxDuration {
		t.Fatalf("unexpected inspection policy: %+v", inspectionPolicy)
	}
	historyPolicy := snapshot[requestlimits.Route{Method: "GET", Template: cmdbHostHistoryRoutePath}]
	if historyPolicy.Timeout <= 0 {
		t.Fatalf("unexpected history policy: %+v", historyPolicy)
	}
}

func assertBatchRequestLimits(t *testing.T, snapshot map[requestlimits.Route]requestlimits.Policy) {
	t.Helper()
	for _, path := range []string{cmdbHostBatchCommandsPath, cmdbHostBatchInspectionsPath} {
		policy := snapshot[requestlimits.Route{Method: "POST", Template: path}]
		if policy.MaxBodyBytes != 64<<10 || policy.Timeout != batch.MaxRequestDuration {
			t.Fatalf("unexpected batch policy for %s: %+v", path, policy)
		}
	}
}

func assertScriptRequestLimits(t *testing.T, snapshot map[requestlimits.Route]requestlimits.Policy, limits remoteaccess.Limits) {
	t.Helper()
	for _, route := range []requestlimits.Route{
		{Method: "GET", Template: cmdbScriptsRoutePath},
		{Method: "GET", Template: cmdbScriptDetailRoutePath},
		{Method: "POST", Template: cmdbScriptsRoutePath},
		{Method: "PUT", Template: cmdbScriptDetailRoutePath},
		{Method: "DELETE", Template: cmdbScriptDetailRoutePath},
	} {
		policy := snapshot[route]
		if policy.Timeout <= 0 || policy.Timeout > 10*time.Second {
			t.Fatalf("unexpected script marketplace policy for %+v: %+v", route, policy)
		}
		if route.Method != "GET" && route.Method != "DELETE" && policy.MaxBodyBytes != 64<<10 {
			t.Fatalf("script request body cap mismatch for %+v: %+v", route, policy)
		}
	}
	if policy := snapshot[requestlimits.Route{Method: "POST", Template: cmdbHostScriptCommandRoutePath}]; policy.MaxBodyBytes != 64<<10 || policy.Timeout < limits.CommandMaxDuration {
		t.Fatalf("unexpected script command policy: %+v", policy)
	}
	if policy := snapshot[requestlimits.Route{Method: "POST", Template: cmdbHostScriptInspectRoutePath}]; policy.MaxBodyBytes != 64<<10 || policy.Timeout != script.MaxInspectionRequestDuration {
		t.Fatalf("unexpected script inspection policy: %+v", policy)
	}
}

func assertScheduleRequestLimits(t *testing.T, snapshot map[requestlimits.Route]requestlimits.Policy) {
	t.Helper()
	for _, route := range []requestlimits.Route{
		{Method: "GET", Template: cmdbSchedulesRoutePath},
		{Method: "GET", Template: cmdbScheduleDetailRoutePath},
		{Method: "GET", Template: cmdbScheduleRunsRoutePath},
		{Method: "DELETE", Template: cmdbScheduleDetailRoutePath},
	} {
		policy := snapshot[route]
		if policy.Timeout <= 0 || policy.Timeout > 10*time.Second {
			t.Fatalf("unexpected schedule read policy for %+v: %+v", route, policy)
		}
	}
	for _, route := range []requestlimits.Route{
		{Method: "POST", Template: cmdbSchedulePreviewRoutePath},
		{Method: "POST", Template: cmdbSchedulesRoutePath},
		{Method: "PUT", Template: cmdbScheduleDetailRoutePath},
		{Method: "PATCH", Template: cmdbScheduleStateRoutePath},
	} {
		policy := snapshot[route]
		if policy.MaxBodyBytes != 64<<10 || policy.Timeout <= 0 || policy.Timeout > 10*time.Second {
			t.Fatalf("unexpected schedule write policy for %+v: %+v", route, policy)
		}
	}
	if policy := snapshot[requestlimits.Route{Method: "POST", Template: cmdbScheduleRunRoutePath}]; policy.MaxBodyBytes != 64<<10 || policy.Timeout < schedule.MaxRunRequestDuration {
		t.Fatalf("unexpected schedule run policy: %+v", policy)
	}
}

func assertAgentRequestLimits(t *testing.T, snapshot map[requestlimits.Route]requestlimits.Policy) {
	t.Helper()
	for _, route := range []requestlimits.Route{
		{Method: "GET", Template: cmdbAgentsRoutePath},
		{Method: "GET", Template: cmdbAgentDetailRoutePath},
		{Method: "DELETE", Template: cmdbAgentDetailRoutePath},
	} {
		policy := snapshot[route]
		if policy.Timeout <= 0 || policy.Timeout > 10*time.Second {
			t.Fatalf("unexpected agent read/delete policy for %+v: %+v", route, policy)
		}
	}
	for _, route := range []requestlimits.Route{
		{Method: "POST", Template: cmdbAgentsRoutePath},
		{Method: "PUT", Template: cmdbAgentDetailRoutePath},
		{Method: "PATCH", Template: cmdbAgentStateRoutePath},
		{Method: "POST", Template: cmdbAgentRotateRoutePath},
		{Method: "POST", Template: cmdbAgentReportRoutePath},
	} {
		policy := snapshot[route]
		if policy.MaxBodyBytes != 64<<10 || policy.Timeout <= 0 || policy.Timeout > 10*time.Second {
			t.Fatalf("unexpected agent write/report policy for %+v: %+v", route, policy)
		}
	}
}
