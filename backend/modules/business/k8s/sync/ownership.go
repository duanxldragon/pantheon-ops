package sync

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"gorm.io/datatypes"
)

// DiscoveredResource is the adapter-neutral representation of one discovered
// skeleton or infrastructure resource emitted by K8s, VM, MySQL, or Redis adapters.
type DiscoveredResource struct {
	Kind            string         `json:"kind"`
	Namespace       string         `json:"namespace"`
	Name            string         `json:"name"`
	ExternalUID     string         `json:"externalUid"`
	ResourceVersion string         `json:"resourceVersion"`
	OwnershipMode   string         `json:"ownershipMode"`
	Spec            map[string]any `json:"spec"`
	// ExternalLabels are raw labels observed from the external source; they
	// are stored inside external_spec_json and NEVER overwrite platform-owned
	// labels_json once platform metadata exists.
	ExternalLabels map[string]string `json:"externalLabels,omitempty"`
}

// CanonicalSpecChecksum computes a deterministic SHA-256 checksum over the
// normalized external resource spec.
func CanonicalSpecChecksum(spec map[string]any) (string, datatypes.JSON) {
	if spec == nil {
		spec = map[string]any{}
	}
	raw, err := json.Marshal(spec)
	if err != nil {
		raw = []byte("{}")
	}
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:]), datatypes.JSON(raw)
}

// MergeResourceSnapshot applies the three-tier data ownership contract:
//  1. Platform-Authoritative fields (`business_scope_id`, `app_name`, `owner`,
//     `labels_json`) are STRICTLY preserved from `existing` and NEVER overwritten
//     by external sync.
//  2. External-Authoritative fields (`external_uid`, `resource_version`,
//     `external_spec_json`, `checksum`, `last_seen_at`) are always updated from
//     the external observation.
//  3. Controlled-Collab resources compare `desired_spec_json` vs observed
//     `external_spec_json` and emit drift events when diverged.
type snapshotDriftScope struct {
	tenantID  uint64
	sourceID  uint64
	clusterID uint64
	now       time.Time
}

func MergeResourceSnapshot(
	tenantID, sourceID, clusterID uint64,
	existing *SyncResourceState,
	incoming DiscoveredResource,
	now time.Time,
) (SyncResourceState, []SyncDriftEvent, bool) {
	specCopy, checksum, specJSON := prepareIncomingSpec(incoming)
	ownership := strings.TrimSpace(incoming.OwnershipMode)
	if ownership == "" {
		ownership = OwnershipExternalAuthoritative
	}

	if existing == nil {
		created := SyncResourceState{
			TenantID:         tenantID,
			SourceID:         sourceID,
			ClusterID:        clusterID,
			ResourceKind:     strings.TrimSpace(incoming.Kind),
			Namespace:        strings.TrimSpace(incoming.Namespace),
			ResourceName:     strings.TrimSpace(incoming.Name),
			ExternalUID:      strings.TrimSpace(incoming.ExternalUID),
			ResourceVersion:  strings.TrimSpace(incoming.ResourceVersion),
			LifecycleState:   LifecycleDiscovered,
			OwnershipMode:    ownership,
			LabelsJSON:       datatypes.JSON([]byte("{}")),
			ExternalSpecJSON: specJSON,
			Checksum:         checksum,
			FirstSeenAt:      now,
			LastSeenAt:       now,
			CreatedAt:        now,
			UpdatedAt:        now,
		}
		return created, nil, true
	}

	// Copy existing row so EVERY platform-authoritative field
	// (BusinessScopeID, AppName, Owner, LabelsJSON, DesiredSpecJSON) stays 100% untouched!
	merged := *existing
	merged.ExternalUID = strings.TrimSpace(incoming.ExternalUID)
	merged.ResourceVersion = strings.TrimSpace(incoming.ResourceVersion)
	merged.ExternalSpecJSON = specJSON
	merged.Checksum = checksum
	merged.LastSeenAt = now
	merged.DeletedAtExt = nil
	merged.UpdatedAt = now

	changed := hasObservationChanged(existing, &merged)
	recoverLifecycleIfReappeared(&merged)
	drifts := collectSnapshotDrifts(snapshotDriftScope{
		tenantID:  tenantID,
		sourceID:  sourceID,
		clusterID: clusterID,
		now:       now,
	}, existing, &merged, specCopy)
	if len(drifts) > 0 {
		merged.LifecycleState = LifecycleDrifted
	}

	return merged, drifts, changed
}

func prepareIncomingSpec(incoming DiscoveredResource) (map[string]any, string, datatypes.JSON) {
	specCopy := make(map[string]any, len(incoming.Spec)+1)
	for k, v := range incoming.Spec {
		specCopy[k] = v
	}
	if len(incoming.ExternalLabels) > 0 {
		specCopy["externalLabels"] = incoming.ExternalLabels
	}
	checksum, specJSON := CanonicalSpecChecksum(specCopy)
	return specCopy, checksum, specJSON
}

func hasObservationChanged(existing, merged *SyncResourceState) bool {
	return existing.Checksum != merged.Checksum ||
		existing.ExternalUID != merged.ExternalUID ||
		existing.ResourceVersion != merged.ResourceVersion ||
		existing.LifecycleState == LifecycleUnreachable ||
		existing.LifecycleState == LifecycleDeleted
}

