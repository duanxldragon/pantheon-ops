package sync

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	k8spkg "github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/pkg"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/watch"
	"k8s.io/client-go/kubernetes"
)

// DiscoveryResult is the output of one adapter discovery run.
type DiscoveryResult struct {
	Resources              []DiscoveredResource
	RejectedHighChurnCount int
	ClusterVersion         string
}

// DiscoveryAdapter abstracts resource discovery across K8s clusters, CMDB VMs,
// MySQL, and Redis middleware sources.
type DiscoveryAdapter interface {
	SourceType() string
	Discover(ctx context.Context, source *SyncSource) (*DiscoveryResult, error)
}

// K8sClientResolver resolves a Kubernetes client for a (tenant, cluster) pair.
type K8sClientResolver interface {
	ClientForCluster(ctx context.Context, tenantID, clusterID uint64) (kubernetes.Interface, error)
}

type clusterServiceResolver struct {
	clusterSvc *cluster.ClusterService
}

func (r clusterServiceResolver) ClientForCluster(ctx context.Context, tenantID, clusterID uint64) (kubernetes.Interface, error) {
	if r.clusterSvc == nil {
		return nil, errors.New("sync.k8s.cluster_service_not_configured")
	}
	tctx := &tenant.Context{TenantID: tenantID, Mode: tenant.ModeMulti}
	if tenantID == 0 {
		tctx = &tenant.Context{TenantID: 0, Mode: tenant.ModeCompat}
	}
	ctrlCtx := k8spkg.WithoutImpersonationIdentity(ctx)
	return r.clusterSvc.WithTenantContext(tctx).GetClientsetWithContext(ctrlCtx, clusterID, nil)
}

// K8sDiscoveryAdapter discovers ONLY low-frequency Kubernetes skeleton
// resources (`Cluster`, `Node`, `Namespace`, `Deployment`, `StatefulSet`,
// `DaemonSet`, `Service`, `Ingress`, `PersistentVolume`,
// `PersistentVolumeClaim`) via List + ResourceVersion tracking, with an
// optional low-frequency Watch switch.
//
// High-churn resources (`Pod`, `Event`) are STRICTLY excluded and NEVER
// written to CMDB or `biz_sync_resource_state`.
type K8sDiscoveryAdapter struct {
	resolver K8sClientResolver

	rvMu          sync.RWMutex
	lastRVByScope map[string]string
}

// NewK8sDiscoveryAdapter creates a Kubernetes skeleton discovery adapter.
func NewK8sDiscoveryAdapter(clusterSvc *cluster.ClusterService, resolver K8sClientResolver) *K8sDiscoveryAdapter {
	if resolver == nil && clusterSvc != nil {
		resolver = clusterServiceResolver{clusterSvc: clusterSvc}
	}
	return &K8sDiscoveryAdapter{
		resolver:      resolver,
		lastRVByScope: make(map[string]string),
	}
}

// SourceType implements DiscoveryAdapter.
func (a *K8sDiscoveryAdapter) SourceType() string {
	return SourceTypeK8sCluster
}

