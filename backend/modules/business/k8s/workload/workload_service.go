package workload

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/namespace"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/pkg"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/client-go/kubernetes"
)

const (
	syncTimeout                = 30 * time.Second
	workloadKindDeployment     = "deployment"
	workloadKindStatefulSet    = "statefulset"
	workloadKindDaemonSet      = "daemonset"
	msgResourceVersionConflict = "k8s.workload.resource_version_conflict"
	msgUnsupportedKind         = "k8s.workload.unsupported_kind"
)

// WorkloadService reads and mutates Kubernetes workloads through client-go.
//
//nolint:revive // retained as the public service name for this package.
type WorkloadService struct {
	clusterSvc   *cluster.ClusterService
	namespaceSvc *namespace.NamespaceService
}

// NewWorkloadService creates a Kubernetes workload service.
func NewWorkloadService(clusterSvc *cluster.ClusterService, namespaceSvc *namespace.NamespaceService) *WorkloadService {
	return &WorkloadService{clusterSvc: clusterSvc, namespaceSvc: namespaceSvc}
}

// WithTenantContext rebinds the cluster and namespace services to the request tenant.
func (s *WorkloadService) WithTenantContext(ctx *tenant.Context) *WorkloadService {
	clone := *s
	if s.clusterSvc != nil {
		clone.clusterSvc = s.clusterSvc.WithTenantContext(ctx)
	}
	if s.namespaceSvc != nil {
		clone.namespaceSvc = s.namespaceSvc.WithTenantContext(ctx)
	}
	return &clone
}

// RequireLogAccess proves the namespace is bound to the scoped cluster owner
// before a log stream is opened; log visibility itself stays gated by the
// platform permission on the route.
func (s *WorkloadService) RequireLogAccess(ctx context.Context, clusterID uint64, namespaceName string, dataScope *common.DataScopeReq) error {
	return s.namespaceSvc.RequireReadForClusterWithContext(ctx, clusterID, namespaceName, dataScope)
}

// DashboardWorkloadItem is the compact sample row rendered by the Ops home dashboard widget.
type DashboardWorkloadItem struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Namespace string `json:"namespace"`
	Status    string `json:"status"`
}

// DashboardWorkloadSummary matches the frontend k8s workloads dashboard widget contract.
type DashboardWorkloadSummary struct {
	SampledAt       string                  `json:"sampledAt"`
	Partial         bool                    `json:"partial"`
	ClusterID       uint64                  `json:"clusterId,omitempty"`
	BusinessScopeID uint64                  `json:"businessScopeId,omitempty"`
	Items           []DashboardWorkloadItem `json:"items"`
}

func selectDashboardCluster(clusters []cluster.ClusterResponse) cluster.ClusterResponse {
	for _, item := range clusters {
		if strings.EqualFold(item.Status, "healthy") {
			return item
		}
	}
	return clusters[0]
}

// DashboardSummary samples up to limit Deployments from the first visible cluster
// while honoring tenant and namespace bindings. Unreachable or empty clusters degrade
// cleanly to an empty snapshot so the home widget never breaks.
func (s *WorkloadService) DashboardSummary(limit int, dataScope *common.DataScopeReq) DashboardWorkloadSummary {
	summary := DashboardWorkloadSummary{
		SampledAt: time.Now().UTC().Format(time.RFC3339),
		Partial:   true,
		Items:     []DashboardWorkloadItem{},
	}
	if s.clusterSvc == nil {
		return summary
	}
	if limit <= 0 || limit > 20 {
		limit = 8
	}
	clusters, err := s.clusterSvc.List(cluster.ClusterListQuery{Page: 1, PageSize: 20}, dataScope)
	if err != nil || clusters == nil || len(clusters.Items) == 0 {
		return summary
	}
	selected := selectDashboardCluster(clusters.Items)
	summary.ClusterID = selected.ID
	summary.BusinessScopeID = selected.BusinessScopeID

	resp, err := s.List(WorkloadListQuery{
		ClusterID: selected.ID,
		Kind:      workloadKindDeployment,
		Limit:     0,
	}, dataScope)
	if err != nil || resp == nil {
		return summary
	}
	for _, item := range resp.Items {
		if len(summary.Items) >= limit {
			break
		}
		if strings.TrimSpace(item.Namespace) == "" || strings.TrimSpace(item.Name) == "" {
			continue
		}
		summary.Items = append(summary.Items, DashboardWorkloadItem{
			ID:        item.Namespace + "/" + item.Name,
			Name:      item.Name,
			Namespace: item.Namespace,
			Status:    item.Status,
		})
	}
	return summary
}

