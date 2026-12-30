package modulegovernance

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestBuildModulePlanEntriesBlockReasonsAndDependents(t *testing.T) {
	rows := []ModuleState{
		{
			ModuleID:     "business.cmdb",
			DesiredState: DesiredEnabled,
			RuntimeState: RuntimeActive,
			BackgroundTasks: []BackgroundTaskState{
				{Name: "z-stopped", Running: false},
				{Name: "a-running", Running: true},
			},
		},
		{
			ModuleID:        "business.deploy",
			DesiredState:    DesiredEnabled,
			RuntimeState:    RuntimeActive,
			BackgroundTasks: []BackgroundTaskState{},
		},
		{
			ModuleID:     "business.filedist",
			DesiredState: DesiredDisabled,
			RuntimeState: RuntimeActive,
		},
		{
			ModuleID:     "business.cicd",
			DesiredState: DesiredDisabled,
			RuntimeState: RuntimeDisabled,
		},
		{
			ModuleID:     "opsinit",
			DesiredState: DesiredEnabled,
			RuntimeState: RuntimeActive,
		},
	}
	rawRuntime := map[string]RuntimeState{"business.cmdb": RuntimeActive, "business.deploy": RuntimeActive, "business.filedist": RuntimeActive, "business.cicd": RuntimeDisabled, "opsinit": RuntimeActive}
	entries := BuildModulePlanEntries(rows, rawRuntime)
	// Regression for P1 review finding: disabled at startup, desired re-enabled before restart.
	rawRuntimeP1 := map[string]RuntimeState{"business.filedist": RuntimeDisabled}
	p1Entries := BuildModulePlanEntries([]ModuleState{{ModuleID: "business.filedist", DesiredState: DesiredEnabled, RuntimeState: RuntimeRestartRequired}}, rawRuntimeP1)
	if len(p1Entries) != 1 || p1Entries[0].EntryMounted || !containsPlain(p1Entries[0].BlockReasons, "restart_required_to_mount") {
		t.Fatalf("re-enabled unmounted-at-boot module must report entryMounted=false and restart_required_to_mount: %+v", p1Entries)
	}
	svc := NewService(nil)
	svc.SetRuntimeState("business.filedist", RuntimeDisabled, "", 1, nil)
	svcEntries := svc.BuildPlanEntries([]ModuleState{{ModuleID: "business.filedist", DesiredState: DesiredEnabled, RuntimeState: RuntimeRestartRequired}})
	if len(svcEntries) != 1 || svcEntries[0].EntryMounted {
		t.Fatalf("Service.BuildPlanEntries must use raw runtime state snapshot for entryMounted: %+v", svcEntries)
	}
	if len(entries) != len(rows) {
		t.Fatalf("entries length = %d, want %d", len(entries), len(rows))
	}
	byID := map[string]ModulePlanEntry{}
	for _, e := range entries {
		byID[e.ModuleID] = e
		if e.Dependents == nil || e.RunningTasks == nil || e.BlockReasons == nil {
			t.Fatalf("slice fields must be non-nil for stable JSON arrays: %+v", e)
		}
	}

	cmdb := byID["business.cmdb"]
	if !containsPlain(cmdb.Dependents, "business.deploy") || !containsPlain(cmdb.BlockReasons, "required_by:business.deploy") {
		t.Fatalf("cmdb dependents/reasons missing deploy: %+v", cmdb)
	}
	if cmdb.InFlightTaskCount != 1 || len(cmdb.RunningTasks) != 1 || cmdb.RunningTasks[0] != "a-running" || cmdb.SafeStopReady || !cmdb.EntryMounted {
		t.Fatalf("cmdb running task projection wrong: %+v", cmdb)
	}

	fdist := byID["business.filedist"]
	if !fdist.EntryMounted || !containsPlain(fdist.BlockReasons, "restart_required_to_unmount") || !fdist.SafeStopReady {
		t.Fatalf("disabled but still mounted module must report restart_required_to_unmount: %+v", fdist)
	}
	for _, r := range fdist.BlockReasons {
		if strings.HasPrefix(r, "required_by:") {
			t.Fatalf("already-disabled module should report unload reasons rather than disable-prevention reasons: %+v", fdist)
		}
	}

	cicd := byID["business.cicd"]
	if cicd.EntryMounted || len(cicd.BlockReasons) != 0 || !cicd.SafeStopReady {
		t.Fatalf("cleanly disabled module must be unmounted with no block reasons: %+v", cicd)
	}
	b, err := json.Marshal(cicd)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(b), `"blockReasons":[]`) {
		t.Fatalf("empty blockReasons must marshal as [] not null: %s", b)
	}

	if !containsPlain(byID["opsinit"].BlockReasons, "non_disableable_internal") {
		t.Fatalf("internal non-disableable module must report non_disableable_internal: %+v", byID["opsinit"])
	}
}

func TestDisabledModuleWriteGuardProtectsWritesAndGovernance(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(DisabledModuleWriteGuard([]string{
		"/api/v1/business/k8s",
		"/api/v1/install/",
		"/api/v1/business/module-governance",
		"",
	}))
	okBody := gin.H{"code": 200, "message": "ok", "handlerRan": true}
	r.POST("/api/v1/business/k8s/clusters", func(c *gin.Context) { c.JSON(http.StatusOK, okBody) })
	r.GET("/api/v1/business/k8s/clusters", func(c *gin.Context) { c.JSON(http.StatusOK, okBody) })
	r.DELETE("/api/v1/business/k8s/clusters/:id", func(c *gin.Context) { c.JSON(http.StatusOK, okBody) })
	r.POST("/api/v1/install/tasks", func(c *gin.Context) { c.JSON(http.StatusOK, okBody) })
	r.PUT("/api/v1/business/module-governance/modules/:id/state", func(c *gin.Context) { c.JSON(http.StatusOK, okBody) })
	r.POST("/api/v1/business/k8s-extra", func(c *gin.Context) { c.JSON(http.StatusOK, okBody) })

	do := func(method, path string) (int, string) {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(method, path, nil)
		r.ServeHTTP(rec, req)
		var parsed map[string]any
		_ = json.Unmarshal(rec.Body.Bytes(), &parsed)
		return rec.Code, rec.Body.String()
	}

	for _, tc := range [][2]string{
		{"POST", "/api/v1/business/k8s/clusters"},
		{"DELETE", "/api/v1/business/k8s/clusters/99"},
		{"PUT", "/api/v1/business/k8s/clusters/99"},
		{"POST", "/api/v1/install/tasks"},
	} {
		_, body := do(tc[0], tc[1])
		if !strings.Contains(body, `"code":403`) || !strings.Contains(body, ErrKeyModuleDisabled) || strings.Contains(body, `"handlerRan":true`) {
			t.Fatalf("write %s %s must be blocked by module guard, got %s", tc[0], tc[1], body)
		}
	}

	for _, tc := range [][2]string{
		{"GET", "/api/v1/business/k8s/clusters"},
		{"PUT", "/api/v1/business/module-governance/modules/business.cmdb/state"},
		{"POST", "/api/v1/business/k8s-extra"},
	} {
		code, body := do(tc[0], tc[1])
		if code != http.StatusOK || !strings.Contains(body, `"handlerRan":true`) {
			t.Fatalf("%s %s must pass guard, got %d %s", tc[0], tc[1], code, body)
		}
	}
}

func containsPlain(list []string, target string) bool {
	for _, v := range list {
		if v == target {
			return true
		}
	}
	return false
}