// Discover performs List + ResourceVersion skeleton discovery on the cluster.
// It deliberately never lists or stores `Pod` or `Event` objects.
func (a *K8sDiscoveryAdapter) Discover(ctx context.Context, source *SyncSource) (*DiscoveryResult, error) {
	if source == nil || source.TargetRefID == 0 {
		return nil, errors.New("sync.k8s.cluster_id_required")
	}
	if a.resolver == nil {
		return nil, errors.New("sync.k8s.client_resolver_not_configured")
	}
	clientset, err := a.resolver.ClientForCluster(ctx, source.TenantID, source.TargetRefID)
	if err != nil {
		return nil, err
	}

	result := &DiscoveryResult{
		Resources: make([]DiscoveredResource, 0, 32),
	}

	// 1. Cluster metadata skeleton
	clusterVersion := "unknown"
	if sv, err := clientset.Discovery().ServerVersion(); err == nil && sv != nil && strings.TrimSpace(sv.GitVersion) != "" {
		clusterVersion = sv.GitVersion
	}
	result.ClusterVersion = clusterVersion
	result.Resources = append(result.Resources, DiscoveredResource{
		Kind:          KindCluster,
		Name:          source.Name,
		ExternalUID:   fmt.Sprintf("cluster-%d", source.TargetRefID),
		OwnershipMode: OwnershipExternalAuthoritative,
		Spec: map[string]any{
			"clusterId":     source.TargetRefID,
			"serverVersion": clusterVersion,
			"endpoint":      source.Endpoint,
		},
	})

	listOpts := metav1.ListOptions{}

	// 2. Nodes
	nodes, err := clientset.CoreV1().Nodes().List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list nodes: %w", err)
	}
	a.recordRV(source.TargetRefID, KindNode, nodes.ResourceVersion)
	for _, n := range nodes.Items {
		result.Resources = append(result.Resources, DiscoveredResource{
			Kind:            KindNode,
			Name:            n.Name,
			ExternalUID:     string(n.UID),
			ResourceVersion: n.ResourceVersion,
			OwnershipMode:   OwnershipExternalAuthoritative,
			ExternalLabels:  n.Labels,
			Spec: map[string]any{
				"internalIp":     extractNodeInternalIP(&n),
				"hostname":       extractNodeHostname(&n),
				"osImage":        n.Status.NodeInfo.OSImage,
				"kubeletVersion": n.Status.NodeInfo.KubeletVersion,
				"cpuCapacity":    n.Status.Capacity.Cpu().String(),
				"memoryCapacity": n.Status.Capacity.Memory().String(),
				"ready":          isNodeReadyCondition(&n),
			},
		})
	}

	// 3. Namespaces
	namespaces, err := clientset.CoreV1().Namespaces().List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list namespaces: %w", err)
	}
	a.recordRV(source.TargetRefID, KindNamespace, namespaces.ResourceVersion)
	for _, ns := range namespaces.Items {
		result.Resources = append(result.Resources, DiscoveredResource{
			Kind:            KindNamespace,
			Name:            ns.Name,
			ExternalUID:     string(ns.UID),
			ResourceVersion: ns.ResourceVersion,
			OwnershipMode:   OwnershipExternalAuthoritative,
			ExternalLabels:  ns.Labels,
			Spec: map[string]any{
				"phase": string(ns.Status.Phase),
			},
		})
	}

	// 4. Deployments
	deployments, err := clientset.AppsV1().Deployments(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list deployments: %w", err)
	}
	a.recordRV(source.TargetRefID, KindDeployment, deployments.ResourceVersion)
	for _, d := range deployments.Items {
		replicas := int32(1)
		if d.Spec.Replicas != nil {
			replicas = *d.Spec.Replicas
		}
		images := make([]string, 0, len(d.Spec.Template.Spec.Containers))
		for _, ctr := range d.Spec.Template.Spec.Containers {
			images = append(images, ctr.Image)
		}
		result.Resources = append(result.Resources, DiscoveredResource{
			Kind:            KindDeployment,
			Namespace:       d.Namespace,
			Name:            d.Name,
			ExternalUID:     string(d.UID),
			ResourceVersion: d.ResourceVersion,
			OwnershipMode:   OwnershipExternalAuthoritative,
			ExternalLabels:  d.Labels,
			Spec: map[string]any{
				"replicas":          replicas,
				"readyReplicas":     d.Status.ReadyReplicas,
				"availableReplicas": d.Status.AvailableReplicas,
				"images":            images,
				"nodeSelector":      d.Spec.Template.Spec.NodeSelector,
			},
		})
	}

	// 5. StatefulSets
	statefulSets, err := clientset.AppsV1().StatefulSets(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list statefulsets: %w", err)
	}
	a.recordRV(source.TargetRefID, KindStatefulSet, statefulSets.ResourceVersion)
	for _, s := range statefulSets.Items {
		replicas := int32(1)
		if s.Spec.Replicas != nil {
			replicas = *s.Spec.Replicas
		}
		result.Resources = append(result.Resources, DiscoveredResource{
			Kind:            KindStatefulSet,
			Namespace:       s.Namespace,
			Name:            s.Name,
			ExternalUID:     string(s.UID),
			ResourceVersion: s.ResourceVersion,
			OwnershipMode:   OwnershipExternalAuthoritative,
			ExternalLabels:  s.Labels,
			Spec: map[string]any{
				"replicas":      replicas,
				"readyReplicas": s.Status.ReadyReplicas,
				"serviceName":   s.Spec.ServiceName,
			},
		})
	}

	// 6. DaemonSets
	daemonSets, err := clientset.AppsV1().DaemonSets(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list daemonsets: %w", err)
	}
	a.recordRV(source.TargetRefID, KindDaemonSet, daemonSets.ResourceVersion)
	for _, ds := range daemonSets.Items {
		result.Resources = append(result.Resources, DiscoveredResource{
			Kind:            KindDaemonSet,
			Namespace:       ds.Namespace,
			Name:            ds.Name,
			ExternalUID:     string(ds.UID),
			ResourceVersion: ds.ResourceVersion,
			OwnershipMode:   OwnershipExternalAuthoritative,
			ExternalLabels:  ds.Labels,
			Spec: map[string]any{
				"desiredNumberScheduled": ds.Status.DesiredNumberScheduled,
				"numberReady":            ds.Status.NumberReady,
			},
		})
	}

	// 7. Services
	services, err := clientset.CoreV1().Services(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list services: %w", err)
	}
	a.recordRV(source.TargetRefID, KindService, services.ResourceVersion)
	for _, svc := range services.Items {
		result.Resources = append(result.Resources, DiscoveredResource{
			Kind:            KindService,
			Namespace:       svc.Namespace,
			Name:            svc.Name,
			ExternalUID:     string(svc.UID),
			ResourceVersion: svc.ResourceVersion,
			OwnershipMode:   OwnershipExternalAuthoritative,
			ExternalLabels:  svc.Labels,
			Spec: map[string]any{
				"type":      string(svc.Spec.Type),
				"clusterIp": svc.Spec.ClusterIP,
			},
		})
	}

	// 8. Ingresses
	ingresses, err := clientset.NetworkingV1().Ingresses(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list ingresses: %w", err)
	}
	a.recordRV(source.TargetRefID, KindIngress, ingresses.ResourceVersion)
	for _, ing := range ingresses.Items {
		hosts := make([]string, 0, len(ing.Spec.Rules))
		for _, r := range ing.Spec.Rules {
			if r.Host != "" {
				hosts = append(hosts, r.Host)
			}
		}
		result.Resources = append(result.Resources, DiscoveredResource{
			Kind:            KindIngress,
			Namespace:       ing.Namespace,
			Name:            ing.Name,
			ExternalUID:     string(ing.UID),
			ResourceVersion: ing.ResourceVersion,
			OwnershipMode:   OwnershipExternalAuthoritative,
			ExternalLabels:  ing.Labels,
			Spec: map[string]any{
				"hosts": hosts,
			},
		})
	}

	// 9. PersistentVolumes
	pvs, err := clientset.CoreV1().PersistentVolumes().List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list persistentvolumes: %w", err)
	}
	a.recordRV(source.TargetRefID, KindPV, pvs.ResourceVersion)
	for _, pv := range pvs.Items {
		result.Resources = append(result.Resources, DiscoveredResource{
			Kind:            KindPV,
			Name:            pv.Name,
			ExternalUID:     string(pv.UID),
			ResourceVersion: pv.ResourceVersion,
			OwnershipMode:   OwnershipExternalAuthoritative,
			ExternalLabels:  pv.Labels,
			Spec: map[string]any{
				"phase":        string(pv.Status.Phase),
				"storageClass": pv.Spec.StorageClassName,
				"capacity":     pv.Spec.Capacity.Storage().String(),
			},
		})
	}

	// 10. PersistentVolumeClaims
	pvcs, err := clientset.CoreV1().PersistentVolumeClaims(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list persistentvolumeclaims: %w", err)
	}
	a.recordRV(source.TargetRefID, KindPVC, pvcs.ResourceVersion)
	for _, pvc := range pvcs.Items {
		storageClass := ""
		if pvc.Spec.StorageClassName != nil {
			storageClass = *pvc.Spec.StorageClassName
		}
		result.Resources = append(result.Resources, DiscoveredResource{
			Kind:            KindPVC,
			Namespace:       pvc.Namespace,
			Name:            pvc.Name,
			ExternalUID:     string(pvc.UID),
			ResourceVersion: pvc.ResourceVersion,
			OwnershipMode:   OwnershipExternalAuthoritative,
			ExternalLabels:  pvc.Labels,
			Spec: map[string]any{
				"phase":        string(pvc.Status.Phase),
				"storageClass": storageClass,
				"volumeName":   pvc.Spec.VolumeName,
			},
		})
	}

	return result, nil
}