// List returns deployments, statefulsets and daemonsets for a cluster,
// optionally filtered by namespace and kind. Kind accepts "deployment",
// "statefulset" or "daemonset" (case-insensitive); an empty kind returns all.
func (s *WorkloadService) List(query WorkloadListQuery, dataScope *common.DataScopeReq) (*WorkloadListResponse, error) {
	clientset, err := s.clusterSvc.GetClientset(query.ClusterID, dataScope)
	if err != nil {
		return nil, err
	}

	ctx, cancel := context.WithTimeout(context.Background(), syncTimeout)
	defer cancel()

	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	ns := query.Namespace
	var readable map[string]struct{}
	if ns == "" {
		// NamespaceAll is only a transport filter; the ownership binding still
		// decides which namespaces the caller may see.
		readable, err = s.namespaceSvc.ReadableNamespaces(ctx, query.ClusterID, dataScope)
		if err != nil {
			return nil, err
		}
		if len(readable) == 0 {
			return &WorkloadListResponse{Items: []WorkloadItem{}, Total: 0}, nil
		}
		ns = metav1.NamespaceAll
	} else if err := s.namespaceSvc.RequireReadForClusterWithContext(ctx, query.ClusterID, ns, dataScope); err != nil {
		return nil, err
	}

	options := metav1.ListOptions{Limit: pkg.NormalizeListLimit(query.Limit), Continue: query.ContinueToken}
	var items []WorkloadItem
	var continueToken string
	switch normalizeKind(query.Kind) {
	case workloadKindDeployment:
		items, continueToken, err = listDeployments(ctx, clientset, ns, options)
	case workloadKindStatefulSet:
		items, continueToken, err = listStatefulSets(ctx, clientset, ns, options)
	case workloadKindDaemonSet:
		items, continueToken, err = listDaemonSets(ctx, clientset, ns, options)
	default:
		items, err = listAllWorkloadKinds(ctx, clientset, ns, options)
	}
	if err != nil {
		return nil, err
	}

	if readable != nil {
		visible := items[:0]
		for _, item := range items {
			if _, ok := readable[item.Namespace]; ok {
				visible = append(visible, item)
			}
		}
		items = visible
	}

	if strings.TrimSpace(query.Kind) == "" {
		// Multi-kind lists cannot safely compose Kubernetes continuation tokens;
		// callers must select a kind to continue beyond this bounded first page.
		continueToken = ""
	}
	return &WorkloadListResponse{Items: items, Total: len(items), ContinueToken: continueToken}, nil
}

// listDeployments reads one deployment page and maps it to workload items with
// the continuation token for the next page.
func listDeployments(ctx context.Context, clientset kubernetes.Interface, ns string, options metav1.ListOptions) ([]WorkloadItem, string, error) {
	list, err := clientset.AppsV1().Deployments(ns).List(ctx, options)
	if err != nil {
		return nil, "", errors.New("k8s.workload.list_failed")
	}
	items := make([]WorkloadItem, 0, len(list.Items))
	for i := range list.Items {
		d := &list.Items[i]
		items = append(items, WorkloadItem{
			Kind:            "Deployment",
			Name:            d.Name,
			Namespace:       d.Namespace,
			Replicas:        safeReplicas(d.Spec.Replicas),
			ReadyReplicas:   d.Status.ReadyReplicas,
			Images:          containerImages(d.Spec.Template.Spec.Containers),
			Status:          workloadStatus(d.Status.ReadyReplicas, safeReplicas(d.Spec.Replicas)),
			Age:             age(d.CreationTimestamp),
			ResourceVersion: d.ResourceVersion,
		})
	}
	return items, list.Continue, nil
}

