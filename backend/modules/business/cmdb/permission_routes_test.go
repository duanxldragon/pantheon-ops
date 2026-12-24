package cmdb

import (
	"errors"
	"os"
	"os/exec"
	"slices"
	"strings"
	"testing"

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
	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
	"github.com/gin-gonic/gin"
)

type hostPermRouteCase struct {
	key     string
	allowed []permissionroutes.Route
}

func TestHostPermissionRoutesKeepListAndCSVActionsSeparate(t *testing.T) {
	for i := 0; i < 2; i++ {
		if err := registerHostPermissionRoutes(); err != nil {
			t.Fatal(err)
		}
	}
	engine := gin.New()
	cmdbGroup := engine.Group("/api/v1/business/cmdb")
	host.NewHostHandler(nil).RegisterRoutes(cmdbGroup)
	webshell.NewHandler(nil).RegisterRoutes(cmdbGroup)
	filemanager.NewHandler(nil).RegisterRoutes(cmdbGroup)
	command.NewHandler(nil).RegisterRoutes(cmdbGroup)
	inspection.NewHandler(nil).RegisterRoutes(cmdbGroup)
	history.NewHandler(nil).RegisterRoutes(cmdbGroup)
	batch.NewHandler(nil).RegisterRoutes(cmdbGroup)
	script.NewHandler(nil).RegisterRoutes(cmdbGroup)
	schedule.NewHandler(nil).RegisterRoutes(cmdbGroup)
	agent.NewHandler(nil).RegisterRoutes(cmdbGroup)
	recording.NewHandler(nil).RegisterRoutes(cmdbGroup)
	actualRoutes := make(map[permissionroutes.Route]bool)
	for _, route := range engine.Routes() {
		actualRoutes[permissionroutes.Route{Method: route.Method, Path: route.Path}] = true
	}
	seedKeys := make(map[string]bool)
	for _, seed := range hostMenuSeeds() {
		seedKeys[seed.PagePerm] = true
		seedKeys[seed.Perms] = true
	}
	for _, tc := range []hostPermRouteCase{
		{"business:cmdb:host:view", []permissionroutes.Route{{Method: "GET", Path: "/api/v1/business/cmdb/hosts"}}},
		{"business:cmdb:host:detail", []permissionroutes.Route{{Method: "GET", Path: cmdbHostDetailRoutePath}, {Method: "GET", Path: cmdbHostCollectionRunsRoutePath}}},
		{"business:cmdb:host:create", []permissionroutes.Route{{Method: "POST", Path: "/api/v1/business/cmdb/hosts"}}},
		{"business:cmdb:host:update", []permissionroutes.Route{{Method: "PUT", Path: cmdbHostDetailRoutePath}, {Method: "POST", Path: cmdbHostBatchLabelsRoutePath}}},
		{"business:cmdb:host:trust-key", []permissionroutes.Route{{Method: "POST", Path: cmdbHostTrustKeyRoutePath}}},
		{"business:cmdb:host:export", []permissionroutes.Route{{Method: "GET", Path: "/api/v1/business/cmdb/hosts/export"}}},
		{"business:cmdb:host:import", []permissionroutes.Route{{Method: "GET", Path: "/api/v1/business/cmdb/hosts/import-template"}, {Method: "POST", Path: "/api/v1/business/cmdb/hosts/import/preview"}, {Method: "POST", Path: "/api/v1/business/cmdb/hosts/import"}}},
		{"business:cmdb:host:webshell", []permissionroutes.Route{{Method: "POST", Path: cmdbHostWebshellRoutePath}, {Method: "GET", Path: cmdbHostWebshellAttachPath}}},
		{"business:cmdb:host:file-read", []permissionroutes.Route{{Method: "GET", Path: cmdbHostFilesRoutePath}, {Method: "GET", Path: cmdbHostFileDownloadPath}}},
		{"business:cmdb:host:file-write", []permissionroutes.Route{{Method: "POST", Path: cmdbHostFileUploadPath}, {Method: "POST", Path: cmdbHostFileDirsPath}, {Method: "POST", Path: cmdbHostFileRenamePath}, {Method: "DELETE", Path: cmdbHostFilesRoutePath}}},
		{"business:cmdb:host:command-exec", []permissionroutes.Route{{Method: "POST", Path: cmdbHostCommandRoutePath}, {Method: "POST", Path: cmdbHostBatchCommandsPath}, {Method: "POST", Path: cmdbHostScriptCommandRoutePath}}},
		{"business:cmdb:host:inspect", []permissionroutes.Route{{Method: "POST", Path: cmdbHostInspectionRoutePath}, {Method: "POST", Path: cmdbHostBatchInspectionsPath}, {Method: "POST", Path: cmdbHostScriptInspectRoutePath}}},
		{"business:cmdb:script:view", []permissionroutes.Route{{Method: "GET", Path: cmdbScriptsRoutePath}, {Method: "GET", Path: cmdbScriptDetailRoutePath}}},
		{"business:cmdb:script:create", []permissionroutes.Route{{Method: "POST", Path: cmdbScriptsRoutePath}}},
		{"business:cmdb:script:update", []permissionroutes.Route{{Method: "PUT", Path: cmdbScriptDetailRoutePath}}},
		{"business:cmdb:script:delete", []permissionroutes.Route{{Method: "DELETE", Path: cmdbScriptDetailRoutePath}}},
		{"business:cmdb:schedule:view", []permissionroutes.Route{{Method: "GET", Path: cmdbSchedulesRoutePath}, {Method: "GET", Path: cmdbScheduleDetailRoutePath}, {Method: "GET", Path: cmdbScheduleRunsRoutePath}, {Method: "POST", Path: cmdbSchedulePreviewRoutePath}}},
		{"business:cmdb:schedule:create", []permissionroutes.Route{{Method: "POST", Path: cmdbSchedulesRoutePath}}},
		{"business:cmdb:schedule:update", []permissionroutes.Route{{Method: "PUT", Path: cmdbScheduleDetailRoutePath}, {Method: "PATCH", Path: cmdbScheduleStateRoutePath}}},
		{"business:cmdb:schedule:delete", []permissionroutes.Route{{Method: "DELETE", Path: cmdbScheduleDetailRoutePath}}},
		{"business:cmdb:schedule:run", []permissionroutes.Route{{Method: "POST", Path: cmdbScheduleRunRoutePath}}},
		{"business:cmdb:agent:view", []permissionroutes.Route{{Method: "GET", Path: cmdbAgentsRoutePath}, {Method: "GET", Path: cmdbAgentDetailRoutePath}}},
		{"business:cmdb:agent:create", []permissionroutes.Route{{Method: "POST", Path: cmdbAgentsRoutePath}}},
		{"business:cmdb:agent:update", []permissionroutes.Route{{Method: "PUT", Path: cmdbAgentDetailRoutePath}, {Method: "PATCH", Path: cmdbAgentStateRoutePath}, {Method: "POST", Path: cmdbAgentRotateRoutePath}}},
		{"business:cmdb:agent:delete", []permissionroutes.Route{{Method: "DELETE", Path: cmdbAgentDetailRoutePath}}},
		{"business:cmdb:host:recording", []permissionroutes.Route{
			{Method: "GET", Path: cmdbHostRecordingsRoutePath},
			{Method: "GET", Path: cmdbHostRecordingDetailPath},
			{Method: "GET", Path: cmdbHostRecordingReplayPath},
			{Method: "GET", Path: cmdbRecordingPolicyPath},
		}},
		{"business:cmdb:host:recording-config", []permissionroutes.Route{
			{Method: "PUT", Path: cmdbRecordingPolicyPath},
		}},
		{"business:cmdb:host:history", []permissionroutes.Route{{Method: "GET", Path: cmdbHostInspectionDetailPath}, {Method: "GET", Path: cmdbHostHistoryRoutePath}}},
	} {
		t.Run(tc.key, func(t *testing.T) {
			verifyHostPermRouteCase(t, tc, seedKeys, actualRoutes)
		})
	}
	assertHostStaticRouteGuard(t)
}

