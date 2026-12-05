package workload

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"gopkg.in/yaml.v3"
	appsv1 "k8s.io/api/apps/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

const (
	appsV1APIVersion       = "apps/v1"
	msgWorkloadNotFound    = "k8s.workload.not_found"
	msgWorkloadYAMLInvalid = "k8s.workload.yaml_invalid"
	msgWorkloadUpdateFail  = "k8s.workload.update_failed"
)

// GetYAML returns the full editable YAML manifest of a Deployment, StatefulSet, or DaemonSet.
func (s *WorkloadService) GetYAML(clusterID uint64, namespace, kind, name string, dataScope *common.DataScopeReq) (*WorkloadYAMLResponse, error) {
	if normalizeKind(kind) == "" {
		return nil, common.NewBadRequest("k8s.workload.unsupported_kind")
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

	return getWorkloadYAML(ctx, clientset, namespace, kind, name)
}

// UpdateYAML parses and applies an updated YAML manifest to an existing workload
// with namespace ownership validation and optimistic resourceVersion locking.
func (s *WorkloadService) UpdateYAML(clusterID uint64, namespace, kind, name, yamlText, expectedRV string, dataScope *common.DataScopeReq) (*WorkloadYAMLResponse, error) {
	if normalizeKind(kind) == "" {
		return nil, common.NewBadRequest("k8s.workload.unsupported_kind")
	}
	if strings.TrimSpace(yamlText) == "" {
		return nil, common.NewBadRequest(msgWorkloadYAMLInvalid)
	}
	if s.namespaceSvc == nil {
		return nil, errors.New("k8s.namespace.binding_required")
	}
	if err := s.namespaceSvc.RequireWrite(clusterID, namespace, "workload:update"); err != nil {
		return nil, err
	}
	clientset, err := s.clusterSvc.GetClientset(clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), syncTimeout)
	defer cancel()

	return updateWorkloadYAML(ctx, clientset, namespace, kind, name, yamlText, expectedRV)
}

func getWorkloadYAML(ctx context.Context, clientset kubernetes.Interface, namespace, kind, name string) (*WorkloadYAMLResponse, error) {
	switch normalizeKind(kind) {
	case workloadKindDeployment:
		d, err := clientset.AppsV1().Deployments(namespace).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			return nil, classifyWorkloadError(err, msgWorkloadNotFound)
		}
		copyObj := d.DeepCopy()
		copyObj.TypeMeta = metav1.TypeMeta{APIVersion: appsV1APIVersion, Kind: "Deployment"}
		copyObj.ManagedFields = nil
		return marshalWorkloadYAML("Deployment", copyObj.Namespace, copyObj.Name, copyObj.ResourceVersion, copyObj)
	case workloadKindStatefulSet:
		st, err := clientset.AppsV1().StatefulSets(namespace).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			return nil, classifyWorkloadError(err, msgWorkloadNotFound)
		}
		copyObj := st.DeepCopy()
		copyObj.TypeMeta = metav1.TypeMeta{APIVersion: appsV1APIVersion, Kind: "StatefulSet"}
		copyObj.ManagedFields = nil
		return marshalWorkloadYAML("StatefulSet", copyObj.Namespace, copyObj.Name, copyObj.ResourceVersion, copyObj)
	case workloadKindDaemonSet:
		ds, err := clientset.AppsV1().DaemonSets(namespace).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			return nil, classifyWorkloadError(err, msgWorkloadNotFound)
		}
		copyObj := ds.DeepCopy()
		copyObj.TypeMeta = metav1.TypeMeta{APIVersion: appsV1APIVersion, Kind: "DaemonSet"}
		copyObj.ManagedFields = nil
		return marshalWorkloadYAML("DaemonSet", copyObj.Namespace, copyObj.Name, copyObj.ResourceVersion, copyObj)
	default:
		return nil, common.NewBadRequest("k8s.workload.unsupported_kind")
	}
}