// listStatefulSets reads one statefulset page and maps it to workload items.
func listStatefulSets(ctx context.Context, clientset kubernetes.Interface, ns string, options metav1.ListOptions) ([]WorkloadItem, string, error) {
	list, err := clientset.AppsV1().StatefulSets(ns).List(ctx, options)
	if err != nil {
		return nil, "", errors.New("k8s.workload.list_failed")
	}
	items := make([]WorkloadItem, 0, len(list.Items))
	for i := range list.Items {
		st := &list.Items[i]
		items = append(items, WorkloadItem{
			Kind:            "StatefulSet",
			Name:            st.Name,
			Namespace:       st.Namespace,
			Replicas:        safeReplicas(st.Spec.Replicas),
			ReadyReplicas:   st.Status.ReadyReplicas,
			Images:          containerImages(st.Spec.Template.Spec.Containers),
			Status:          workloadStatus(st.Status.ReadyReplicas, safeReplicas(st.Spec.Replicas)),
			Age:             age(st.CreationTimestamp),
			ResourceVersion: st.ResourceVersion,
		})
	}
	return items, list.Continue, nil
}

// listDaemonSets reads one daemonset page and maps it to workload items.
func listDaemonSets(ctx context.Context, clientset kubernetes.Interface, ns string, options metav1.ListOptions) ([]WorkloadItem, string, error) {
	list, err := clientset.AppsV1().DaemonSets(ns).List(ctx, options)
	if err != nil {
		return nil, "", errors.New("k8s.workload.list_failed")
	}
	items := make([]WorkloadItem, 0, len(list.Items))
	for i := range list.Items {
		ds := &list.Items[i]
		items = append(items, WorkloadItem{
			Kind:            "DaemonSet",
			Name:            ds.Name,
			Namespace:       ds.Namespace,
			Replicas:        ds.Status.DesiredNumberScheduled,
			ReadyReplicas:   ds.Status.NumberReady,
			Images:          containerImages(ds.Spec.Template.Spec.Containers),
			Status:          workloadStatus(ds.Status.NumberReady, ds.Status.DesiredNumberScheduled),
			Age:             age(ds.CreationTimestamp),
			ResourceVersion: ds.ResourceVersion,
		})
	}
	return items, list.Continue, nil
}

// listAllWorkloadKinds aggregates the three kinds; only the deployment page
// carries the caller's limit and continuation token, as before.
func listAllWorkloadKinds(ctx context.Context, clientset kubernetes.Interface, ns string, options metav1.ListOptions) ([]WorkloadItem, error) {
	deployments, _, err := listDeployments(ctx, clientset, ns, options)
	if err != nil {
		return nil, err
	}
	statefulsets, _, err := listStatefulSets(ctx, clientset, ns, metav1.ListOptions{})
	if err != nil {
		return nil, err
	}
	daemonsets, _, err := listDaemonSets(ctx, clientset, ns, metav1.ListOptions{})
	if err != nil {
		return nil, err
	}
	items := make([]WorkloadItem, 0, len(deployments)+len(statefulsets)+len(daemonsets))
	items = append(items, deployments...)
	items = append(items, statefulsets...)
	items = append(items, daemonsets...)
	return items, nil
}

