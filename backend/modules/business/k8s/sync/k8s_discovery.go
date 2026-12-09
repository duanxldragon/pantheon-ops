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

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	networkingv1 "k8s.io/api/networking/v1"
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

	clusterVersion, clusterRes := discoverClusterSkeleton(clientset, source)
	result := &DiscoveryResult{
		Resources:      make([]DiscoveredResource, 0, 32),
		ClusterVersion: clusterVersion,
	}
	result.Resources = append(result.Resources, clusterRes)

	coreRes, err := a.discoverCoreClusterResources(ctx, clientset, source.TargetRefID)
	if err != nil {
		return nil, err
	}
	result.Resources = append(result.Resources, coreRes...)

	workloadRes, err := a.discoverWorkloadResources(ctx, clientset, source.TargetRefID)
	if err != nil {
		return nil, err
	}
	result.Resources = append(result.Resources, workloadRes...)

	netAndClaimRes, err := a.discoverNetworkAndClaimResources(ctx, clientset, source.TargetRefID)
	if err != nil {
		return nil, err
	}
	result.Resources = append(result.Resources, netAndClaimRes...)

	return result, nil
}

func discoverClusterSkeleton(clientset kubernetes.Interface, source *SyncSource) (string, DiscoveredResource) {
	clusterVersion := "unknown"
	if sv, err := clientset.Discovery().ServerVersion(); err == nil && sv != nil && strings.TrimSpace(sv.GitVersion) != "" {
		clusterVersion = sv.GitVersion
	}
	return clusterVersion, DiscoveredResource{
		Kind:          KindCluster,
		Name:          source.Name,
		ExternalUID:   fmt.Sprintf("cluster-%d", source.TargetRefID),
		OwnershipMode: OwnershipExternalAuthoritative,
		Spec: map[string]any{
			"clusterId":     source.TargetRefID,
			"serverVersion": clusterVersion,
			"endpoint":      source.Endpoint,
		},
	}
}