func updateWorkloadYAML(ctx context.Context, clientset kubernetes.Interface, namespace, kind, name, yamlText, expectedRV string) (*WorkloadYAMLResponse, error) {
	switch normalizeKind(kind) {
	case workloadKindDeployment:
		return updateDeploymentYAML(ctx, clientset, namespace, name, yamlText, expectedRV)
	case workloadKindStatefulSet:
		return updateStatefulSetYAML(ctx, clientset, namespace, name, yamlText, expectedRV)
	case workloadKindDaemonSet:
		return updateDaemonSetYAML(ctx, clientset, namespace, name, yamlText, expectedRV)
	default:
		return nil, common.NewBadRequest("k8s.workload.unsupported_kind")
	}
}

func updateDeploymentYAML(ctx context.Context, clientset kubernetes.Interface, namespace, name, yamlText, expectedRV string) (*WorkloadYAMLResponse, error) {
	var parsed appsv1.Deployment
	if err := unmarshalYAMLToK8s(yamlText, &parsed); err != nil {
		return nil, common.NewBadRequest(msgWorkloadYAMLInvalid)
	}
	if err := validateYAMLIdentity(parsed.Kind, parsed.Namespace, parsed.Name, workloadKindDeployment, namespace, name); err != nil {
		return nil, err
	}
	current, err := clientset.AppsV1().Deployments(namespace).Get(ctx, name, metav1.GetOptions{})
	if err != nil {
		return nil, classifyWorkloadError(err, msgWorkloadNotFound)
	}
	rv := resolveExpectedRV(expectedRV, parsed.ResourceVersion)
	if isResourceVersionMismatch(current.ResourceVersion, rv) {
		return nil, common.NewConflict(msgResourceVersionConflict)
	}
	parsed.Namespace = namespace
	parsed.Name = name
	parsed.ResourceVersion = current.ResourceVersion
	updated, err := clientset.AppsV1().Deployments(namespace).Update(ctx, &parsed, metav1.UpdateOptions{})
	if err != nil {
		return nil, classifyWorkloadError(err, msgWorkloadUpdateFail)
	}
	updatedCopy := updated.DeepCopy()
	updatedCopy.TypeMeta = metav1.TypeMeta{APIVersion: appsV1APIVersion, Kind: "Deployment"}
	updatedCopy.ManagedFields = nil
	return marshalWorkloadYAML("Deployment", updatedCopy.Namespace, updatedCopy.Name, updatedCopy.ResourceVersion, updatedCopy)
}

func updateStatefulSetYAML(ctx context.Context, clientset kubernetes.Interface, namespace, name, yamlText, expectedRV string) (*WorkloadYAMLResponse, error) {
	var parsed appsv1.StatefulSet
	if err := unmarshalYAMLToK8s(yamlText, &parsed); err != nil {
		return nil, common.NewBadRequest(msgWorkloadYAMLInvalid)
	}
	if err := validateYAMLIdentity(parsed.Kind, parsed.Namespace, parsed.Name, workloadKindStatefulSet, namespace, name); err != nil {
		return nil, err
	}
	current, err := clientset.AppsV1().StatefulSets(namespace).Get(ctx, name, metav1.GetOptions{})
	if err != nil {
		return nil, classifyWorkloadError(err, msgWorkloadNotFound)
	}
	rv := resolveExpectedRV(expectedRV, parsed.ResourceVersion)
	if isResourceVersionMismatch(current.ResourceVersion, rv) {
		return nil, common.NewConflict(msgResourceVersionConflict)
	}
	parsed.Namespace = namespace
	parsed.Name = name
	parsed.ResourceVersion = current.ResourceVersion
	updated, err := clientset.AppsV1().StatefulSets(namespace).Update(ctx, &parsed, metav1.UpdateOptions{})
	if err != nil {
		return nil, classifyWorkloadError(err, msgWorkloadUpdateFail)
	}
	updatedCopy := updated.DeepCopy()
	updatedCopy.TypeMeta = metav1.TypeMeta{APIVersion: appsV1APIVersion, Kind: "StatefulSet"}
	updatedCopy.ManagedFields = nil
	return marshalWorkloadYAML("StatefulSet", updatedCopy.Namespace, updatedCopy.Name, updatedCopy.ResourceVersion, updatedCopy)
}