// GetPods returns one bounded page of the pods owned by a workload, matched by
// a label selector; continueToken walks the next page.
func (s *WorkloadService) GetPods(clusterID uint64, namespace, kind, name string, limit int64, continueToken string, dataScope *common.DataScopeReq) (*PodListResponse, error) {
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireReadForClusterWithContext(context.Background(), clusterID, namespace, dataScope); err != nil {
		return nil, err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}

	ctx, cancel := context.WithTimeout(context.Background(), syncTimeout)
	defer cancel()

	selector, err := s.workloadSelector(ctx, clientset, namespace, kind, name)
	if err != nil {
		return nil, err
	}

	podList, err := clientset.CoreV1().Pods(namespace).List(ctx, metav1.ListOptions{LabelSelector: selector, Limit: pkg.NormalizeListLimit(limit), Continue: continueToken})
	if err != nil {
		return nil, errors.New("k8s.workload.pods_failed")
	}

	items := make([]PodItem, 0, len(podList.Items))
	for i := range podList.Items {
		p := &podList.Items[i]
		items = append(items, PodItem{
			Name:       p.Name,
			Status:     string(p.Status.Phase),
			NodeName:   p.Spec.NodeName,
			Restarts:   podRestarts(p),
			CreatedAt:  p.CreationTimestamp.Format(time.RFC3339),
			Containers: podContainerNames(p),
		})
	}
	return &PodListResponse{Items: items, Total: len(items), ContinueToken: podList.Continue}, nil
}

// maxWorkloadEvents bounds the read-only event subview. Events are not
// paginated by the product, so an old noisy namespace is clipped to the most
// recent entries rather than returning an unbounded payload.
const maxWorkloadEvents = 200

// GetEvents returns the Kubernetes events attached to the named workload and
// its child pods/replicasets. The namespace read check is the same one used by
// pods, so a restricted role cannot read events outside its bound namespaces.
func (s *WorkloadService) GetEvents(clusterID uint64, namespace, kind, name string, dataScope *common.DataScopeReq) (*EventListResponse, error) {
	normalizedKind := normalizeKind(kind)
	if normalizedKind == "" {
		return nil, common.NewBadRequest(msgUnsupportedKind)
	}
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireReadForClusterWithContext(context.Background(), clusterID, namespace, dataScope); err != nil {
		return nil, err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}

	ctx, cancel := context.WithTimeout(context.Background(), syncTimeout)
	defer cancel()

	selector, err := s.workloadSelector(ctx, clientset, namespace, kind, name)
	if err != nil {
		return nil, err
	}
	targets := eventTargets{
		workloadKind: normalizedKind,
		workloadName: name,
		pods:         map[string]struct{}{},
		replicaSets:  map[string]struct{}{},
	}
	podList, err := clientset.CoreV1().Pods(namespace).List(ctx, metav1.ListOptions{LabelSelector: selector})
	if err != nil {
		return nil, errors.New("k8s.workload.events_failed")
	}
	for i := range podList.Items {
		targets.pods[podList.Items[i].Name] = struct{}{}
	}
	if normalizedKind == workloadKindDeployment {
		rsList, rsErr := clientset.AppsV1().ReplicaSets(namespace).List(ctx, metav1.ListOptions{LabelSelector: selector})
		if rsErr != nil {
			return nil, errors.New("k8s.workload.events_failed")
		}
		for i := range rsList.Items {
			targets.replicaSets[rsList.Items[i].Name] = struct{}{}
		}
	}

	// Filter in Go instead of a field selector so a workload name is never
	// interpolated into a selector expression.
	eventList, err := clientset.CoreV1().Events(namespace).List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil, errors.New("k8s.workload.events_failed")
	}

	items := workloadEvents(eventList, targets)
	return &EventListResponse{Items: items, Total: len(items)}, nil
}

// eventTargets is the set of objects whose events belong to one workload:
// the workload itself plus the pods (and deployment replicasets) it owns.
type eventTargets struct {
	workloadKind string
	workloadName string
	pods         map[string]struct{}
	replicaSets  map[string]struct{}
}