func (a *K8sDiscoveryAdapter) discoverCoreClusterResources(ctx context.Context, clientset kubernetes.Interface, clusterID uint64) ([]DiscoveredResource, error) {
	listOpts := metav1.ListOptions{}

	nodes, err := clientset.CoreV1().Nodes().List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list nodes: %w", err)
	}
	a.recordRV(clusterID, KindNode, nodes.ResourceVersion)
	out := make([]DiscoveredResource, 0, len(nodes.Items))
	for i := range nodes.Items {
		n := &nodes.Items[i]
		out = append(out, DiscoveredResource{
			Kind:            KindNode,
			Name:            n.Name,
			ExternalUID:     string(n.UID),
			ResourceVersion: n.ResourceVersion,
			OwnershipMode:   OwnershipExternalAuthoritative,
			ExternalLabels:  n.Labels,
			Spec: map[string]any{
				"internalIp":     extractNodeInternalIP(n),
				"hostname":       extractNodeHostname(n),
				"osImage":        n.Status.NodeInfo.OSImage,
				"kubeletVersion": n.Status.NodeInfo.KubeletVersion,
				"cpuCapacity":    n.Status.Capacity.Cpu().String(),
				"memoryCapacity": n.Status.Capacity.Memory().String(),
				"ready":          isNodeReadyCondition(n),
			},
		})
	}

	namespaces, err := clientset.CoreV1().Namespaces().List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list namespaces: %w", err)
	}
	a.recordRV(clusterID, KindNamespace, namespaces.ResourceVersion)
	for i := range namespaces.Items {
		ns := &namespaces.Items[i]
		out = append(out, DiscoveredResource{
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

	pvs, err := clientset.CoreV1().PersistentVolumes().List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list persistentvolumes: %w", err)
	}
	a.recordRV(clusterID, KindPV, pvs.ResourceVersion)
	for i := range pvs.Items {
		pv := &pvs.Items[i]
		out = append(out, DiscoveredResource{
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
	return out, nil
}

func (a *K8sDiscoveryAdapter) discoverWorkloadResources(ctx context.Context, clientset kubernetes.Interface, clusterID uint64) ([]DiscoveredResource, error) {
	listOpts := metav1.ListOptions{}

	deployments, err := clientset.AppsV1().Deployments(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list deployments: %w", err)
	}
	a.recordRV(clusterID, KindDeployment, deployments.ResourceVersion)
	out := make([]DiscoveredResource, 0, len(deployments.Items))
	for i := range deployments.Items {
		out = append(out, mapDeploymentResource(&deployments.Items[i]))
	}

	statefulSets, err := clientset.AppsV1().StatefulSets(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list statefulsets: %w", err)
	}
	a.recordRV(clusterID, KindStatefulSet, statefulSets.ResourceVersion)
	for i := range statefulSets.Items {
		out = append(out, mapStatefulSetResource(&statefulSets.Items[i]))
	}

	daemonSets, err := clientset.AppsV1().DaemonSets(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list daemonsets: %w", err)
	}
	a.recordRV(clusterID, KindDaemonSet, daemonSets.ResourceVersion)
	for i := range daemonSets.Items {
		ds := &daemonSets.Items[i]
		out = append(out, DiscoveredResource{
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
	return out, nil
}

func mapDeploymentResource(d *appsv1.Deployment) DiscoveredResource {
	replicas := int32(1)
	if d.Spec.Replicas != nil {
		replicas = *d.Spec.Replicas
	}
	images := make([]string, 0, len(d.Spec.Template.Spec.Containers))
	for _, ctr := range d.Spec.Template.Spec.Containers {
		images = append(images, ctr.Image)
	}
	return DiscoveredResource{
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
	}
}

func mapStatefulSetResource(s *appsv1.StatefulSet) DiscoveredResource {
	replicas := int32(1)
	if s.Spec.Replicas != nil {
		replicas = *s.Spec.Replicas
	}
	return DiscoveredResource{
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
	}
}

func (a *K8sDiscoveryAdapter) discoverNetworkAndClaimResources(ctx context.Context, clientset kubernetes.Interface, clusterID uint64) ([]DiscoveredResource, error) {
	listOpts := metav1.ListOptions{}

	services, err := clientset.CoreV1().Services(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list services: %w", err)
	}
	a.recordRV(clusterID, KindService, services.ResourceVersion)
	out := make([]DiscoveredResource, 0, len(services.Items))
	for i := range services.Items {
		svc := &services.Items[i]
		out = append(out, DiscoveredResource{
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

	ingresses, err := clientset.NetworkingV1().Ingresses(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list ingresses: %w", err)
	}
	a.recordRV(clusterID, KindIngress, ingresses.ResourceVersion)
	for i := range ingresses.Items {
		out = append(out, mapIngressResource(&ingresses.Items[i]))
	}

	pvcs, err := clientset.CoreV1().PersistentVolumeClaims(metav1.NamespaceAll).List(ctx, listOpts)
	if err != nil {
		return nil, fmt.Errorf("list persistentvolumeclaims: %w", err)
	}
	a.recordRV(clusterID, KindPVC, pvcs.ResourceVersion)
	for i := range pvcs.Items {
		out = append(out, mapPVCResource(&pvcs.Items[i]))
	}
	return out, nil
}

func mapIngressResource(ing *networkingv1.Ingress) DiscoveredResource {
	hosts := make([]string, 0, len(ing.Spec.Rules))
	for _, r := range ing.Spec.Rules {
		if r.Host != "" {
			hosts = append(hosts, r.Host)
		}
	}
	return DiscoveredResource{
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
	}
}

func mapPVCResource(pvc *corev1.PersistentVolumeClaim) DiscoveredResource {
	storageClass := ""
	if pvc.Spec.StorageClassName != nil {
		storageClass = *pvc.Spec.StorageClassName
	}
	return DiscoveredResource{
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
	}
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

	drainSkeletonWatchEvents(ctx, w.ResultChan(), debounceInterval, onEvent)
	return nil
}

func drainSkeletonWatchEvents(ctx context.Context, ch <-chan watch.Event, debounceInterval time.Duration, onEvent func(ctx context.Context)) {
	var lastTrigger time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case ev, ok := <-ch:
			if !ok {
				return
			}
			if shouldTriggerSkeletonWatch(ev, lastTrigger, debounceInterval) {
				lastTrigger = time.Now()
				invokeWatchCallback(ctx, onEvent)
			}
		}
	}
}

func shouldTriggerSkeletonWatch(ev watch.Event, lastTrigger time.Time, debounceInterval time.Duration) bool {
	switch ev.Type {
	case watch.Added, watch.Modified, watch.Deleted:
		return time.Since(lastTrigger) >= debounceInterval
	default:
		return false
	}
}

func invokeWatchCallback(ctx context.Context, onEvent func(ctx context.Context)) {
	if onEvent != nil {
		onEvent(ctx)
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
