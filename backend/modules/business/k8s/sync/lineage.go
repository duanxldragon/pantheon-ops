package sync

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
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

// QueryLineage resolves the cross-layer operational lineage chain:
// `BizScope -> App -> Deployment -> Node -> CMDB VM`.
func (e *SyncEngine) QueryLineage(ctx context.Context, q LineageQuery) (*LineageResponse, error) {
	if e == nil || e.db == nil {
		return nil, fmt.Errorf("database.not_initialized")
	}

	nodes := make([]LineageNode, 0, 16)
	edges := make([]LineageEdge, 0, 16)
	addedNode := make(map[string]struct{})
	addedEdge := make(map[string]struct{})

	addNode := func(n LineageNode) {
		if _, exists := addedNode[n.ID]; exists {
			return
		}
		addedNode[n.ID] = struct{}{}
		nodes = append(nodes, n)
	}
	addEdge := func(from, to, rel string) {
		key := from + "->" + to + ":" + rel
		if _, exists := addedEdge[key]; exists {
			return
		}
		addedEdge[key] = struct{}{}
		edges = append(edges, LineageEdge{From: from, To: to, Relation: rel})
	}

	// 1. Query Deployment skeleton states.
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

	scopeIDs := make(map[uint64]struct{})
	clusterIDs := make(map[uint64]struct{})
	for _, d := range deployments {
		if d.BusinessScopeID > 0 {
			scopeIDs[d.BusinessScopeID] = struct{}{}
		}
		if d.ClusterID > 0 {
			clusterIDs[d.ClusterID] = struct{}{}
		}
	}

	// 2. Resolve BizScopes through the injected capability contract (never cross-module SQL).
	scopeNames := make(map[uint64]bizcap.BizScopeRef)
	if len(scopeIDs) > 0 && e.scopeReader != nil {
		for id := range scopeIDs {
			if ref, err := e.scopeReader.GetActive(ctx, id, nil); err == nil && ref.ID > 0 {
				scopeNames[ref.ID] = ref
			}
		}
	}

	// 3. Resolve Cluster Nodes & CMDB VMs for matching clusters.
	nodesByCluster := make(map[uint64][]SyncResourceState)
	if len(clusterIDs) > 0 {
		cids := make([]uint64, 0, len(clusterIDs))
		for id := range clusterIDs {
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
	}

	var cmdbHosts []host.Host
	_ = e.Scoped(e.db.WithContext(ctx).Model(&host.Host{})).Find(&cmdbHosts).Error
	hostByIP := make(map[string]host.Host, len(cmdbHosts))
	hostByHostname := make(map[string]host.Host, len(cmdbHosts))
	for _, h := range cmdbHosts {
		if h.IP != "" {
			hostByIP[strings.TrimSpace(h.IP)] = h
		}
		if h.Hostname != "" {
			hostByHostname[strings.ToLower(strings.TrimSpace(h.Hostname))] = h
		}
	}

	// 4. Assemble BizScope -> App -> Deployment -> Node -> CMDB VM graph.
	for _, dep := range deployments {
		depNodeID := fmt.Sprintf("deployment:%d:%s/%s", dep.ClusterID, dep.Namespace, dep.ResourceName)
		addNode(LineageNode{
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
		addNode(LineageNode{
			ID:   appNodeID,
			Kind: "App",
			Name: appName,
			Metadata: map[string]any{
				"businessScopeId": dep.BusinessScopeID,
				"owner":           dep.Owner,
			},
		})
		addEdge(appNodeID, depNodeID, "deploys")

		if dep.BusinessScopeID > 0 {
			scopeNodeID := fmt.Sprintf("bizscope:%d", dep.BusinessScopeID)
			scopeName := fmt.Sprintf("scope-%d", dep.BusinessScopeID)
			scopeStatus := "active"
			if sc, ok := scopeNames[dep.BusinessScopeID]; ok {
				scopeName = sc.Name
				scopeStatus = sc.Status
			}
			addNode(LineageNode{
				ID:     scopeNodeID,
				Kind:   "BizScope",
				Name:   scopeName,
				Status: scopeStatus,
				Metadata: map[string]any{
					"businessScopeId": dep.BusinessScopeID,
				},
			})
			addEdge(scopeNodeID, appNodeID, "owns")
		}

		for _, k8sNode := range nodesByCluster[dep.ClusterID] {
			kNodeID := fmt.Sprintf("node:%d:%s", dep.ClusterID, k8sNode.ResourceName)
			var spec map[string]any
			_ = json.Unmarshal(k8sNode.ExternalSpecJSON, &spec)
			internalIP := strings.TrimSpace(fmt.Sprint(spec["internalIp"]))
			if internalIP == "<nil>" {
				internalIP = ""
			}
			addNode(LineageNode{
				ID:     kNodeID,
				Kind:   KindNode,
				Name:   k8sNode.ResourceName,
				Status: k8sNode.LifecycleState,
				Metadata: map[string]any{
					"clusterId":  dep.ClusterID,
					"internalIp": internalIP,
				},
			})
			addEdge(depNodeID, kNodeID, "scheduled_on_cluster_node")

			// Link K8s Node -> CMDB VM Host via InternalIP or Hostname.
			var matchedHost *host.Host
			if internalIP != "" {
				if h, ok := hostByIP[internalIP]; ok {
					matchedHost = &h
				}
			}
			if matchedHost == nil {
				if h, ok := hostByHostname[strings.ToLower(strings.TrimSpace(k8sNode.ResourceName))]; ok {
					matchedHost = &h
				}
			}
			if matchedHost != nil {
				vmNodeID := fmt.Sprintf("cmdb_vm:%d", matchedHost.ID)
				addNode(LineageNode{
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
				addEdge(kNodeID, vmNodeID, "backed_by_vm")
			}
		}
	}

	return &LineageResponse{
		Nodes: nodes,
		Edges: edges,
	}, nil
}
