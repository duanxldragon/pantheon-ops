package workload

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
)

func TestGetAndUpdateWorkloadYAML(t *testing.T) {
	replicas := int32(2)
	dep := &appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{
			Name:            "api",
			Namespace:       "prod",
			ResourceVersion: "12",
		},
		Spec: appsv1.DeploymentSpec{
			Replicas: &replicas,
			Template: corev1.PodTemplateSpec{
				Spec: corev1.PodSpec{
					Containers: []corev1.Container{{Name: "api", Image: "nginx:1.25"}},
				},
			},
		},
	}
	clientset := fake.NewSimpleClientset(dep)

	got, err := getWorkloadYAML(context.Background(), clientset, "prod", "Deployment", "api")
	if err != nil {
		t.Fatalf("getWorkloadYAML failed: %v", err)
	}
	if !strings.Contains(got.YAML, "nginx:1.25") || got.ResourceVersion != "12" {
		t.Fatalf("unexpected yaml response: %+v", got)
	}

	// Reject stale RV (409).
	_, err = updateWorkloadYAML(context.Background(), clientset, "prod", "Deployment", "api", got.YAML, "99")
	if !errors.Is(err, common.ErrConflict) {
		t.Fatalf("expected conflict, got %v", err)
	}

	// Reject cross-namespace overwrite (400).
	badYAML := strings.Replace(got.YAML, "namespace: prod", "namespace: other", 1)
	_, err = updateWorkloadYAML(context.Background(), clientset, "prod", "Deployment", "api", badYAML, "12")
	if !errors.Is(err, common.ErrBadRequest) {
		t.Fatalf("expected bad request for namespace mismatch, got %v", err)
	}

	// Valid YAML update changes image in live cluster.
	updatedYAML := strings.Replace(got.YAML, "nginx:1.25", "nginx:1.27", 1)
	res, err := updateWorkloadYAML(context.Background(), clientset, "prod", "Deployment", "api", updatedYAML, "12")
	if err != nil {
		t.Fatalf("updateWorkloadYAML failed: %v", err)
	}
	if !strings.Contains(res.YAML, "nginx:1.27") {
		t.Fatalf("expected updated image in yaml: %s", res.YAML)
	}
	live, err := clientset.AppsV1().Deployments("prod").Get(context.Background(), "api", metav1.GetOptions{})
	if err != nil {
		t.Fatalf("get live deployment: %v", err)
	}
	if live.Spec.Template.Spec.Containers[0].Image != "nginx:1.27" {
		t.Fatalf("live image = %s, want nginx:1.27", live.Spec.Template.Spec.Containers[0].Image)
	}
}

func TestBuildPodLogOptions(t *testing.T) {
	liveOpts := buildPodLogOptions("app", false, 150)
	if liveOpts.Container != "app" || liveOpts.Previous || !liveOpts.Follow || liveOpts.TailLines == nil || *liveOpts.TailLines != 150 {
		t.Fatalf("unexpected live opts: %+v", liveOpts)
	}

	prevOpts := buildPodLogOptions("sidecar", true, 500)
	if prevOpts.Container != "sidecar" || !prevOpts.Previous || prevOpts.Follow || prevOpts.TailLines == nil || *prevOpts.TailLines != 500 {
		t.Fatalf("unexpected previous opts: %+v", prevOpts)
	}
}

func TestWorkloadErrorCodeCompleteMapping(t *testing.T) {
	if got := workloadErrorCode(common.NewBadRequest(msgParamInvalid)); got != common.CodeParamInvalid {
		t.Fatalf("bad request = %d", got)
	}
	if got := workloadErrorCode(common.NewNotFound(msgWorkloadNotFound)); got != common.CodeNotFound {
		t.Fatalf("not found = %d", got)
	}
	if got := workloadErrorCode(common.NewConflict(msgResourceVersionConflict)); got != codeConflict {
		t.Fatalf("conflict = %d", got)
	}
}
