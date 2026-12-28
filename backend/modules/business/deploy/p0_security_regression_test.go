package deploy

import (
	"encoding/json"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/permissionroutes"
	"github.com/gin-gonic/gin"
	"gorm.io/datatypes"
)

func TestValidateDeploySourceURLSchemeAndInjection(t *testing.T) {
	for _, valid := range []string{
		"https://downloads.example.com/nginx-1.26.0.tar.gz",
		"http://10.0.0.10:8080/artifacts/app.tar.gz",
	} {
		if err := validateDeploySourceURL(valid); err != nil {
			t.Fatalf("expected valid URL %q, got error: %v", valid, err)
		}
	}
	for _, invalid := range []string{
		"",
		"file:///etc/passwd",
		"ftp://example.com/a.tar.gz",
		"gopher://127.0.0.1:6379/_INFO",
		"-o /tmp/pwn",
		"--config /etc/passwd",
		"https://example.com/a b.tar.gz",
		"https://example.com/a\nwhoami",
		"https:///missing-host",
	} {
		if err := validateDeploySourceURL(invalid); err == nil {
			t.Fatalf("expected URL %q to be rejected", invalid)
		}
	}
}

func TestRenderNginxAndFixedTemplatesHardening(t *testing.T) {
	paramsJSON, _ := json.Marshal(map[string]any{
		"installRoot": "/data/nginx",
		"serviceName": "nginx",
	})
	// Nginx must reject shell-injection / non-http SourceURL.
	badPkg := DeployPackage{
		Version:         "1.26.0",
		TemplateCode:    TemplateCodeNginxSystemd,
		SourceObjectKey: "pkg/nginx.tar.gz",
		SourceURL:       `https://example.com/a.tar.gz"$(id)`,
	}
	script, err := renderNginxSystemdScript(badPkg, DeployTask{Action: TaskActionInstall, TemplateParams: datatypes.JSON(paramsJSON)})
	if err != nil {
		// If rejected by URL validation, also safe.
	} else {
		// If accepted by URL parser, must be single-quoted and preceded by --.
		if strings.Contains(script, `SOURCE_URL="`) {
			t.Fatalf("nginx script used unescaped double-quoted SOURCE_URL: %s", script)
		}
		if !strings.Contains(script, "curl -fsSL -o \"$PKG_DIR/$TARBALL\" -- \"$SOURCE_URL\"") {
			t.Fatalf("nginx script missing curl -- guard: %s", script)
		}
	}
	badSchemePkg := DeployPackage{
		Version:         "1.26.0",
		TemplateCode:    TemplateCodeNginxSystemd,
		SourceObjectKey: "pkg/nginx.tar.gz",
		SourceURL:       "file:///etc/passwd",
	}
	if _, err := renderNginxSystemdScript(badSchemePkg, DeployTask{Action: TaskActionInstall, TemplateParams: datatypes.JSON(paramsJSON)}); err == nil {
		t.Fatal("nginx script accepted file:// URL")
	}

	// Harbor adminPassword must reject CR and LF.
	for _, badPass := range []string{"pass\nfoo: bar", "pass\rfoo", "pass'quote"} {
		harborParams, _ := json.Marshal(map[string]any{
			"installRoot":   "/data/harbor",
			"dataRoot":      "/data/harbor/data",
			"hostname":      "harbor.local",
			"httpPort":      "8088",
			"adminPassword": badPass,
		})
		harborPkg := DeployPackage{
			Version:        "2.10.0",
			TemplateCode:   TemplateCodeHarborOffline,
			SourceFileName: "harbor.tgz",
			SourceURL:      "https://example.com/harbor.tgz",
		}
		if _, err := renderHarborOfflineScript(harborPkg, DeployTask{Action: TaskActionInstall, TemplateParams: datatypes.JSON(harborParams)}); err == nil {
			t.Fatalf("harbor script accepted unsafe adminPassword %q", badPass)
		}
	}

	// MinIO /etc/default must escape double quotes and enforce chmod 0600.
	minioParams, _ := json.Marshal(map[string]any{
		"installRoot":  "/data/minio",
		"dataRoot":     "/data/minio/data",
		"serviceName":  "minio",
		"apiPort":      "9000",
		"consolePort":  "9001",
		"rootUser":     "minioadmin",
		"rootPassword": `secret"quote$1`,
	})
	minioPkg := DeployPackage{
		Version:        "2026",
		TemplateCode:   TemplateCodeMinIOSystemd,
		SourceFileName: "minio",
		SourceURL:      "https://example.com/minio",
	}
	minioScript, err := renderMinIOSystemdScript(minioPkg, DeployTask{Action: TaskActionInstall, TemplateParams: datatypes.JSON(minioParams)})
	if err != nil {
		t.Fatalf("renderMinIOSystemdScript failed: %v", err)
	}
	if !strings.Contains(minioScript, `chmod 0600 "/etc/default/${SERVICE_NAME}"`) {
		t.Fatalf("MinIO script missing chmod 0600 on /etc/default: %s", minioScript)
	}
	if !strings.Contains(minioScript, `ROOT_PASSWORD_ENV='secret\"quote\$1'`) {
		t.Fatalf("MinIO script did not escape quotes/dollar for env file: %s", minioScript)
	}
	if !strings.Contains(minioScript, ` -- "$SOURCE_URL"`) {
		t.Fatalf("MinIO source fetch missing curl -- guard: %s", minioScript)
	}
}

