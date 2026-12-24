package sync

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
)

// LineageQuery filters the `BizScope -> App -> Deployment -> Node -> CMDB VM`
// resource lineage graph.
type LineageQuery struct {
	BusinessScopeID uint64 `form:"businessScopeId"`
	ClusterID       uint64 `form:"clusterId"`
	AppName         string `form:"appName"`
	DeploymentName  string `form:"deploymentName"`
}

// LineageNode represents one entity in the lineage topology graph.
type LineageNode struct {
	ID       string         `json:"id"`
	Kind     string         `json:"kind"`
	Name     string         `json:"name"`
	Status   string         `json:"status,omitempty"`
	Metadata map[string]any `json:"metadata,omitempty"`
}

// LineageEdge represents a directed relationship between two lineage nodes.
type LineageEdge struct {
	From     string `json:"from"`
	To       string `json:"to"`
	Relation string `json:"relation"`
}

// LineageResponse returns the complete graph spanning
// `BizScope -> App -> Deployment -> Node -> CMDB VM`.
type LineageResponse struct {
	Nodes []LineageNode `json:"nodes"`
	Edges []LineageEdge `json:"edges"`
}

type lineageGraphBuilder struct {
	nodes     []LineageNode
	edges     []LineageEdge
	addedNode map[string]struct{}
	addedEdge map[string]struct{}
}

func newLineageGraphBuilder() *lineageGraphBuilder {
	return &lineageGraphBuilder{
		nodes:     make([]LineageNode, 0, 16),
		edges:     make([]LineageEdge, 0, 16),
		addedNode: make(map[string]struct{}),
		addedEdge: make(map[string]struct{}),
	}
}

func (b *lineageGraphBuilder) addNode(n LineageNode) {
	if _, exists := b.addedNode[n.ID]; exists {
		return
	}
	b.addedNode[n.ID] = struct{}{}
	b.nodes = append(b.nodes, n)
}

func (b *lineageGraphBuilder) addEdge(from, to, rel string) {
	key := from + "->" + to + ":" + rel
	if _, exists := b.addedEdge[key]; exists {
		return
	}
	b.addedEdge[key] = struct{}{}
	b.edges = append(b.edges, LineageEdge{From: from, To: to, Relation: rel})
}

// QueryLineage resolves the cross-layer operational lineage chain:
// `BizScope -> App -> Deployment -> Node -> CMDB VM`.
func (e *SyncEngine) QueryLineage(ctx context.Context, q LineageQuery) (*LineageResponse, error) {
	if e == nil || e.db == nil {
		return nil, fmt.Errorf("database.not_initialized")
	}

	deployments, err := e.queryLineageDeployments(ctx, q)
	if err != nil {
		return nil, err
	}

	scopeNames := e.resolveLineageBizScopes(ctx, deployments)
	nodesByCluster := e.resolveLineageClusterNodes(ctx, deployments)
	hostByIP, hostByHostname := e.loadCMDBHostIndex(ctx)

	builder := newLineageGraphBuilder()
	for _, dep := range deployments {
		appendDeploymentLineage(builder, dep, scopeNames, nodesByCluster[dep.ClusterID], hostByIP, hostByHostname)
	}

	return &LineageResponse{
		Nodes: builder.nodes,
		Edges: builder.edges,
	}, nil
}

func (e *SyncEngine) queryLineageDeployments(ctx context.Context, q LineageQuery) ([]SyncResourceState, error) {
	depQ := e.Scoped(e.db.WithContext(ctx).Model(&SyncResourceState{})).
		Where("resource_kind = ? AND lifecycle_state != ?", KindDeployment, LifecycleDeleted)
	if q.BusinessScopeID > 0 {
		depQ = depQ.Where("business_scope_id = ?", q.BusinessScopeID)
	}
	if q.ClusterID > 0 {
		depQ = depQ.Where("cluster_id = ?", q.ClusterID)
	}
	if strings.TrimSpace(q.AppName) != "" {
		depQ = depQ.Where("app_name = ?", strings.TrimSpace(q.AppName))
	}
	if strings.TrimSpace(q.DeploymentName) != "" {
		depQ = depQ.Where("resource_name = ?", strings.TrimSpace(q.DeploymentName))
	}
	var deployments []SyncResourceState
	if err := depQ.Order("id ASC").Limit(200).Find(&deployments).Error; err != nil {
		return nil, err
	}
	return deployments, nil
}

