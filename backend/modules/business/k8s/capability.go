package k8s

import (
	"context"
	"errors"
	"strings"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

type targetReader struct {
	clusters interface {
		GetClientset(uint64, *common.DataScopeReq) (*kubernetes.Clientset, error)
		GetMeta(uint64, *common.DataScopeReq) (uint64, uint64, error)
	}
	referenceReader bizcap.BizScopeReferenceReader
	dashboardReader interface {
		CountUnhealthyClusters(context.Context, *tenant.Context) (int64, error)
	}
}

// NewTargetReader creates the Kubernetes target reader capability.
func NewTargetReader(clusters *cluster.ClusterService) bizcap.K8sTargetReader {
	return &targetReader{clusters: clusters, referenceReader: clusters, dashboardReader: clusters}
}

func (r *targetReader) ResolveTarget(ctx context.Context, req bizcap.K8sTargetQuery) (bizcap.K8sTargetRef, error) {
	if req.ClusterID == 0 || strings.TrimSpace(req.Namespace) == "" || strings.TrimSpace(req.WorkloadName) == "" {
		return bizcap.K8sTargetRef{}, errors.New("business.service.target_invalid")
	}
	clusters := r.clusters
	if owner, ok := clusters.(*cluster.ClusterService); ok {
		clusters = owner.WithTenantContext(tenantcontext.From(ctx))
	}
	client, err := clusters.GetClientset(req.ClusterID, req.DataScope)
	if err != nil {
		return bizcap.K8sTargetRef{}, err
	}
	kind := normalizeWorkloadKind(req.WorkloadKind)
	switch kind {
	case "Deployment":
		_, err = client.AppsV1().Deployments(req.Namespace).Get(ctx, req.WorkloadName, metav1.GetOptions{})
	case "StatefulSet":
		_, err = client.AppsV1().StatefulSets(req.Namespace).Get(ctx, req.WorkloadName, metav1.GetOptions{})
	case "DaemonSet":
		_, err = client.AppsV1().DaemonSets(req.Namespace).Get(ctx, req.WorkloadName, metav1.GetOptions{})
	default:
		return bizcap.K8sTargetRef{}, errors.New("business.service.target_invalid")
	}
	if err != nil {
		if apierrors.IsNotFound(err) {
			return bizcap.K8sTargetRef{}, errors.New("business.service.k8s_target_not_found")
		}
		return bizcap.K8sTargetRef{}, err
	}
	scopeID, deptID, err := clusters.GetMeta(req.ClusterID, req.DataScope)
	if err != nil {
		return bizcap.K8sTargetRef{}, err
	}
	return bizcap.K8sTargetRef{ClusterID: req.ClusterID, Namespace: req.Namespace, WorkloadKind: kind, WorkloadName: req.WorkloadName, BusinessScopeID: scopeID, DeptID: deptID}, nil
}

func normalizeWorkloadKind(kind string) string {
	switch strings.ToLower(strings.TrimSpace(kind)) {
	case "deployment", "deployments":
		return "Deployment"
	case "statefulset", "statefulsets":
		return "StatefulSet"
	case "daemonset", "daemonsets":
		return "DaemonSet"
	default:
		return ""
	}
}