func recoverLifecycleIfReappeared(merged *SyncResourceState) {
	if merged.LifecycleState != LifecycleUnreachable && merged.LifecycleState != LifecycleDeleted {
		return
	}
	if merged.BusinessScopeID > 0 || merged.Owner != "" || merged.AppName != "" {
		merged.LifecycleState = LifecycleManaged
		return
	}
	merged.LifecycleState = LifecycleDiscovered
}

func collectSnapshotDrifts(scope snapshotDriftScope, existing, merged *SyncResourceState, specCopy map[string]any) []SyncDriftEvent {
	var drifts []SyncDriftEvent
	if hasExternalUIDReplaced(existing, merged) {
		drifts = append(drifts, SyncDriftEvent{
			TenantID:        scope.tenantID,
			SourceID:        scope.sourceID,
			ClusterID:       scope.clusterID,
			ResourceStateID: existing.ID,
			ResourceKind:    merged.ResourceKind,
			Namespace:       merged.Namespace,
			ResourceName:    merged.ResourceName,
			DriftType:       "external_uid_replaced",
			Severity:        DriftSeverityHigh,
			FieldPath:       "metadata.uid",
			ExpectedValue:   existing.ExternalUID,
			ObservedValue:   merged.ExternalUID,
			Status:          DriftStatusOpen,
			DetectedAt:      scope.now,
		})
	}
	if merged.OwnershipMode == OwnershipControlledCollab && len(existing.DesiredSpecJSON) > 0 {
		if drift := detectDesiredSpecDrift(scope.tenantID, scope.sourceID, scope.clusterID, existing, specCopy, scope.now); drift != nil {
			drifts = append(drifts, *drift)
		}
	}
	if shouldInspectManagedExternalDrift(existing, merged) {
		if field, oldVal, newVal, drifted := detectSignificantFieldChange(existing.ExternalSpecJSON, specCopy); drifted {
			drifts = append(drifts, SyncDriftEvent{
				TenantID:        scope.tenantID,
				SourceID:        scope.sourceID,
				ClusterID:       scope.clusterID,
				ResourceStateID: existing.ID,
				ResourceKind:    merged.ResourceKind,
				Namespace:       merged.Namespace,
				ResourceName:    merged.ResourceName,
				DriftType:       "external_spec_changed",
				Severity:        DriftSeverityWarning,
				FieldPath:       field,
				ExpectedValue:   oldVal,
				ObservedValue:   newVal,
				Status:          DriftStatusOpen,
				DetectedAt:      scope.now,
			})
		}
	}
	return drifts
}

func hasExternalUIDReplaced(existing, merged *SyncResourceState) bool {
	return existing.ExternalUID != "" && merged.ExternalUID != "" && existing.ExternalUID != merged.ExternalUID
}

func shouldInspectManagedExternalDrift(existing, merged *SyncResourceState) bool {
	return merged.OwnershipMode == OwnershipExternalAuthoritative &&
		existing.LifecycleState == LifecycleManaged &&
		existing.Checksum != "" &&
		existing.Checksum != merged.Checksum
}

func detectDesiredSpecDrift(tenantID, sourceID, clusterID uint64, existing *SyncResourceState, observed map[string]any, now time.Time) *SyncDriftEvent {
	var desired map[string]any
	if err := json.Unmarshal(existing.DesiredSpecJSON, &desired); err != nil || len(desired) == 0 {
		return nil
	}
	for k, expectedVal := range desired {
		obsVal := observed[k]
		if fmt.Sprint(expectedVal) != fmt.Sprint(obsVal) {
			return &SyncDriftEvent{
				TenantID:        tenantID,
				SourceID:        sourceID,
				ClusterID:       clusterID,
				ResourceStateID: existing.ID,
				ResourceKind:    existing.ResourceKind,
				Namespace:       existing.Namespace,
				ResourceName:    existing.ResourceName,
				DriftType:       "controlled_collab_drift",
				Severity:        DriftSeverityHigh,
				FieldPath:       k,
				ExpectedValue:   fmt.Sprint(expectedVal),
				ObservedValue:   fmt.Sprint(obsVal),
				Status:          DriftStatusOpen,
				DetectedAt:      now,
			}
		}
	}
	return nil
}

func detectSignificantFieldChange(prevRaw datatypes.JSON, observed map[string]any) (field, prevVal, obsVal string, changed bool) {
	if len(prevRaw) == 0 {
		return "", "", "", false
	}
	var prev map[string]any
	if err := json.Unmarshal(prevRaw, &prev); err != nil {
		return "", "", "", false
	}
	tracked := []string{"version", "role", "replicas", "images", "serverVersion", "connectivityState", "storageClass"}
	for _, key := range tracked {
		p, okP := prev[key]
		o, okO := observed[key]
		if !okP && !okO {
			continue
		}
		ps, os := fmt.Sprint(p), fmt.Sprint(o)
		if ps != os {
			return key, ps, os, true
		}
	}
	return "", "", "", false
}