// workloadEvents maps and sorts the namespace event list down to events of the
// workload and its child objects.
func workloadEvents(eventList *corev1.EventList, targets eventTargets) []EventItem {
	items := make([]EventItem, 0, len(eventList.Items))
	for i := range eventList.Items {
		e := &eventList.Items[i]
		if !eventBelongsToWorkload(e, targets) {
			continue
		}
		firstSeen := e.FirstTimestamp
		lastSeen := e.LastTimestamp
		if e.EventTime.After(lastSeen.Time) {
			lastSeen = metav1.NewTime(e.EventTime.Time)
		}
		if firstSeen.IsZero() {
			firstSeen = lastSeen
		}
		count := e.Count
		if count == 0 && e.Series != nil {
			count = e.Series.Count
		}
		items = append(items, EventItem{
			Type:      e.Type,
			Reason:    e.Reason,
			Message:   e.Message,
			Count:     count,
			FirstSeen: formatEventTime(firstSeen),
			LastSeen:  formatEventTime(lastSeen),
			Source:    e.Source.Component,
			Object:    e.InvolvedObject.Kind + "/" + e.InvolvedObject.Name,
		})
	}
	sort.SliceStable(items, func(i, j int) bool {
		return items[i].LastSeen > items[j].LastSeen
	})
	if len(items) > maxWorkloadEvents {
		items = items[:maxWorkloadEvents]
	}
	return items
}

func eventBelongsToWorkload(e *corev1.Event, targets eventTargets) bool {
	switch strings.ToLower(e.InvolvedObject.Kind) {
	case targets.workloadKind:
		return e.InvolvedObject.Name == targets.workloadName
	case "pod":
		_, ok := targets.pods[e.InvolvedObject.Name]
		return ok
	case "replicaset":
		_, ok := targets.replicaSets[e.InvolvedObject.Name]
		return ok
	default:
		return false
	}
}

func formatEventTime(t metav1.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.Format(time.RFC3339)
}

// Scale adjusts the replica count of a deployment or statefulset.
func (s *WorkloadService) Scale(clusterID uint64, namespace, kind, name string, replicas int32, dataScope *common.DataScopeReq) error {
	return s.ScaleWithResourceVersion(clusterID, namespace, kind, name, replicas, "", dataScope)
}

// ScaleWithResourceVersion scales a workload when its resource version matches.
func (s *WorkloadService) ScaleWithResourceVersion(clusterID uint64, namespace, kind, name string, replicas int32, expectedResourceVersion string, dataScope *common.DataScopeReq) error {
	if normalizeKind(kind) == "" {
		return common.NewBadRequest(msgUnsupportedKind)
	}
	if s.namespaceSvc == nil {
		return errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(clusterID, namespace, "workload:scale"); err != nil {
		return err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), syncTimeout)
	defer cancel()

	return scaleWorkload(ctx, clientset, namespace, kind, name, replicas, expectedResourceVersion)
}

// scaleWorkload dispatches to the resource kind the caller named. A DaemonSet
// has no replica count (it runs one pod per eligible node) and any other kind
// must not fall through to a same-name Deployment.
func scaleWorkload(ctx context.Context, clientset kubernetes.Interface, namespace, kind, name string, replicas int32, expectedResourceVersion string) error {
	switch normalizeKind(kind) {
	case workloadKindDaemonSet:
		return common.NewBadRequest(msgUnsupportedKind)
	case workloadKindStatefulSet:
		return scaleStatefulSet(ctx, clientset, namespace, name, replicas, expectedResourceVersion)
	default:
		return scaleDeployment(ctx, clientset, namespace, name, replicas, expectedResourceVersion)
	}
}

// scaleDeployment patches the replica count of a deployment, refusing a stale
// resource version both before the write and on an API-server conflict.
func scaleDeployment(ctx context.Context, clientset kubernetes.Interface, namespace, name string, replicas int32, expectedResourceVersion string) error {
	d, err := clientset.AppsV1().Deployments(namespace).Get(ctx, name, metav1.GetOptions{})
	if err != nil {
		return classifyWorkloadError(err, msgWorkloadNotFound)
	}
	if isResourceVersionMismatch(d.ResourceVersion, expectedResourceVersion) {
		return common.NewConflict(msgResourceVersionConflict)
	}
	d.Spec.Replicas = &replicas
	if _, err := clientset.AppsV1().Deployments(namespace).Update(ctx, d, metav1.UpdateOptions{}); err != nil {
		if apierrors.IsConflict(err) || apierrors.IsInvalid(err) {
			return common.NewConflict(msgResourceVersionConflict)
		}
		return classifyWorkloadError(err, "k8s.workload.scale_failed")
	}
	return nil
}