// WatchSkeletonLowFreq optionally starts a debounced, low-frequency Watch on
// Deployment/Node changes when `source.WatchEnabled` is true, calling onEvent
// at most once per debounceInterval to trigger a clean List+RV reconciliation.
func (a *K8sDiscoveryAdapter) WatchSkeletonLowFreq(ctx context.Context, source *SyncSource, debounceInterval time.Duration, onEvent func(ctx context.Context)) error {
	if source == nil || !source.WatchEnabled {
		return nil
	}
	if debounceInterval <= 0 {
		debounceInterval = 10 * time.Second
	}
	clientset, err := a.resolver.ClientForCluster(ctx, source.TenantID, source.TargetRefID)
	if err != nil {
		return err
	}
	rv := a.LastResourceVersion(source.TargetRefID, KindDeployment)
	w, err := clientset.AppsV1().Deployments(metav1.NamespaceAll).Watch(ctx, metav1.ListOptions{ResourceVersion: rv})
	if err != nil {
		return err
	}
	defer w.Stop()

	var lastTrigger time.Time
	for {
		select {
		case <-ctx.Done():
			return nil
		case ev, ok := <-w.ResultChan():
			if !ok {
				return nil
			}
			if ev.Type == watch.Added || ev.Type == watch.Modified || ev.Type == watch.Deleted {
				if time.Since(lastTrigger) >= debounceInterval {
					lastTrigger = time.Now()
					if onEvent != nil {
						onEvent(ctx)
					}
				}
			}
		}
	}
}