func verifyHostPermRouteCase(
	t *testing.T,
	tc hostPermRouteCase,
	seedKeys map[string]bool,
	actualRoutes map[permissionroutes.Route]bool,
) {
	t.Helper()
	if !seedKeys[tc.key] {
		t.Fatal("registration invented a permission absent from the current seeds")
	}
	policies := permissionroutes.Lookup(tc.key)
	if len(policies) != len(tc.allowed) {
		t.Fatalf("unexpected policy count: %+v", policies)
	}
	assertCanonicalHostPolicies(t, policies, actualRoutes)
	assertHostAllowedAndBoundary(t, policies, tc.allowed, actualRoutes)
	for _, allowed := range tc.allowed {
		assertHostRouteNotWidened(t, policies, allowed)
	}
}

func assertCanonicalHostPolicies(t *testing.T, policies []permissionroutes.Route, actualRoutes map[permissionroutes.Route]bool) {
	t.Helper()
	for _, policy := range policies {
		if !actualRoutes[policy] || strings.Contains(policy.Path, "*") {
			t.Fatalf("registered noncanonical or wildcard host route: %+v", policy)
		}
	}
}

// Base enforces business routes against the Gin route template, where a
// :param policy segment covers only :param route segments.
func cmdbPoliciesAllow(policies []permissionroutes.Route, request permissionroutes.Route) bool {
	for _, policy := range policies {
		if policy.Method == request.Method && permissionroutes.Covers(request.Path, policy.Path) {
			return true
		}
	}
	return false
}