// scaleStatefulSet patches the replica count of a statefulset, refusing a stale
// resource version both before the write and on an API-server conflict.
func scaleStatefulSet(ctx context.Context, clientset kubernetes.Interface, namespace, name string, replicas int32, expectedResourceVersion string) error {
	st, err := clientset.AppsV1().StatefulSets(namespace).Get(ctx, name, metav1.GetOptions{})
	if err != nil {
		return classifyWorkloadError(err, msgWorkloadNotFound)
	}
	if isResourceVersionMismatch(st.ResourceVersion, expectedResourceVersion) {
		return common.NewConflict(msgResourceVersionConflict)
	}
	st.Spec.Replicas = &replicas
	if _, err := clientset.AppsV1().StatefulSets(namespace).Update(ctx, st, metav1.UpdateOptions{}); err != nil {
		if apierrors.IsConflict(err) || apierrors.IsInvalid(err) {
			return common.NewConflict(msgResourceVersionConflict)
		}
		return classifyWorkloadError(err, "k8s.workload.scale_failed")
	}
	return nil
}

// isResourceVersionMismatch reports a caller-supplied resource version that no
// longer matches the object read from the cluster; an empty expectation skips it.
func isResourceVersionMismatch(actual, expected string) bool {
	return expected != "" && actual != expected
}

// Restart triggers a rolling restart by patching the pod template annotation.
func (s *WorkloadService) Restart(clusterID uint64, namespace, kind, name string, dataScope *common.DataScopeReq) error {
	return s.RestartWithResourceVersion(clusterID, namespace, kind, name, "", dataScope)
}

// RestartWithResourceVersion restarts a workload when its resource version matches.
func (s *WorkloadService) RestartWithResourceVersion(clusterID uint64, namespace, kind, name, expectedResourceVersion string, dataScope *common.DataScopeReq) error {
	if normalizeKind(kind) == "" {
		return common.NewBadRequest(msgUnsupportedKind)
	}
	if s.namespaceSvc == nil {
		return errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(clusterID, namespace, "workload:restart"); err != nil {
		return err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), syncTimeout)
	defer cancel()

	patch := fmt.Sprintf(`{"spec":{"template":{"metadata":{"annotations":{"kubectl.kubernetes.io/restartedAt":"%s"}}}}}`, time.Now().UTC().Format(time.RFC3339))
	return restartWorkload(ctx, clientset, namespace, kind, name, expectedResourceVersion, patch)
}

// restartWorkload patches the pod template of the named kind only. An unknown
// kind must never fall through to a same-name Deployment.
func restartWorkload(ctx context.Context, clientset kubernetes.Interface, namespace, kind, name, expectedResourceVersion, patch string) error {
	actualRV, getErr := currentWorkloadResourceVersion(ctx, clientset, namespace, kind, name)
	if getErr != nil {
		return errors.New(msgWorkloadNotFound)
	}
	if isResourceVersionMismatch(actualRV, expectedResourceVersion) {
		return common.NewConflict(msgResourceVersionConflict)
	}
	if err := patchWorkloadRestart(ctx, clientset, namespace, kind, name, patch); err != nil {
		if apierrors.IsConflict(err) || apierrors.IsInvalid(err) {
			return common.NewConflict(msgResourceVersionConflict)
		}
		return errors.New("k8s.workload.restart_failed")
	}
	return nil
}

