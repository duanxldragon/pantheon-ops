package capability

import (
	"context"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/datatypes"
)

// BizScopeRef is the minimal business-scope projection shared across business modules.
type BizScopeRef struct {
	ID          uint64
	Code        string
	Name        string
	Environment string
	Status      string
	DeptID      uint64
}

// BizScopeReader reads business-scope data through the owner module contract.
type BizScopeReader interface {
	GetActive(ctx context.Context, id uint64, scope *common.DataScopeReq) (BizScopeRef, error)
	ResolveActiveByCodes(ctx context.Context, codes []string, scope *common.DataScopeReq) (map[string]BizScopeRef, error)
	// VisibleIDs lists every business scope the caller's data scope can see,
	// whatever its status. Callers that filter their own rows by business scope
	// use it instead of reading the owner module's table.
	VisibleIDs(ctx context.Context, scope *common.DataScopeReq) ([]uint64, error)
}

// BizScopeReferenceReader reports whether an owner module still has live rows
// referencing a business scope. BizScope uses this narrow read-only contract
// before deletion instead of reading another module's private table.
type BizScopeReferenceReader interface {
	HasBusinessScopeReferences(ctx context.Context, businessScopeID uint64) (bool, error)
}

// ActiveBizScopeLister reads the scopes eligible to own new resources.
type ActiveBizScopeLister interface {
	ListActive(ctx context.Context, scope *common.DataScopeReq) ([]BizScopeRef, error)
}

// EnvironmentRef is the minimal active-environment projection shared across
// business modules. Callers locate environments by stable IDs, never by name
// or UI selection state.
type EnvironmentRef struct {
	ID              uint64 `json:"environmentId"`
	BusinessScopeID uint64 `json:"businessScopeId"`
	Code            string `json:"code"`
	Name            string `json:"name"`
	EnvType         string `json:"envType"`
	Status          string `json:"status"`
}

// EnvironmentReader reads active environments owned by BizScope under tenant
// and data-scope enforcement. Scope mismatch, inactive scope/environment,
// cross-tenant rows and ambiguous code lookups are rejected by the owner.
type EnvironmentReader interface {
	GetActiveEnvironment(ctx context.Context, businessScopeID, environmentID uint64, dataScope *common.DataScopeReq) (EnvironmentRef, error)
	ListActiveEnvironments(ctx context.Context, businessScopeID uint64, dataScope *common.DataScopeReq) ([]EnvironmentRef, error)
	ResolveActiveEnvironmentByCode(ctx context.Context, code string, dataScope *common.DataScopeReq) (EnvironmentRef, error)
}

// HostRef is the minimal CMDB host projection shared across business modules.
type HostRef struct {
	ID                     uint64
	Hostname               string
	IP                     string
	SSHPort                int
	SSHHostFingerprint     string
	DefaultCredentialRefID uint64
	OS                     string
	Status                 string
	BusinessScopeID        uint64
	BusinessScopeCode      string
	BusinessScopeName      string
	LabelValues            datatypes.JSON
	DeptID                 uint64
}

// HostPage contains a paginated host projection.
type HostPage struct {
	Items []HostRef
	Total int64
}

// HostIDsQuery requests hosts by identifier within a data scope.
type HostIDsQuery struct {
	HostIDs   []uint64
	DataScope *common.DataScopeReq
}

// HostScopeQuery requests hosts owned by a business scope.
type HostScopeQuery struct {
	BusinessScopeID uint64
	DataScope       *common.DataScopeReq
}

// AvailableHostQuery requests hosts without a business-scope owner.
type AvailableHostQuery struct {
	DataScope *common.DataScopeReq
}

// BindOwnershipRequest assigns hosts to a business scope.
type BindOwnershipRequest struct {
	BusinessScopeID   uint64
	BusinessScopeCode string
	BusinessScopeName string
	HostIDs           []uint64
	Actor             string
	DataScope         *common.DataScopeReq
}

// UnbindOwnershipRequest removes a host's business-scope ownership.
type UnbindOwnershipRequest struct {
	BusinessScopeID uint64
	HostID          uint64
	Actor           string
	DataScope       *common.DataScopeReq
}

// HostLookupQuery requests hosts matching a keyword within a tenant and data scope.
type HostLookupQuery struct {
	TenantCtx *tenant.Context
	Keyword   string
	DataScope *common.DataScopeReq
	Page      int
	PageSize  int
}