func updateDaemonSetYAML(ctx context.Context, clientset kubernetes.Interface, namespace, name, yamlText, expectedRV string) (*WorkloadYAMLResponse, error) {
	var parsed appsv1.DaemonSet
	if err := unmarshalYAMLToK8s(yamlText, &parsed); err != nil {
		return nil, common.NewBadRequest(msgWorkloadYAMLInvalid)
	}
	if err := validateYAMLIdentity(parsed.Kind, parsed.Namespace, parsed.Name, workloadKindDaemonSet, namespace, name); err != nil {
		return nil, err
	}
	current, err := clientset.AppsV1().DaemonSets(namespace).Get(ctx, name, metav1.GetOptions{})
	if err != nil {
		return nil, classifyWorkloadError(err, msgWorkloadNotFound)
	}
	rv := resolveExpectedRV(expectedRV, parsed.ResourceVersion)
	if isResourceVersionMismatch(current.ResourceVersion, rv) {
		return nil, common.NewConflict(msgResourceVersionConflict)
	}
	parsed.Namespace = namespace
	parsed.Name = name
	parsed.ResourceVersion = current.ResourceVersion
	updated, err := clientset.AppsV1().DaemonSets(namespace).Update(ctx, &parsed, metav1.UpdateOptions{})
	if err != nil {
		return nil, classifyWorkloadError(err, msgWorkloadUpdateFail)
	}
	updatedCopy := updated.DeepCopy()
	updatedCopy.TypeMeta = metav1.TypeMeta{APIVersion: appsV1APIVersion, Kind: "DaemonSet"}
	updatedCopy.ManagedFields = nil
	return marshalWorkloadYAML("DaemonSet", updatedCopy.Namespace, updatedCopy.Name, updatedCopy.ResourceVersion, updatedCopy)
}

func validateYAMLIdentity(parsedKind, parsedNS, parsedName, expectedKind, expectedNS, expectedName string) error {
	if parsedKind != "" && normalizeKind(parsedKind) != expectedKind {
		return common.NewBadRequest(msgWorkloadYAMLInvalid)
	}
	if parsedNS != "" && parsedNS != expectedNS {
		return common.NewBadRequest(msgWorkloadYAMLInvalid)
	}
	if parsedName != "" && parsedName != expectedName {
		return common.NewBadRequest(msgWorkloadYAMLInvalid)
	}
	return nil
}

func resolveExpectedRV(explicitRV, manifestRV string) string {
	if strings.TrimSpace(explicitRV) != "" {
		return strings.TrimSpace(explicitRV)
	}
	return strings.TrimSpace(manifestRV)
}

func marshalWorkloadYAML(kind, namespace, name, rv string, obj any) (*WorkloadYAMLResponse, error) {
	rawJSON, err := json.Marshal(obj)
	if err != nil {
		return nil, err
	}
	var generic any
	if err := json.Unmarshal(rawJSON, &generic); err != nil {
		return nil, err
	}
	rawYAML, err := yaml.Marshal(generic)
	if err != nil {
		return nil, err
	}
	return &WorkloadYAMLResponse{
		Kind:            kind,
		Namespace:       namespace,
		Name:            name,
		ResourceVersion: rv,
		YAML:            string(rawYAML),
	}, nil
}

func unmarshalYAMLToK8s(yamlText string, dst any) error {
	var generic any
	if err := yaml.Unmarshal([]byte(yamlText), &generic); err != nil {
		return err
	}
	if generic == nil {
		return errors.New("empty yaml")
	}
	rawJSON, err := json.Marshal(generic)
	if err != nil {
		return err
	}
	return json.Unmarshal(rawJSON, dst)
}

func classifyWorkloadError(err error, fallbackKey string) error {
	switch {
	case apierrors.IsConflict(err):
		return common.NewConflict(msgResourceVersionConflict)
	case apierrors.IsNotFound(err):
		return common.NewNotFound(msgWorkloadNotFound)
	case apierrors.IsForbidden(err):
		return common.NewForbidden("k8s.rbac.permission_denied")
	case apierrors.IsInvalid(err) || apierrors.IsBadRequest(err):
		return common.NewBadRequest(msgParamInvalid)
	default:
		return errors.New(fallbackKey)
	}
}