func assertHostAllowedAndBoundary(
	t *testing.T,
	policies, allowed []permissionroutes.Route,
	actualRoutes map[permissionroutes.Route]bool,
) {
	t.Helper()
	for _, request := range allowed {
		if !cmdbPoliciesAllow(policies, request) {
			t.Fatalf("required host action denied: %+v", request)
		}
	}
	for request := range actualRoutes {
		if cmdbPoliciesAllow(policies, request) != slices.Contains(allowed, request) {
			t.Fatalf("permission crossed action boundary for %+v", request)
		}
	}
}

func assertHostRouteNotWidened(t *testing.T, policies []permissionroutes.Route, allowed permissionroutes.Route) {
	t.Helper()
	for _, method := range []string{"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"} {
		if method != allowed.Method && cmdbPoliciesAllow(policies, permissionroutes.Route{Method: method, Path: allowed.Path}) {
			t.Fatalf("permission widened HTTP method to %s", method)
		}
	}
	for _, path := range []string{
		allowed.Path + "-evil",
		allowed.Path + "/child",
		strings.Replace(allowed.Path, "/business/cmdb/", "/cmdb/", 1),
		"/api/v1/business/cmdb/hosts/7",
		"/api/v1/business/cmdb/groups",
		"/api/v1/system/user/list",
	} {
		if isInvalidParamSuffixTemplate(allowed.Path, path) {
			continue // ":id-evil" is not a real route template
		}
		if cmdbPoliciesAllow(policies, permissionroutes.Route{Method: allowed.Method, Path: path}) {
			t.Fatalf("permission widened path to %s", path)
		}
	}
}

func isInvalidParamSuffixTemplate(allowedPath, candidatePath string) bool {
	return strings.Contains(allowedPath, ":") && strings.HasPrefix(candidatePath, allowedPath)
}

// Base's static-route guard: a dynamic detail policy must not authorize the
// CSV endpoints, nor an export policy the detail route.
func assertHostStaticRouteGuard(t *testing.T) {
	t.Helper()
	for _, path := range []string{"/api/v1/business/cmdb/hosts/export", "/api/v1/business/cmdb/hosts/import-template"} {
		if permissionroutes.Covers(path, cmdbHostDetailRoutePath) {
			t.Fatal("detail policy widened to a static sibling; the Base static-route guard regressed")
		}
	}
	if permissionroutes.Covers(cmdbHostDetailRoutePath, "/api/v1/business/cmdb/hosts/export") {
		t.Fatal("export policy widened to the detail route")
	}
}

func TestHostPermissionRegistrationFailureStopsModuleInitialization(t *testing.T) {
	const flag = "PANTHEON_TEST_CMDB_PERMISSION_CONFLICT"
	if os.Getenv(flag) == "1" {
		if err := permissionroutes.Register("business:cmdb", []permissionroutes.Binding{{Permission: "business:cmdb:host:view", Routes: []permissionroutes.Route{{Method: "GET", Path: "/api/v1/business/cmdb/hosts/export"}}}}); err != nil {
			t.Fatal(err)
		}
		defer func() {
			err, ok := recover().(error)
			if !ok || !errors.Is(err, permissionroutes.ErrConflict) {
				t.Fatalf("module did not stop on the registration conflict: %v", err)
			}
		}()
		InitCmdbModule(nil, nil)
		t.Fatal("module proceeded after a conflicting permission registration")
		return
	}
	command := exec.Command(os.Args[0], "-test.run=^TestHostPermissionRegistrationFailureStopsModuleInitialization$")
	command.Env = append(os.Environ(), flag+"=1")
	if output, err := command.CombinedOutput(); err != nil {
		t.Fatalf("isolated startup conflict test failed: %v\n%s", err, output)
	}
}
