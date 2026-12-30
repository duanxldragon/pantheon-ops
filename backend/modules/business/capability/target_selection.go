package capability

import (
	"context"
	"errors"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"gorm.io/datatypes"
)

// ErrTargetSelectionInvalid reports a malformed or unbounded target selection.
var ErrTargetSelectionInvalid = errors.New("business.cmdb.selection.invalid")

// ErrTargetSelectionConflict reports mutually inconsistent selection inputs.
var ErrTargetSelectionConflict = errors.New("business.cmdb.selection.conflict")

// TargetSelection is a provider-owned selection intent. Unavailable manual entries
// combine unknown and unauthorized assets, so resolution cannot enumerate hidden assets.
type TargetSelection struct {
	BusinessScopeID uint64   `json:"businessScopeId"`
	HostIDs         []uint64 `json:"hostIds"`
	GroupIDs        []uint64 `json:"groupIds"`
	IncludeScope    bool     `json:"includeScope"`
	Manual          []string `json:"manual"`
	ExcludedIDs     []uint64 `json:"excludedIds"`
}

// SelectionHost is the resolved, authorized target host returned by a selection.
type SelectionHost struct {
	ID              uint64 `json:"id"`
	Hostname        string `json:"hostname"`
	IP              string `json:"ip"`
	Status          string `json:"status"`
	StateVersion    uint64 `json:"stateVersion"`
	BusinessScopeID uint64 `json:"businessScopeId"`
	Source          string `json:"source"`
}

// TargetSelectionResult is the outcome of resolving a target selection.
type TargetSelectionResult struct {
	Selection        TargetSelection `json:"selection"`
	ScopeVersion     string          `json:"scopeVersion"`
	ResolvedAt       time.Time       `json:"resolvedAt"`
	Hosts            []SelectionHost `json:"hosts"`
	DuplicateCount   int             `json:"duplicateCount"`
	UnavailableCount int             `json:"unavailableCount"`
	IneligibleCount  int             `json:"ineligibleCount"`
	ExcludedCount    int             `json:"excludedCount"`
	Sources          map[string]int  `json:"sources"`
}

// TargetSelectionCapability resolves and locks target selections within a scope.
// The transaction binder takes an opaque handle so the capability contract stays
// free of GORM types; the owning module knows the concrete transaction type.
type TargetSelectionCapability interface {
	ResolveTargetSelection(context.Context, TargetSelection, *common.DataScopeReq, bool) (*TargetSelectionResult, error)
	WithTargetTransaction(handle any) TargetSelectionCapability
}

// DeployReadCapabilityBinder rebinds the owner capability to a caller-provided
// read database handle without taking ownership locks. Discovery paths use it
// instead of constructing the CMDB owner package directly.
type DeployReadCapabilityBinder interface {
	BindReadDatabase(handle any) DeployCMDBCapability
}

// DeployHostTarget is the minimal host endpoint projection for target resolution.
type DeployHostTarget struct {
	StateVersion           uint64
	UpdatedAt              time.Time
	InstalledComponents    datatypes.JSON
	ID                     uint64
	Hostname               string
	IP                     string
	SSHPort                int
	SSHHostFingerprint     string
	DefaultCredentialRefID uint64
	OS                     string
	Status                 string
	BusinessScopeID        uint64
	BusinessScopeName      string
	LabelValues            datatypes.JSON
	DeptID                 uint64
}

// DeployHostResolveRequest requests host targets for a deployment scope.
type DeployHostResolveRequest struct {
	Tenant          *tenant.Context
	BusinessScopeID uint64
	TargetType      string
	TargetIDs       []uint64
	DataScope       *common.DataScopeReq
}