func TestCanRollbackMatchesCreateFrozenRollbackStates(t *testing.T) {
	cases := []struct {
		status string
		want   bool
	}{
		{TaskStatusSuccess, true},
		{TaskStatusFailed, true},
		{TaskStatusCanceled, false},
		{TaskStatusRunning, false},
		{TaskStatusDraft, false},
	}
	for _, tc := range cases {
		resp := taskToResponse(&DeployTask{
			ID:     1,
			Action: TaskActionInstall,
			Status: tc.status,
		}, nil)
		if resp.CanRollback != tc.want {
			t.Fatalf("status=%s CanRollback=%v, want %v", tc.status, resp.CanRollback, tc.want)
		}
	}
}

func TestDeployRollbackPermissionRouteRegistered(t *testing.T) {
	if err := registerDeployPermissionRoutes(); err != nil {
		t.Fatal(err)
	}
	routes := permissionroutes.Lookup("business:deploy:task:rollback")
	found := false
	for _, r := range routes {
		if r.Method == "POST" && r.Path == "/api/v1/business/deploy/tasks/:id/rollback" {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("POST /api/v1/business/deploy/tasks/:id/rollback missing from business:deploy:task:rollback: %+v", routes)
	}
}

func TestCSVImportValidationRejectsDirtyBatchWithoutDBWrite(t *testing.T) {
	// Using nil DB proves validation fails BEFORE any transaction / persistence attempt.
	svc := newDeployTestService(nil, nil)

	// Row 1 valid, row 2 has disallowed file:// sourceUrl -> must fail atomically with Applied=false.
	pkgRes, err := svc.ImportPackages([][]string{
		{"name", "version", "executionMode", "templateCode", "sourceUrl"},
		{"nginx", "1.26.0", ExecutionModeFixed, TemplateCodeNginxSystemd, "https://example.com/nginx.tar.gz"},
		{"evil", "1.0.0", ExecutionModeFixed, TemplateCodeNginxSystemd, "file:///etc/passwd"},
	}, "tester")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if pkgRes.Applied || pkgRes.Failed == 0 || pkgRes.Created != 0 {
		t.Fatalf("expected atomic rejection without writes, got %+v", pkgRes)
	}

	// Template with cyclic DAG steps -> must fail atomically before DB write.
	cyclicSteps := `[{"stepCode":"a","stepName":"A","stepType":"script","stepConfig":{"dependencies":["b"]}},{"stepCode":"b","stepName":"B","stepType":"script","stepConfig":{"dependencies":["a"]}}]`
	tplRes, err := svc.ImportTemplates([][]string{
		{"name", "version", "executionMode", "steps"},
		{"good-tpl", "1.0.0", ExecutionModeOrchestrated, ""},
		{"bad-dag", "1.0.0", ExecutionModeOrchestrated, cyclicSteps},
	}, "tester")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if tplRes.Applied || tplRes.Failed == 0 || tplRes.Created != 0 {
		t.Fatalf("expected cyclic template import to fail atomically, got %+v", tplRes)
	}
}

func TestRollbackUnsupportedErrorMapsToConflict(t *testing.T) {
	gin.SetMode(gin.TestMode)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	failDeployTaskError(c, errors.New("business.deploy.task.rollbackNotSupported"), "business.deploy.task.rollbackFailed")
	var body struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode response: %v %s", err, rec.Body.String())
	}
	if body.Code != 409 || body.Message != "business.deploy.task.rollbackNotSupported" {
		t.Fatalf("rollbackNotSupported mapping = %d %q, want 409 specific key", body.Code, body.Message)
	}
}
