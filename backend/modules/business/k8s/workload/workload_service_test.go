package workload

import (
	"context"
	"fmt"
	"strconv"
	"testing"
	"time"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/client-go/kubernetes/fake"
	k8stesting "k8s.io/client-go/testing"
)

func TestNormalizeKind(t *testing.T) {
	cases := map[string]string{
		"deployment":  "deployment",
		"Deployment":  "deployment",
		"statefulset": "statefulset",
		"StatefulSet": "statefulset",
		"daemonset":   "daemonset",
		"DaemonSet":   "daemonset",
		"":            "",
		"unknown":     "",
	}
	for input, want := range cases {
		if got := normalizeKind(input); got != want {
			t.Fatalf("normalizeKind(%q): got %q want %q", input, got, want)
		}
	}
}

func TestWorkloadStatus(t *testing.T) {
	cases := []struct {
		ready, desired int32
		want           string
	}{
		{0, 0, "scaled_down"},
		{3, 3, "ready"},
		{2, 3, "progressing"},
		{5, 3, "ready"},
	}
	for _, c := range cases {
		if got := workloadStatus(c.ready, c.desired); got != c.want {
			t.Fatalf("workloadStatus(%d,%d): got %q want %q", c.ready, c.desired, got, c.want)
		}
	}
}

func TestSafeReplicas(t *testing.T) {
	if got := safeReplicas(nil); got != 0 {
		t.Fatalf("safeReplicas(nil): got %d want 0", got)
	}
	three := int32(3)
	if got := safeReplicas(&three); got != 3 {
		t.Fatalf("safeReplicas(&3): got %d want 3", got)
	}
}

func TestContainerImages(t *testing.T) {
	containers := []corev1.Container{
		{Name: "app", Image: "nginx:1.25"},
		{Name: "sidecar", Image: "busybox:1.36"},
	}
	images := containerImages(containers)
	if len(images) != 2 || images[0] != "nginx:1.25" || images[1] != "busybox:1.36" {
		t.Fatalf("unexpected images: %v", images)
	}
}

func TestPodRestarts(t *testing.T) {
	pod := &corev1.Pod{
		Status: corev1.PodStatus{
			ContainerStatuses: []corev1.ContainerStatus{
				{RestartCount: 2},
				{RestartCount: 3},
			},
		},
	}
	if got := podRestarts(pod); got != 5 {
		t.Fatalf("podRestarts: got %d want 5", got)
	}
}

// TestScaleWorkloadRejectsDaemonSetAndUnknownKind pins the scale dispatch: a
// DaemonSet has no replica count and an unknown kind must never fall through
// to a same-name Deployment.
func TestScaleWorkloadRejectsDaemonSetAndUnknownKind(t *testing.T) {
	clientset := fake.NewSimpleClientset()
	for _, kind := range []string{"daemonset", "DaemonSet", "replicaset"} {
		if err := scaleWorkload(context.Background(), clientset, "default", kind, "web", 3, ""); err == nil {
			t.Fatalf("kind %q was scaled instead of rejected", kind)
		}
	}
}

// TestRestartWorkloadPatchesNamedKindOnly regresses the DaemonSet defect: a
// daemonset restart used to patch the same-name Deployment, so the Deployment
// must stay untouched while the DaemonSet's pod template carries the marker.
func TestRestartWorkloadPatchesNamedKindOnly(t *testing.T) {
	deployment := &appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{Name: "web", Namespace: "default"}}
	daemonSet := &appsv1.DaemonSet{ObjectMeta: metav1.ObjectMeta{Name: "web", Namespace: "default"}}
	clientset := fake.NewSimpleClientset(deployment, daemonSet)
	patch := `{"spec":{"template":{"metadata":{"annotations":{"kubectl.kubernetes.io/restartedAt":"2026-11-23T00:00:00Z"}}}}}`

	if err := restartWorkload(context.Background(), clientset, "default", "daemonset", "web", "", patch); err != nil {
		t.Fatalf("restart daemonset: %v", err)
	}
	gotDS, err := clientset.AppsV1().DaemonSets("default").Get(context.Background(), "web", metav1.GetOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if gotDS.Spec.Template.Annotations["kubectl.kubernetes.io/restartedAt"] == "" {
		t.Fatal("daemonset was not restarted")
	}
	gotDep, err := clientset.AppsV1().Deployments("default").Get(context.Background(), "web", metav1.GetOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if gotDep.Spec.Template.Annotations["kubectl.kubernetes.io/restartedAt"] != "" {
		t.Fatal("restarting the daemonset patched the same-name deployment")
	}
}

// TestListDeploymentsPaginatesBeyondFirstPage pins the provider cursor
// contract behind the workload list: a 120-object provider list is reachable in
// two pages, the first page carries a continuation token and the last page
// clears it. The reactor simulates the API server because the fake tracker
// ignores limit/continue.
func TestListDeploymentsPaginatesBeyondFirstPage(t *testing.T) {
	const total = 120
	clientset := fake.NewSimpleClientset()
	clientset.PrependReactor("list", "deployments", func(action k8stesting.Action) (bool, runtime.Object, error) {
		opts := action.(k8stesting.ListActionImpl).GetListOptions()
		limit := opts.Limit
		if limit <= 0 {
			limit = total
		}
		offset := 0
		if opts.Continue != "" {
			parsed, err := strconv.Atoi(opts.Continue)
			if err != nil {
				return true, nil, err
			}
			offset = parsed
		}
		end := offset + int(limit)
		if end > total {
			end = total
		}
		items := make([]appsv1.Deployment, 0, end-offset)
		for i := offset; i < end; i++ {
			items = append(items, appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{
				Name:      fmt.Sprintf("app-%03d", i),
				Namespace: "default",
			}})
		}
		next := ""
		if end < total {
			next = strconv.Itoa(end)
		}
		return true, &appsv1.DeploymentList{Items: items, ListMeta: metav1.ListMeta{Continue: next}}, nil
	})

	first, token, err := listDeployments(context.Background(), clientset, "default", metav1.ListOptions{Limit: 100})
	if err != nil {
		t.Fatalf("first page: %v", err)
	}
	if len(first) != 100 {
		t.Fatalf("first page size: got %d want 100", len(first))
	}
	if token == "" {
		t.Fatal("first page must carry a continuation token for the remaining 20 objects")
	}

	second, next, err := listDeployments(context.Background(), clientset, "default", metav1.ListOptions{Limit: 100, Continue: token})
	if err != nil {
		t.Fatalf("second page: %v", err)
	}
	if len(second) != 20 {
		t.Fatalf("second page size: got %d want 20", len(second))
	}
	if next != "" {
		t.Fatalf("last page must clear the token, got %q", next)
	}
	if first[len(first)-1].Name == second[0].Name {
		t.Fatalf("pages overlap at %q", second[0].Name)
	}
}

