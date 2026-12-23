package cmdb

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/netip"
	"sort"
	"strconv"
	"strings"
	"time"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	cmdbgroup "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/group"
	cmdbhost "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"gorm.io/datatypes"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// TargetSelectionBudget caps the number of explicit IDs a single selection may resolve.
const TargetSelectionBudget = 10000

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
type TargetSelectionCapability interface {
	ResolveTargetSelection(context.Context, TargetSelection, *common.DataScopeReq, bool) (*TargetSelectionResult, error)
	WithTargetTransaction(*gorm.DB) TargetSelectionCapability
}

func (c *deployCMDBCapability) WithTargetTransaction(tx *gorm.DB) TargetSelectionCapability {
	reader := c.bizScopeReader
	if owner, ok := reader.(interface {
		WithBizScopeTransaction(*gorm.DB) bizcap.BizScopeReader
	}); ok {
		reader = owner.WithBizScopeTransaction(tx)
	}
	return &deployCMDBCapability{db: tx, bizScopeReader: reader, selectionLock: true, integrationEnabled: c.integrationEnabled}
}

func (c *deployCMDBCapability) ResolveTargetSelection(ctx context.Context, req TargetSelection, scope *common.DataScopeReq, lock bool) (*TargetSelectionResult, error) {
	if c.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if req.BusinessScopeID == 0 || len(req.HostIDs)+len(req.GroupIDs)+len(req.Manual)+len(req.ExcludedIDs) > TargetSelectionBudget {
		return nil, ErrTargetSelectionInvalid
	}
	if !c.integrationOn("cmdb.bizscope.ownership") || c.bizScopeReader == nil {
		return nil, errors.New("business.module_governance.integration_disabled")
	}
	scopeRef, err := c.bizScopeReader.GetActive(ctx, req.BusinessScopeID, scope)
	if err != nil {
		return nil, ErrTargetSelectionInvalid
	}
	out := &TargetSelectionResult{Selection: req, ResolvedAt: time.Now().UTC(), Hosts: []SelectionHost{}, Sources: map[string]int{}}
	req.HostIDs = normalizeSelectionIDs(req.HostIDs, &out.DuplicateCount)
	req.GroupIDs = normalizeSelectionIDs(req.GroupIDs, &out.DuplicateCount)
	req.ExcludedIDs = normalizeSelectionIDs(req.ExcludedIDs, nil)
	out.Selection = req

	hosts, err := c.loadSelectionCandidateHosts(ctx, req, scope, lock)
	if err != nil {
		return nil, err
	}
	// Group metadata remains provider-owned; inherited conditions are included in
	// the revision, so editing a group after preview cannot silently change targets.
	groups, groupMap, err := c.selectionGroups(ctx, req.GroupIDs, lock)
	if err != nil {
		return nil, err
	}

	idx := buildSelectionHostIndex(hosts)
	acc := &selectionAccumulator{selected: make(map[uint64]string), out: out}
	acc.selectExplicitAndScopeHosts(req, idx)
	acc.selectGroupHosts(req.GroupIDs, groupMap, hosts)
	acc.selectManualHosts(req.Manual, idx)
	acc.finalizeSelectedHosts(req.ExcludedIDs, hosts)

	scopeVersion, err := computeSelectionScopeVersion(req, scopeRef, hosts, groups)
	if err != nil {
		return nil, err
	}
	out.ScopeVersion = scopeVersion
	return out, nil
}

// Explicit IDs only need their scoped rows. Dynamic group/scope selections and
// canonical IP ambiguity checks still require the bounded candidate scan.
// Every path keeps both DataScope and BizScope predicates before row locking.
func (c *deployCMDBCapability) loadSelectionCandidateHosts(
	ctx context.Context,
	req TargetSelection,
	scope *common.DataScopeReq,
	lock bool,
) ([]cmdbhost.Host, error) {
	query := c.db.WithContext(ctx).Model(&cmdbhost.Host{}).
		Scopes(cmdbTenantScope, database.WithDataScope(scope)).
		Where(businessScopeIDWhereClause, req.BusinessScopeID).
		Order(idAscOrder).
		Limit(TargetSelectionBudget + 1)
	if ids, bounded := selectionCandidateIDs(req); bounded {
		query = query.Where(idInWhereClause, ids)
	}
	if lock {
		query = query.Clauses(clause.Locking{Strength: "UPDATE"})
	}
	var hosts []cmdbhost.Host
	if err := query.Find(&hosts).Error; err != nil {
		return nil, err
	}
	if len(hosts) > TargetSelectionBudget {
		return nil, ErrTargetSelectionInvalid
	}
	return hosts, nil
}

type selectionHostIndex struct {
	hosts       []cmdbhost.Host
	byID        map[uint64]cmdbhost.Host
	byIP        map[string]cmdbhost.Host
	ambiguousIP map[string]bool
}

