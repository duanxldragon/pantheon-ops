package capability

import (
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
)

// InstalledComponentUpsert is the minimal component writeback payload shared
// by Deploy and the CMDB owner capability.
type InstalledComponentUpsert struct {
	Name           string
	Version        string
	DeployedAt     time.Time
	DeployTaskID   uint64
	DeployTaskName string
	ExecutorType   string
}

// DeployHostWritebackRequest carries the owner-scoped host result from Deploy
// back to CMDB without exposing CMDB models to the Deploy package.
type DeployHostWritebackRequest struct {
	Tenant                *tenant.Context
	HostID                uint64
	Status                string
	Actor                 string
	InstalledComponents   []InstalledComponentUpsert
	RemovedComponentNames []string
}

// DeployCMDBCapability is the narrow CMDB owner contract consumed by Deploy.
// The legacy cmdb.DeployCMDBCapability name remains an alias for compatibility.
type DeployCMDBCapability interface {
	CMDBHostReader
	CMDBOwnershipCommand
	ResolveDeployTargets(req DeployHostResolveRequest) ([]DeployHostTarget, error)
	WriteDeployHostResult(req DeployHostWritebackRequest) error
}