// HostLookupReader finds hosts by keyword through the CMDB owner contract for
// optional integrations that only need host existence and minimal identity.
type HostLookupReader interface {
	LookupHosts(ctx context.Context, req HostLookupQuery) (HostPage, error)
}

// CMDBHostReader exposes owner-module host read capabilities.
type CMDBHostReader interface {
	GetByIDs(ctx context.Context, req HostIDsQuery) (HostPage, error)
	ListByBusinessScope(ctx context.Context, req HostScopeQuery) (HostPage, error)
	ListAvailable(ctx context.Context, req AvailableHostQuery) (HostPage, error)
	HasBusinessScopeReferences(ctx context.Context, businessScopeID uint64) (bool, error)
}

// CMDBOwnershipCommand exposes owner-module host ownership commands.
type CMDBOwnershipCommand interface {
	Bind(ctx context.Context, req BindOwnershipRequest) error
	Unbind(ctx context.Context, req UnbindOwnershipRequest) error
	WithBusinessScopeOwnershipLock(ctx context.Context, businessScopeID uint64, action func() error) error
}

// CMDBHostFingerprintRecorder persists an auto-pinned SSH host key fingerprint
// on a host that does not yet have one recorded.
type CMDBHostFingerprintRecorder interface {
	RecordSSHHostFingerprint(ctx context.Context, hostID uint64, fingerprint string) error
}

// Host connectivity values shared by probes and CMDB readers.
const (
	HostConnectivityReachable   = "reachable"
	HostConnectivityUnreachable = "unreachable"
	HostConnectivityUnknown     = "unknown"
)

// CMDBHostSnapshot is the minimal host projection needed by infrastructure
// discovery adapters and lineage, without exposing CMDB tables.
type CMDBHostSnapshot struct {
	ID                uint64
	Hostname          string
	IP                string
	SSHPort           int
	ConnectivityState string
	LifecycleState    string
}

// CMDBHostDiscoveryCapability lists hosts for tenant-scoped discovery and
// records connectivity probe results through the owning CMDB module.
type CMDBHostDiscoveryCapability interface {
	ListHostSnapshots(ctx context.Context, tenantCtx *tenant.Context) ([]CMDBHostSnapshot, error)
	RecordHostConnectivity(ctx context.Context, tenantCtx *tenant.Context, hostID uint64, state string, observedAt time.Time) error
}

// K8sTargetQuery identifies a Kubernetes workload target.
type K8sTargetQuery struct {
	ClusterID    uint64
	Namespace    string
	WorkloadKind string
	WorkloadName string
	DataScope    *common.DataScopeReq
}

// K8sTargetRef is the minimal Kubernetes target projection for service instances.
type K8sTargetRef struct {
	ClusterID       uint64
	Namespace       string
	WorkloadKind    string
	WorkloadName    string
	BusinessScopeID uint64
	DeptID          uint64
}

// K8sTargetReader exposes owner-module Kubernetes target reads.
type K8sTargetReader interface {
	ResolveTarget(ctx context.Context, req K8sTargetQuery) (K8sTargetRef, error)
}

// ServiceInstanceStateTransition carries a state transition command for a service instance.
type ServiceInstanceStateTransition struct {
	InstanceID               uint64
	Action                   string
	ExpectedLifecycleVersion uint64
	DesiredState             string
	ObservedState            string
	HealthState              string
	DesiredVersion           string
	CurrentVersion           string
	HealthMessage            string
	HealthRevision           string
	CorrelationID            string
}

// ServiceInstanceStateApplier exposes owner-module service-instance state writes.
type ServiceInstanceStateApplier interface {
	ApplyServiceInstanceState(
		ctx context.Context,
		req ServiceInstanceStateTransition,
		actor string,
		scope *common.DataScopeReq,
	) error
}

// ServiceInstanceReferenceReader exposes active host-reference checks.
type ServiceInstanceReferenceReader interface {
	HasActiveHostReferences(ctx context.Context, hostID uint64, scope *common.DataScopeReq) (bool, error)
}

// DeploymentReferenceReader is owned by Deploy. Service authorizes its owner
// row before checking references; execution references are not caller-filtered.
// instanceID zero checks all executing references to the service.
type DeploymentReferenceReader interface {
	HasExecutingServiceReferences(ctx context.Context, serviceID, instanceID uint64) (bool, error)
}