func buildSelectionHostIndex(hosts []cmdbhost.Host) selectionHostIndex {
	idx := selectionHostIndex{
		hosts:       hosts,
		byID:        make(map[uint64]cmdbhost.Host, len(hosts)),
		byIP:        make(map[string]cmdbhost.Host),
		ambiguousIP: make(map[string]bool),
	}
	for _, host := range hosts {
		idx.byID[host.ID] = host
		if address, err := netip.ParseAddr(strings.TrimSpace(host.IP)); err == nil {
			ip := address.Unmap().String()
			if _, duplicate := idx.byIP[ip]; duplicate {
				idx.ambiguousIP[ip] = true
			}
			idx.byIP[ip] = host
		}
	}
	return idx
}

type selectionAccumulator struct {
	selected map[uint64]string
	out      *TargetSelectionResult
}

func (a *selectionAccumulator) add(id uint64, source string) {
	if _, ok := a.selected[id]; ok {
		a.out.DuplicateCount++
		return
	}
	a.selected[id] = source
}

func (a *selectionAccumulator) selectExplicitAndScopeHosts(req TargetSelection, idx selectionHostIndex) {
	for _, id := range req.HostIDs {
		if _, ok := idx.byID[id]; !ok {
			a.out.UnavailableCount++
			continue
		}
		a.add(id, "host")
	}
	if req.IncludeScope {
		for _, host := range idx.hosts {
			a.add(host.ID, "scope")
		}
	}
}

func (a *selectionAccumulator) selectGroupHosts(groupIDs []uint64, groupMap map[uint64]cmdbgroup.Group, hosts []cmdbhost.Host) {
	for _, id := range groupIDs {
		group, valid := isAcyclicSelectionGroup(id, groupMap)
		if !valid {
			a.out.UnavailableCount++
			continue
		}
		a.addMatchingGroupHosts(conditionChainFromMap(group, groupMap), hosts)
	}
}

func (a *selectionAccumulator) addMatchingGroupHosts(chain []datatypes.JSON, hosts []cmdbhost.Host) {
	for _, host := range hosts {
		if groupConditionChainMatchesHost(chain, host.LabelValues) {
			a.add(host.ID, "group")
		}
	}
}

func isAcyclicSelectionGroup(id uint64, groupMap map[uint64]cmdbgroup.Group) (cmdbgroup.Group, bool) {
	group, ok := groupMap[id]
	if !ok {
		return cmdbgroup.Group{}, false
	}
	visited := make(map[uint64]bool)
	for node := group; node.ID != 0; {
		if visited[node.ID] {
			return cmdbgroup.Group{}, false
		}
		visited[node.ID] = true
		if node.ParentID == 0 {
			return group, true
		}
		next, exists := groupMap[node.ParentID]
		if !exists {
			return cmdbgroup.Group{}, false
		}
		node = next
	}
	return group, true
}

func (a *selectionAccumulator) selectManualHosts(manual []string, idx selectionHostIndex) {
	manualSeen := make(map[string]bool)
	for _, raw := range manual {
		value := strings.TrimSpace(raw)
		if len(value) > 128 || value == "" {
			a.out.UnavailableCount++
			continue
		}
		if manualSeen[value] {
			a.out.DuplicateCount++
			continue
		}
		manualSeen[value] = true
		host, found := resolveManualSelectionHost(value, idx)
		if !found {
			a.out.UnavailableCount++
			continue
		}
		a.add(host.ID, "manual")
	}
}

func resolveManualSelectionHost(value string, idx selectionHostIndex) (cmdbhost.Host, bool) {
	if addr, err := netip.ParseAddr(value); err == nil {
		ip := addr.Unmap().String()
		host, found := idx.byIP[ip]
		return host, found && !idx.ambiguousIP[ip]
	}
	if id, err := strconv.ParseUint(value, 10, 64); err == nil {
		host, found := idx.byID[id]
		return host, found
	}
	return cmdbhost.Host{}, false
}

func (a *selectionAccumulator) finalizeSelectedHosts(excludedIDs []uint64, hosts []cmdbhost.Host) {
	exclude := make(map[uint64]bool, len(excludedIDs))
	for _, id := range excludedIDs {
		exclude[id] = true
	}
	for _, host := range hosts {
		source, ok := a.selected[host.ID]
		if !ok {
			continue
		}
		if exclude[host.ID] {
			a.out.ExcludedCount++
			continue
		}
		if isIneligibleSelectionHostStatus(host.Status) {
			a.out.IneligibleCount++
			continue
		}
		a.out.Hosts = append(a.out.Hosts, SelectionHost{
			ID:              host.ID,
			Hostname:        host.Hostname,
			IP:              host.IP,
			Status:          host.Status,
			StateVersion:    host.StateVersion,
			BusinessScopeID: host.BusinessScopeID,
			Source:          source,
		})
		a.out.Sources[source]++
	}
}

