package modulegovernance_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/modulegovernance"
)

func TestK8sMinimalActivationCombination(t *testing.T) {
	desc, ok := modulegovernance.FindModule("business.k8s")
	if !ok {
		t.Fatal("business.k8s must exist in module catalog")
	}
	if len(desc.RequiredModules) != 0 {
		t.Fatalf("Kubernetes must not have hard module dependencies (CMDB is optional), got %v", desc.RequiredModules)
	}
	optionalSet := map[string]bool{}
	for _, m := range desc.OptionalModules {
		optionalSet[m] = true
	}
	if !optionalSet["business.cmdb"] || !optionalSet["business.bizscope"] {
		t.Fatalf("CMDB and BizScope must be optional integrations for K8s, got %v", desc.OptionalModules)
	}
	if !desc.CanDisable {
		t.Fatal("business.k8s descriptor must keep CanDisable consistent with governance policy")
	}
	hasReader := false
	for _, p := range desc.Provides {
		if p == "k8s.target.reader" {
			hasReader = true
		}
	}
	if !hasReader {
		t.Fatalf("business.k8s must provide k8s.target.reader port, got %v", desc.Provides)
	}

	// Minimal combination: K8s enabled, all optional/strong sibling business modules disabled.
	desired := map[string]modulegovernance.DesiredState{
		"business.k8s":           modulegovernance.DesiredEnabled,
		"business.cmdb":          modulegovernance.DesiredDisabled,
		"business.deploy":        modulegovernance.DesiredDisabled,
		"business.applications":  modulegovernance.DesiredDisabled,
		"business.observability": modulegovernance.DesiredDisabled,
		"business.bizscope":      modulegovernance.DesiredDisabled,
		"business.filedist":      modulegovernance.DesiredDisabled,
		"business.cicd":          modulegovernance.DesiredDisabled,
	}
	if err := modulegovernance.ValidateActivation(desired); err != nil {
		t.Fatalf("minimal K8s-only activation must pass validation without CMDB/Deploy/Observability: %v", err)
	}
	enabled := modulegovernance.EnabledSet(desired)
	if !enabled["business.k8s"] || enabled["business.cmdb"] || enabled["business.deploy"] || enabled["business.observability"] {
		t.Fatalf("EnabledSet mismatch for minimal combination: %v", enabled)
	}

	// Contrast: deploy has hard dependency on cmdb and applications (RequiredModules) and must fail when they are off.
	deployWithoutCMDB := map[string]modulegovernance.DesiredState{
		"business.deploy":       modulegovernance.DesiredEnabled,
		"business.applications": modulegovernance.DesiredEnabled,
		"business.cmdb":         modulegovernance.DesiredDisabled,
	}
	err := modulegovernance.ValidateActivation(deployWithoutCMDB)
	if err == nil || !strings.Contains(err.Error(), modulegovernance.ErrKeyDependencyMissing) {
		t.Fatalf("deploy enabled without required cmdb must fail with dependency_missing, got %v", err)
	}

	// Compile-time + construction binding of the alternative reader port.
	var reader = k8s.NewTargetReader(nil)
	if reader == nil {
		t.Fatal("K8s target reader port constructor returned nil")
	}
}

func TestK8sModuleDependencyAndTableOwnership(t *testing.T) {
	k8sDir := filepath.Join("..", "k8s")
	fset := token.NewFileSet()

	allowedBusinessSubpackages := map[string]bool{
		"k8s": true, "capability": true, "secrets": true, "shared": true, "metrics": true,
	}
	allowedSystemTables := map[string]bool{
		"system_i18n": true, "system_menu": true, "system_role": true,
		"system_role_menu": true, "system_role_permission": true, "system_user": true,
	}
	forbiddenForeignTableSubstrings := []string{
		"cmdb_", "biz_deploy_", "biz_service_", "biz_observability_", "biz_scope_", "biz_filedist_",
	}
	isSiblingDomainImport := func(sub string) bool {
		return sub == "cmdb" || sub == "deploy" || sub == "applications" ||
			sub == "observability" || sub == "bizscope" || sub == "filedist" || sub == "modulegovernance"
	}

	goFileCount := 0
	err := filepath.WalkDir(k8sDir, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			// migrations hold .sql only; skip hidden dirs
			return nil
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		goFileCount++
		parsed, parseErr := parser.ParseFile(fset, path, nil, 0)
		if parseErr != nil {
			return parseErr
		}
		for _, imp := range parsed.Imports {
			p, unqErr := strconv.Unquote(imp.Path.Value)
			if unqErr != nil {
				return unqErr
			}
			marker := "/modules/business/"
			idx := strings.Index(p, marker)
			if idx < 0 {
				continue
			}
			rest := p[idx+len(marker):]
			seg := strings.Split(rest, "/")[0]
			if isSiblingDomainImport(seg) {
				t.Errorf("k8s non-test file %s directly imports sibling business module %q (must use capability port): %s", path, seg, p)
			}
			if !allowedBusinessSubpackages[seg] {
				t.Errorf("k8s file %s imports undeclared business subpackage %q: %s", path, seg, p)
			}
		}

		ast.Inspect(parsed, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok || len(call.Args) == 0 {
				return true
			}
			sel, ok := call.Fun.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			lit, ok := call.Args[0].(*ast.BasicLit)
			if !ok || lit.Kind != token.STRING {
				return true
			}
			val, unqErr := strconv.Unquote(lit.Value)
			if unqErr != nil {
				return true
			}
			switch sel.Sel.Name {
			case "Table":
				if !strings.HasPrefix(val, "biz_k8s_") && !allowedSystemTables[val] {
					t.Errorf("k8s file %s references non-owned table via .Table(%q)", path, val)
				}
			case "Raw", "Joins":
				for _, prefix := range forbiddenForeignTableSubstrings {
					if strings.Contains(val, prefix) {
						t.Errorf("k8s file %s %s SQL string references foreign business table prefix %q: %s", path, sel.Sel.Name, prefix, val)
					}
				}
			}
			return true
		})
		return nil
	})
	if err != nil {
		t.Fatalf("walk k8s sources: %v", err)
	}
	if goFileCount < 50 {
		t.Fatalf("expected to scan substantial k8s source tree, got %d go files", goFileCount)
	}

	// K8s-owned SQL migration files must not reference foreign business tables.
	sqlFiles, err := filepath.Glob(filepath.Join(k8sDir, "migrations", "*.sql"))
	if err != nil {
		t.Fatal(err)
	}
	for _, sqlFile := range sqlFiles {
		content, readErr := os.ReadFile(sqlFile)
		if readErr != nil {
			t.Fatal(readErr)
		}
		for _, prefix := range forbiddenForeignTableSubstrings {
			if strings.Contains(string(content), prefix) {
				t.Errorf("k8s migration %s references foreign table prefix %q", sqlFile, prefix)
			}
		}
	}

	if got := (cluster.Cluster{}).TableName(); got != "biz_k8s_cluster" {
		t.Fatalf("cluster table ownership changed: %s", got)
	}
}