// LastResourceVersion returns the last observed Kubernetes ResourceVersion for
// a (clusterID, kind) pair.
func (a *K8sDiscoveryAdapter) LastResourceVersion(clusterID uint64, kind string) string {
	a.rvMu.RLock()
	defer a.rvMu.RUnlock()
	return a.lastRVByScope[fmt.Sprintf("%d:%s", clusterID, kind)]
}

func (a *K8sDiscoveryAdapter) recordRV(clusterID uint64, kind, rv string) {
	if strings.TrimSpace(rv) == "" {
		return
	}
	a.rvMu.Lock()
	a.lastRVByScope[fmt.Sprintf("%d:%s", clusterID, kind)] = rv
	a.rvMu.Unlock()
}

func extractNodeInternalIP(node *corev1.Node) string {
	for _, addr := range node.Status.Addresses {
		if addr.Type == corev1.NodeInternalIP {
			return addr.Address
		}
	}
	return ""
}

func extractNodeHostname(node *corev1.Node) string {
	for _, addr := range node.Status.Addresses {
		if addr.Type == corev1.NodeHostName {
			return addr.Address
		}
	}
	return node.Name
}

func isNodeReadyCondition(node *corev1.Node) bool {
	for _, cond := range node.Status.Conditions {
		if cond.Type == corev1.NodeReady {
			return cond.Status == corev1.ConditionTrue
		}
	}
	return false
}