func TestAge(t *testing.T) {
	now := time.Now()
	if age(metav1.NewTime(now.Add(-30*time.Second))) == "" {
		t.Fatal("expected non-empty age for 30s")
	}
	if age(metav1.NewTime(now.Add(-2*time.Hour))) == "" {
		t.Fatal("expected non-empty age for 2h")
	}
	if got := age(metav1.Time{}); got != "" {
		t.Fatalf("expected empty age for zero time, got %q", got)
	}
}

// TestWorkloadEventsFiltersKindAndName pins the read-only events subview:
// same-name objects of another kind, unrelated pods and events of other
// workloads must not leak into the list, child pod events must be included,
// and the most recent event sorts first.
func TestWorkloadEventsFiltersKindAndName(t *testing.T) {
	now := time.Now().UTC().Truncate(time.Second)
	eventList := &corev1.EventList{Items: []corev1.Event{
		{InvolvedObject: corev1.ObjectReference{Kind: "Deployment", Name: "web"}, Type: "Normal", Reason: "ScalingReplicaSet", Message: "Scaled up", Count: 2, LastTimestamp: metav1.NewTime(now.Add(-time.Minute))},
		{InvolvedObject: corev1.ObjectReference{Kind: "Deployment", Name: "web"}, Type: "Warning", Reason: "FailedScheduling", Message: "unschedulable", LastTimestamp: metav1.NewTime(now)},
		{InvolvedObject: corev1.ObjectReference{Kind: "Pod", Name: "web-abc"}, Type: "Normal", Reason: "Started", Message: "Container started", LastTimestamp: metav1.NewTime(now.Add(-2 * time.Minute))},
		{InvolvedObject: corev1.ObjectReference{Kind: "Pod", Name: "other-abc"}, Type: "Warning", Reason: "OtherPod", LastTimestamp: metav1.NewTime(now)},
		{InvolvedObject: corev1.ObjectReference{Kind: "StatefulSet", Name: "web"}, Type: "Warning", Reason: "OtherKind"},
		{InvolvedObject: corev1.ObjectReference{Kind: "Deployment", Name: "api"}, Type: "Warning", Reason: "OtherWorkload"},
	}}
	targets := eventTargets{
		workloadKind: "deployment",
		workloadName: "web",
		pods:         map[string]struct{}{"web-abc": {}},
	}
	items := workloadEvents(eventList, targets)
	if len(items) != 3 {
		t.Fatalf("got %d events want 3: %+v", len(items), items)
	}
	if items[0].Reason != "FailedScheduling" || items[1].Reason != "ScalingReplicaSet" || items[2].Reason != "Started" {
		t.Fatalf("events are not newest first: %+v", items)
	}
	if items[1].Count != 2 {
		t.Fatalf("event count: got %d want 2", items[1].Count)
	}
	if items[0].LastSeen != now.Format(time.RFC3339) {
		t.Fatalf("lastSeen: got %q want %q", items[0].LastSeen, now.Format(time.RFC3339))
	}
	if items[2].Object != "Pod/web-abc" {
		t.Fatalf("child object: got %q want Pod/web-abc", items[2].Object)
	}
}

// TestWorkloadEventsUsesEventTimeAndSeriesCount covers the modern event shape,
// where first/last timestamps are empty and the repeated count lives on series.
func TestWorkloadEventsUsesEventTimeAndSeriesCount(t *testing.T) {
	seen := time.Now().UTC().Truncate(time.Second)
	eventList := &corev1.EventList{Items: []corev1.Event{
		{
			InvolvedObject: corev1.ObjectReference{Kind: "DaemonSet", Name: "agent"},
			Type:           "Normal",
			Reason:         "Pulled",
			EventTime:      metav1.NewMicroTime(seen),
			Series:         &corev1.EventSeries{Count: 7},
		},
	}}
	targets := eventTargets{workloadKind: "daemonset", workloadName: "agent", pods: map[string]struct{}{}}
	items := workloadEvents(eventList, targets)
	if len(items) != 1 {
		t.Fatalf("got %d events want 1", len(items))
	}
	if items[0].FirstSeen != seen.Format(time.RFC3339) || items[0].LastSeen != seen.Format(time.RFC3339) {
		t.Fatalf("eventTime fallback: %+v", items[0])
	}
	if items[0].Count != 7 {
		t.Fatalf("series count: got %d want 7", items[0].Count)
	}
}