func (e *SyncEngine) resolveLineageBizScopes(ctx context.Context, deployments []SyncResourceState) map[uint64]bizcap.BizScopeRef {
	scopeNames := make(map[uint64]bizcap.BizScopeRef)
	if e.scopeReader == nil {
		return scopeNames
	}
	seen := make(map[uint64]struct{})
	for _, d := range deployments {
		if d.BusinessScopeID == 0 {
			continue
		}
		if _, ok := seen[d.BusinessScopeID]; ok {
			continue
		}
		seen[d.BusinessScopeID] = struct{}{}
		if ref, err := e.scopeReader.GetActive(ctx, d.BusinessScopeID, nil); err == nil && ref.ID > 0 {
			scopeNames[ref.ID] = ref
		}
	}
	return scopeNames
}

func (e *SyncEngine) resolveLineageClusterNodes(ctx context.Context, deployments []SyncResourceState) map[uint64][]SyncResourceState {
	nodesByCluster := make(map[uint64][]SyncResourceState)
	clusterIDSet := make(map[uint64]struct{})
	for _, d := range deployments {
		if d.ClusterID > 0 {
			clusterIDSet[d.ClusterID] = struct{}{}
		}
	}
	if len(clusterIDSet) == 0 {
		return nodesByCluster
	}
	cids := make([]uint64, 0, len(clusterIDSet))
	for id := range clusterIDSet {
		cids = append(cids, id)
	}
	var clusterNodes []SyncResourceState
	if err := e.Scoped(e.db.WithContext(ctx).Model(&SyncResourceState{})).
		Where("resource_kind = ? AND cluster_id IN ? AND lifecycle_state != ?", KindNode, cids, LifecycleDeleted).
		Find(&clusterNodes).Error; err == nil {
		for _, n := range clusterNodes {
			nodesByCluster[n.ClusterID] = append(nodesByCluster[n.ClusterID], n)
		}
	}
	return nodesByCluster
}

func (e *SyncEngine) loadCMDBHostIndex(ctx context.Context) (map[string]bizcap.CMDBHostSnapshot, map[string]bizcap.CMDBHostSnapshot) {
	hostByIP := make(map[string]bizcap.CMDBHostSnapshot)
	hostByHostname := make(map[string]bizcap.CMDBHostSnapshot)
	if e.hostDiscovery == nil || !e.discoveryIntegrationEnabled() {
		return hostByIP, hostByHostname
	}
	cmdbHosts, err := e.hostDiscovery.ListHostSnapshots(ctx, e.TenantCtx)
	if err != nil {
		return hostByIP, hostByHostname
	}
	for _, h := range cmdbHosts {
		if h.IP != "" {
			hostByIP[strings.TrimSpace(h.IP)] = h
		}
		if h.Hostname != "" {
			hostByHostname[strings.ToLower(strings.TrimSpace(h.Hostname))] = h
		}
	}
	return hostByIP, hostByHostname
}

