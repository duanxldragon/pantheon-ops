package business_test

import (
	"testing"

	applications "github.com/duanxldragon/pantheon-base/backend/modules/business/applications"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/bizscope"
	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/deploy"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s"
)

// These assertions are intentionally compile-time only. They pin the public
// seams used by OpsInit without creating a second runtime composition path or
// reaching into another module's private tables.
var (
	_ bizcap.BizScopeReader              = (*bizscope.Service)(nil)
	_ bizcap.BizScopeReferenceReader     = (*applications.Manager)(nil)
	_ bizcap.BizScopeReferenceReader     = (*deploy.DeployService)(nil)
	_ applications.Reader                = (*applications.Manager)(nil)
	_ bizcap.CMDBHostReader              = cmdb.NewDeployCMDBCapability(nil)
	_ bizcap.CMDBOwnershipCommand        = cmdb.NewDeployCMDBCapability(nil)
	_ bizcap.CMDBHostDiscoveryCapability = cmdb.NewDeployCMDBCapability(nil)
	_ bizcap.TargetSelectionCapability   = cmdb.NewDeployCMDBCapability(nil)
	_ bizcap.K8sTargetReader             = k8s.NewTargetReader(nil)
	_ bizcap.DeploymentReferenceReader   = (*deploy.DeployService)(nil)
)

func TestCapabilityReaderContractsRemainCompileTimeBound(t *testing.T) {
	t.Helper()
	// The assertions above are the test. Keeping a named test makes the seam
	// visible in package output and prevents this regression from being treated
	// as an unreferenced helper file.
}
