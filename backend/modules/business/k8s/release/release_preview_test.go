package release

import (
	"context"
	"errors"
	"testing"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	k8sfake "k8s.io/client-go/kubernetes/fake"
)

func previewDeployment() *appsv1.Deployment {
	replicas := int32(3)
	return &appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{Name: "api", Namespace: "default", Generation: 7},
		Spec: appsv1.DeploymentSpec{
			Replicas: &replicas,
			Template: corev1.PodTemplateSpec{
				Spec: corev1.PodSpec{Containers: []corev1.Container{{Name: "app", Image: "api:v1"}}},
			},
		},
		Status: appsv1.DeploymentStatus{AvailableReplicas: 2, ReadyReplicas: 2, UpdatedReplicas: 3},
	}
}

func TestPreviewReleaseReportsIntentWithoutApplying(t *testing.T) {
	clientset := k8sfake.NewSimpleClientset(previewDeployment())
	_, svc, clusterID := setupReleaseService(t, clientset)

	preview, err := svc.PreviewRelease(context.Background(), CreateReleaseRequest{
		Name:          "preview-1",
		ClusterID:     clusterID,
		Namespace:     "default",
		WorkloadType:  "deployment",
		WorkloadName:  "api",
		ContainerName: "app",
		Image:         "api:v2",
	}, nil)
	if err != nil {
		t.Fatalf("preview: %v", err)
	}
	if preview.ImageBefore != "api:v1" || preview.ImageAfter != "api:v2" {
		t.Fatalf("unexpected images: %+v", preview)
	}
	if preview.DesiredReplicas != 3 || preview.AvailableReplicas != 2 {
		t.Fatalf("unexpected replica observation: %+v", preview)
	}
	if preview.PreviewHash == "" {
		t.Fatal("expected a preview hash")
	}
	// A degraded workload must be flagged in the confirmation evidence.
	if len(preview.Warnings) != 1 || preview.Warnings[0] != "release.preview.degraded" {
		t.Fatalf("unexpected warnings: %v", preview.Warnings)
	}

	// Preview must be read-only: the deployment image is untouched.
	current, err := clientset.AppsV1().Deployments("default").Get(context.Background(), "api", metav1.GetOptions{})
	if err != nil {
		t.Fatalf("get deployment: %v", err)
	}
	if got := current.Spec.Template.Spec.Containers[0].Image; got != "api:v1" {
		t.Fatalf("preview mutated the workload image: %s", got)
	}
}

func TestCreateRejectsStalePreview(t *testing.T) {
	clientset := k8sfake.NewSimpleClientset(previewDeployment())
	db, svc, clusterID := setupReleaseService(t, clientset)

	_, err := svc.Create(CreateReleaseRequest{
		Name:                "stale-preview",
		ClusterID:           clusterID,
		Namespace:           "default",
		WorkloadType:        "deployment",
		WorkloadName:        "api",
		ContainerName:       "app",
		Image:               "api:v2",
		ExpectedPreviewHash: "0000000000000000000000000000000000000000000000000000000000000000",
	}, "1", nil)
	if !errors.Is(err, errReleasePreviewStale) {
		t.Fatalf("expected stale preview rejection, got %v", err)
	}

	var count int64
	if err := db.Model(&Release{}).Count(&count).Error; err != nil {
		t.Fatalf("count releases: %v", err)
	}
	if count != 0 {
		t.Fatalf("stale confirmation must not persist an intent, got %d rows", count)
	}
}