func appendDeploymentLineage(
	b *lineageGraphBuilder,
	dep SyncResourceState,
	scopeNames map[uint64]bizcap.BizScopeRef,
	clusterNodes []SyncResourceState,
	hostByIP, hostByHostname map[string]bizcap.CMDBHostSnapshot,
) {
	depNodeID := fmt.Sprintf("deployment:%d:%s/%s", dep.ClusterID, dep.Namespace, dep.ResourceName)
	b.addNode(LineageNode{
		ID:     depNodeID,
		Kind:   KindDeployment,
		Name:   dep.ResourceName,
		Status: dep.LifecycleState,
		Metadata: map[string]any{
			"clusterId": dep.ClusterID,
			"namespace": dep.Namespace,
			"owner":     dep.Owner,
		},
	})

	appName := strings.TrimSpace(dep.AppName)
	if appName == "" {
		appName = dep.ResourceName
	}
	appNodeID := fmt.Sprintf("app:%d:%s", dep.BusinessScopeID, appName)
	b.addNode(LineageNode{
		ID:   appNodeID,
		Kind: "App",
		Name: appName,
		Metadata: map[string]any{
			"businessScopeId": dep.BusinessScopeID,
			"owner":           dep.Owner,
		},
	})
	b.addEdge(appNodeID, depNodeID, "deploys")

	if dep.BusinessScopeID > 0 {
		appendBizScopeLineage(b, dep.BusinessScopeID, appNodeID, scopeNames)
	}

	for _, k8sNode := range clusterNodes {
		appendClusterNodeAndVMLineage(b, depNodeID, dep.ClusterID, k8sNode, hostByIP, hostByHostname)
	}
}

func appendBizScopeLineage(b *lineageGraphBuilder, scopeID uint64, appNodeID string, scopeNames map[uint64]bizcap.BizScopeRef) {
	scopeNodeID := fmt.Sprintf("bizscope:%d", scopeID)
	scopeName := fmt.Sprintf("scope-%d", scopeID)
	scopeStatus := "active"
	if sc, ok := scopeNames[scopeID]; ok {
		scopeName = sc.Name
		scopeStatus = sc.Status
	}
	b.addNode(LineageNode{
		ID:     scopeNodeID,
		Kind:   "BizScope",
		Name:   scopeName,
		Status: scopeStatus,
		Metadata: map[string]any{
			"businessScopeId": scopeID,
		},
	})
	b.addEdge(scopeNodeID, appNodeID, "owns")
}

func appendClusterNodeAndVMLineage(
	b *lineageGraphBuilder,
	depNodeID string,
	clusterID uint64,
	k8sNode SyncResourceState,
	hostByIP, hostByHostname map[string]bizcap.CMDBHostSnapshot,
) {
	kNodeID := fmt.Sprintf("node:%d:%s", clusterID, k8sNode.ResourceName)
	var spec map[string]any
	_ = json.Unmarshal(k8sNode.ExternalSpecJSON, &spec)
	internalIP := strings.TrimSpace(fmt.Sprint(spec["internalIp"]))
	if internalIP == "<nil>" {
		internalIP = ""
	}
	b.addNode(LineageNode{
		ID:     kNodeID,
		Kind:   KindNode,
		Name:   k8sNode.ResourceName,
		Status: k8sNode.LifecycleState,
		Metadata: map[string]any{
			"clusterId":  clusterID,
			"internalIp": internalIP,
		},
	})
	b.addEdge(depNodeID, kNodeID, "scheduled_on_cluster_node")

	matchedHost := matchCMDBHostForK8sNode(internalIP, k8sNode.ResourceName, hostByIP, hostByHostname)
	if matchedHost == nil {
		return
	}
	vmNodeID := fmt.Sprintf("cmdb_vm:%d", matchedHost.ID)
	b.addNode(LineageNode{
		ID:     vmNodeID,
		Kind:   "CMDB_VM",
		Name:   matchedHost.Hostname,
		Status: matchedHost.ConnectivityState,
		Metadata: map[string]any{
			"hostId":         matchedHost.ID,
			"ip":             matchedHost.IP,
			"lifecycleState": matchedHost.LifecycleState,
		},
	})
	b.addEdge(kNodeID, vmNodeID, "backed_by_vm")
}

func matchCMDBHostForK8sNode(internalIP, nodeName string, hostByIP, hostByHostname map[string]bizcap.CMDBHostSnapshot) *bizcap.CMDBHostSnapshot {
	if internalIP != "" {
		if h, ok := hostByIP[internalIP]; ok {
			return &h
		}
	}
	if h, ok := hostByHostname[strings.ToLower(strings.TrimSpace(nodeName))]; ok {
		return &h
	}
	return nil
}