func currentWorkloadResourceVersion(ctx context.Context, clientset kubernetes.Interface, namespace, kind, name string) (string, error) {
	switch normalizeKind(kind) {
	case workloadKindDaemonSet:
		ds, err := clientset.AppsV1().DaemonSets(namespace).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			return "", err
		}
		return ds.ResourceVersion, nil
	case workloadKindStatefulSet:
		st, err := clientset.AppsV1().StatefulSets(namespace).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			return "", err
		}
		return st.ResourceVersion, nil
	default:
		d, err := clientset.AppsV1().Deployments(namespace).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			return "", err
		}
		return d.ResourceVersion, nil
	}
}

func patchWorkloadRestart(ctx context.Context, clientset kubernetes.Interface, namespace, kind, name, patch string) error {
	raw := []byte(patch)
	switch normalizeKind(kind) {
	case workloadKindDaemonSet:
		_, err := clientset.AppsV1().DaemonSets(namespace).Patch(ctx, name, types.StrategicMergePatchType, raw, metav1.PatchOptions{})
		return err
	case workloadKindStatefulSet:
		_, err := clientset.AppsV1().StatefulSets(namespace).Patch(ctx, name, types.StrategicMergePatchType, raw, metav1.PatchOptions{})
		return err
	default:
		_, err := clientset.AppsV1().Deployments(namespace).Patch(ctx, name, types.StrategicMergePatchType, raw, metav1.PatchOptions{})
		return err
	}
}

func (s *WorkloadService) workloadSelector(ctx context.Context, clientset kubernetes.Interface, namespace, kind, name string) (string, error) {
	switch normalizeKind(kind) {
	case workloadKindStatefulSet:
		st, err := clientset.AppsV1().StatefulSets(namespace).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			return "", classifyWorkloadError(err, msgWorkloadNotFound)
		}
		return metav1.FormatLabelSelector(st.Spec.Selector), nil
	case workloadKindDaemonSet:
		ds, err := clientset.AppsV1().DaemonSets(namespace).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			return "", classifyWorkloadError(err, msgWorkloadNotFound)
		}
		return metav1.FormatLabelSelector(ds.Spec.Selector), nil
	default:
		d, err := clientset.AppsV1().Deployments(namespace).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			return "", classifyWorkloadError(err, msgWorkloadNotFound)
		}
		return metav1.FormatLabelSelector(d.Spec.Selector), nil
	}
}

func normalizeKind(kind string) string {
	switch kind {
	case workloadKindDeployment, "Deployment":
		return workloadKindDeployment
	case workloadKindStatefulSet, "StatefulSet":
		return workloadKindStatefulSet
	case workloadKindDaemonSet, "DaemonSet":
		return workloadKindDaemonSet
	default:
		return ""
	}
}

func containerImages(containers []corev1.Container) []string {
	images := make([]string, 0, len(containers))
	for _, c := range containers {
		images = append(images, c.Image)
	}
	return images
}

func safeReplicas(r *int32) int32 {
	if r == nil {
		return 0
	}
	return *r
}

func workloadStatus(ready, desired int32) string {
	if desired == 0 {
		return "scaled_down"
	}
	if ready >= desired {
		return "ready"
	}
	return "progressing"
}

func podRestarts(p *corev1.Pod) int32 {
	var restarts int32
	for _, cs := range p.Status.ContainerStatuses {
		restarts += cs.RestartCount
	}
	return restarts
}

func podContainerNames(p *corev1.Pod) []string {
	names := make([]string, 0, len(p.Spec.Containers)+len(p.Spec.InitContainers))
	for _, c := range p.Spec.Containers {
		names = append(names, c.Name)
	}
	for _, c := range p.Spec.InitContainers {
		names = append(names, c.Name)
	}
	return names
}

func age(t metav1.Time) string {
	if t.IsZero() {
		return ""
	}
	d := time.Since(t.Time)
	switch {
	case d < time.Minute:
		return fmt.Sprintf("%ds", int(d.Seconds()))
	case d < time.Hour:
		return fmt.Sprintf("%dm", int(d.Minutes()))
	case d < 24*time.Hour:
		return fmt.Sprintf("%dh", int(d.Hours()))
	default:
		return fmt.Sprintf("%dd", int(d.Hours()/24))
	}
}
