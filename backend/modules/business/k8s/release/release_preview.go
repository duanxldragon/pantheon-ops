package release

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"k8s.io/client-go/kubernetes"
)

// errReleasePreviewStale means the live workload changed between the preview
// and the confirmation, so the operator is looking at a different intent.
var errReleasePreviewStale = errors.New("release.preview_stale")

// ReleasePreview describes the observed workload and the requested image before
// any change is applied. It is the evidence the confirmation step compares.
//
//nolint:revive // exported DTO keeps the release domain prefix for API clarity.
type ReleasePreview struct {
	ClusterID         uint64   `json:"clusterId"`
	Namespace         string   `json:"namespace"`
	WorkloadType      string   `json:"workloadType"`
	WorkloadName      string   `json:"workloadName"`
	ContainerName     string   `json:"containerName"`
	ImageBefore       string   `json:"imageBefore"`
	ImageAfter        string   `json:"imageAfter"`
	ImageUnchanged    bool     `json:"imageUnchanged"`
	DesiredReplicas   int32    `json:"desiredReplicas"`
	UpdatedReplicas   int32    `json:"updatedReplicas"`
	AvailableReplicas int32    `json:"availableReplicas"`
	ReadyReplicas     int32    `json:"readyReplicas"`
	Generation        int64    `json:"generation"`
	Revision          string   `json:"revision"`
	ConditionSummary  string   `json:"conditionSummary"`
	Warnings          []string `json:"warnings"`
	PreviewHash       string   `json:"previewHash"`
}

// PreviewRelease observes the live workload without applying anything.
func (s *ReleaseService) PreviewRelease(ctx context.Context, req CreateReleaseRequest, dataScope *common.DataScopeReq) (*ReleasePreview, error) {
	intent, err := normalizeCreateRequest(req)
	if err != nil {
		return nil, err
	}
	if s.namespaceSvc != nil {
		if err := s.namespaceSvc.RequireWrite(intent.ClusterID, intent.Namespace, "release:create"); err != nil {
			return nil, err
		}
	}
	clientset, err := s.clientFor(intent.ClusterID, dataScope)
	if err != nil {
		return nil, err
	}
	observed, err := observeWorkload(ctx, clientset, intent.WorkloadType, intent.Namespace, intent.WorkloadName, intent.ContainerName)
	if err != nil {
		return nil, err
	}
	preview := &ReleasePreview{
		ClusterID:         intent.ClusterID,
		Namespace:         intent.Namespace,
		WorkloadType:      intent.WorkloadType,
		WorkloadName:      intent.WorkloadName,
		ContainerName:     intent.ContainerName,
		ImageBefore:       observed.Image,
		ImageAfter:        intent.Image,
		ImageUnchanged:    observed.Image == intent.Image,
		DesiredReplicas:   observed.DesiredReplicas,
		UpdatedReplicas:   observed.UpdatedReplicas,
		AvailableReplicas: observed.AvailableReplicas,
		ReadyReplicas:     observed.ReadyReplicas,
		Generation:        observed.Generation,
		Revision:          observed.Revision,
		ConditionSummary:  observed.ConditionSummary,
	}
	preview.Warnings = previewWarnings(preview)
	preview.PreviewHash = previewHash(preview)
	return preview, nil
}

func previewWarnings(preview *ReleasePreview) []string {
	warnings := make([]string, 0, 2)
	if preview.ImageUnchanged {
		warnings = append(warnings, "release.preview.image_unchanged")
	}
	if preview.DesiredReplicas > 0 && preview.AvailableReplicas < preview.DesiredReplicas {
		warnings = append(warnings, "release.preview.degraded")
	}
	return warnings
}

// previewHash fingerprints the observed intent so Create can reject a
// confirmation produced from a stale preview.
func previewHash(preview *ReleasePreview) string {
	raw := strings.Join([]string{
		fmt.Sprint(preview.ClusterID),
		preview.Namespace,
		preview.WorkloadType,
		preview.WorkloadName,
		preview.ContainerName,
		preview.ImageBefore,
		preview.ImageAfter,
		fmt.Sprint(preview.Generation),
	}, "|")
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

// ensurePreviewCurrent rejects a confirmation whose preview no longer matches
// the live workload. An empty hash keeps the previous behaviour for API clients
// that do not preview first.
func ensurePreviewCurrent(ctx context.Context, clientset kubernetes.Interface, intent releaseRequestSnapshot, expectedHash string) error {
	if expectedHash == "" {
		return nil
	}
	observed, err := observeWorkload(ctx, clientset, intent.WorkloadType, intent.Namespace, intent.WorkloadName, intent.ContainerName)
	if err != nil {
		return err
	}
	current := previewHash(&ReleasePreview{
		ClusterID:     intent.ClusterID,
		Namespace:     intent.Namespace,
		WorkloadType:  intent.WorkloadType,
		WorkloadName:  intent.WorkloadName,
		ContainerName: intent.ContainerName,
		ImageBefore:   observed.Image,
		ImageAfter:    intent.Image,
		Generation:    observed.Generation,
	})
	if current != expectedHash {
		return errReleasePreviewStale
	}
	return nil
}