func isIneligibleSelectionHostStatus(status string) bool {
	return status == "retired" || status == "pending" || status == "unassigned"
}

type targetSelectionScopeMaterial struct {
	Selection TargetSelection
	Scope     bizcap.BizScopeRef
	Hosts     []cmdbhost.Host
	Groups    []cmdbgroup.Group
}

// Include full authorized candidate facts, not just stateVersion: existing
// metadata edits may legitimately keep a lifecycle version unchanged.
func computeSelectionScopeVersion(
	req TargetSelection,
	scopeRef bizcap.BizScopeRef,
	hosts []cmdbhost.Host,
	groups []cmdbgroup.Group,
) (string, error) {
	material := targetSelectionScopeMaterial{
		Selection: req,
		Scope:     scopeRef,
		Hosts:     hosts,
		Groups:    groups,
	}
	bytes, err := json.Marshal(material)
	if err != nil {
		return "", err
	}
	digest := sha256.Sum256(bytes)
	return hex.EncodeToString(digest[:]), nil
}

// selectionCandidateIDs narrows explicit-ID selections without changing IP
// canonicalization or dynamic group membership semantics.
func selectionCandidateIDs(req TargetSelection) ([]uint64, bool) {
	if req.IncludeScope || len(req.GroupIDs) > 0 {
		return nil, false
	}
	ids := append([]uint64(nil), req.HostIDs...)
	for _, raw := range req.Manual {
		value := strings.TrimSpace(raw)
		if value == "" || len(value) > 128 {
			continue
		}
		if _, err := netip.ParseAddr(value); err == nil {
			return nil, false
		}
		if id, err := strconv.ParseUint(value, 10, 64); err == nil {
			ids = append(ids, id)
		}
	}
	return normalizeSelectionIDs(ids, nil), true
}

func normalizeSelectionIDs(ids []uint64, duplicates *int) []uint64 {
	seen := map[uint64]bool{}
	result := make([]uint64, 0, len(ids))
	for _, id := range ids {
		if id == 0 {
			continue
		}
		if seen[id] {
			if duplicates != nil {
				*duplicates++
			}
			continue
		}
		seen[id] = true
		result = append(result, id)
	}
	sort.Slice(result, func(i, j int) bool { return result[i] < result[j] })
	return result
}

// Read only tenant-visible groups and their referenced ancestors so unrelated
// catalog edits cannot invalidate a selection or acquire its locks.
func (c *deployCMDBCapability) selectionGroups(ctx context.Context, ids []uint64, lock bool) ([]cmdbgroup.Group, map[uint64]cmdbgroup.Group, error) {
	groups := []cmdbgroup.Group{}
	byID := map[uint64]cmdbgroup.Group{}
	seen := map[uint64]bool{}
	pending := ids
	for depth := 0; len(pending) > 0; depth++ {
		if depth >= 128 {
			return nil, nil, ErrTargetSelectionInvalid
		}
		queryIDs := collectUnseenGroupIDs(pending, seen)
		if len(queryIDs) == 0 {
			break
		}
		if len(seen) > TargetSelectionBudget {
			return nil, nil, ErrTargetSelectionInvalid
		}
		rows, err := c.fetchSelectionGroupBatch(ctx, queryIDs, lock)
		if err != nil {
			return nil, nil, err
		}
		groups, pending = appendLoadedGroupsAndParents(groups, byID, rows)
	}
	sort.Slice(groups, func(i, j int) bool { return groups[i].ID < groups[j].ID })
	return groups, byID, nil
}

func collectUnseenGroupIDs(pending []uint64, seen map[uint64]bool) []uint64 {
	queryIDs := make([]uint64, 0, len(pending))
	for _, id := range pending {
		if id != 0 && !seen[id] {
			seen[id] = true
			queryIDs = append(queryIDs, id)
		}
	}
	return queryIDs
}

func (c *deployCMDBCapability) fetchSelectionGroupBatch(ctx context.Context, queryIDs []uint64, lock bool) ([]cmdbgroup.Group, error) {
	query := c.db.WithContext(ctx).Scopes(cmdbTenantScope).Where(idInWhereClause, queryIDs).Order(idAscOrder)
	if lock {
		query = query.Clauses(clause.Locking{Strength: "UPDATE"})
	}
	var rows []cmdbgroup.Group
	if err := query.Find(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

func appendLoadedGroupsAndParents(
	groups []cmdbgroup.Group,
	byID map[uint64]cmdbgroup.Group,
	rows []cmdbgroup.Group,
) ([]cmdbgroup.Group, []uint64) {
	var nextPending []uint64
	for _, group := range rows {
		byID[group.ID] = group
		groups = append(groups, group)
		if group.ParentID != 0 {
			nextPending = append(nextPending, group.ParentID)
		}
	}
	return groups, nextPending
}
