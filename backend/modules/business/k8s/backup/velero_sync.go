package backup

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"gorm.io/datatypes"
	"gorm.io/gorm"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

const (
	// veleroUnavailableMessage is returned when a cluster has no Velero namespace.
	veleroUnavailableMessage = "velero.not_installed"
	// bslSecretPrefix names the object-storage credential secret owned by the
	// platform. Velero reads it from its own namespace.
	bslSecretPrefix = "pantheon-bsl-" //nolint:gosec // secret object name prefix, not credential material.
	// bslSecretKey is the key Velero expects inside the credential secret.
	bslSecretKey = "cloud"
)

// SyncCluster imports the live Velero state of a cluster into the registry so
// backups, schedules, restores and storage locations created outside the
// platform become visible and keep the status Velero reports.
//
// The registry rows are preloaded once per kind and written inside a single
// transaction; a cluster with hundreds of backups must stay inside the caller's
// request budget.
func (s *BackupService) SyncCluster(ctx context.Context, clusterID uint64, dataScope *common.DataScopeReq, createdBy string) (*VeleroSyncResponse, error) {
	vc, err := s.veleroClient(ctx, clusterID, dataScope)
	if err != nil {
		return nil, err
	}
	opCtx, cancel := shared.WithCustomTimeout(ctx, backupOpTimeout)
	defer cancel()
	installed, err := vc.IsInstalled(opCtx)
	if err != nil {
		return nil, err
	}
	if !installed {
		return nil, errors.New(veleroUnavailableMessage)
	}

	backups, err := vc.ListBackups(opCtx)
	if err != nil {
		return nil, fmt.Errorf("backup.list_failed: %w", err)
	}
	schedules, err := vc.ListSchedules(opCtx)
	if err != nil {
		return nil, fmt.Errorf("schedule.list_failed: %w", err)
	}
	restores, err := vc.ListRestores(opCtx)
	if err != nil {
		return nil, fmt.Errorf("restore.list_failed: %w", err)
	}
	locations, err := vc.ListBackupStorageLocations(opCtx)
	if err != nil {
		return nil, fmt.Errorf("location.list_failed: %w", err)
	}

	err = s.scoped(s.db).Transaction(func(tx *gorm.DB) error {
		if err := s.syncBackups(tx, clusterID, backups.Items, createdBy); err != nil {
			return err
		}
		if err := s.syncSchedules(tx, clusterID, schedules.Items, createdBy); err != nil {
			return err
		}
		if err := s.syncRestores(tx, clusterID, restores.Items, createdBy); err != nil {
			return err
		}
		return s.syncLocations(tx, clusterID, locations.Items)
	})
	if err != nil {
		return nil, err
	}

	return &VeleroSyncResponse{
		ClusterID: clusterID,
		Backups:   len(backups.Items),
		Schedules: len(schedules.Items),
		Restores:  len(restores.Items),
		Locations: len(locations.Items),
	}, nil
}

func (s *BackupService) syncBackups(tx *gorm.DB, clusterID uint64, items []unstructured.Unstructured, createdBy string) error {
	existing := existingNames(tx, &VeleroBackup{}, clusterID)
	for i := range items {
		item := &items[i]
		phase := nestedStringField(item.Object, "status", "phase")
		updates := map[string]interface{}{
			"status":              veleroPhaseToStatus(phase),
			"phase":               phase,
			"errors":              nestedIntField(item.Object, "status", "errors"),
			"warnings":            nestedIntField(item.Object, "status", "warnings"),
			"start_time":          nestedTimeField(item.Object, "status", "startTimestamp"),
			"completion_time":     nestedTimeField(item.Object, "status", "completionTimestamp"),
			"expiration":          nestedTimeField(item.Object, "status", "expiration"),
			"storage_location":    nestedStringField(item.Object, "spec", "storageLocation"),
			"included_namespaces": jsonColumn(nestedStringSliceField(item.Object, "spec", "includedNamespaces")),
			"excluded_namespaces": jsonColumn(nestedStringSliceField(item.Object, "spec", "excludedNamespaces")),
			"included_resources":  jsonColumn(nestedStringSliceField(item.Object, "spec", "includedResources")),
			"excluded_resources":  jsonColumn(nestedStringSliceField(item.Object, "spec", "excludedResources")),
		}
		if ttl := nestedStringField(item.Object, "spec", "ttl"); ttl != "" {
			updates["ttl"] = ttlHours(ttl)
		}
		if id, ok := existing[item.GetName()]; ok {
			if err := tx.Model(&VeleroBackup{}).Where(whereByID, id).Updates(updates).Error; err != nil {
				return err
			}
			continue
		}
		record := VeleroBackup{
			TenantID:           s.TenantOwnerID(),
			Name:               item.GetName(),
			ClusterID:          clusterID,
			BackupType:         BackupTypeFull,
			Status:             veleroPhaseToStatus(phase),
			Phase:              phase,
			CreatedBy:          createdBy,
			IncludedNamespaces: jsonColumn(nestedStringSliceField(item.Object, "spec", "includedNamespaces")),
			ExcludedNamespaces: jsonColumn(nestedStringSliceField(item.Object, "spec", "excludedNamespaces")),
			IncludedResources:  jsonColumn(nestedStringSliceField(item.Object, "spec", "includedResources")),
			ExcludedResources:  jsonColumn(nestedStringSliceField(item.Object, "spec", "excludedResources")),
			StorageLocation:    nestedStringField(item.Object, "spec", "storageLocation"),
			StartTime:          nestedTimeField(item.Object, "status", "startTimestamp"),
			CompletionTime:     nestedTimeField(item.Object, "status", "completionTimestamp"),
			Expiration:         nestedTimeField(item.Object, "status", "expiration"),
		}
		if ttl, ok := updates["ttl"].(int); ok {
			record.TTL = ttl
		}
		if err := tx.Create(&record).Error; err != nil {
			return err
		}
	}
	return nil
}

func (s *BackupService) syncSchedules(tx *gorm.DB, clusterID uint64, items []unstructured.Unstructured, createdBy string) error {
	existing := existingNames(tx, &VeleroSchedule{}, clusterID)
	for i := range items {
		item := &items[i]
		template, _, _ := unstructured.NestedMap(item.Object, "spec", "template")
		templateJSON := jsonColumnFromMap(template)
		paused, _, _ := unstructured.NestedBool(item.Object, "spec", "paused")
		phase := nestedStringField(item.Object, "status", "phase")
		updates := map[string]interface{}{
			"cron_expression":    nestedStringField(item.Object, "spec", "schedule"),
			"enabled":            !paused,
			"backup_template":    templateJSON,
			"phase":              phase,
			"last_backup_time":   nestedTimeField(item.Object, "status", "lastBackup"),
			"last_backup_status": nestedStringField(item.Object, "status", "lastBackupStatus"),
		}
		if id, ok := existing[item.GetName()]; ok {
			if err := tx.Model(&VeleroSchedule{}).Where(whereByID, id).Updates(updates).Error; err != nil {
				return err
			}
			continue
		}
		record := VeleroSchedule{
			TenantID:       s.TenantOwnerID(),
			Name:           item.GetName(),
			ClusterID:      clusterID,
			CronExpression: nestedStringField(item.Object, "spec", "schedule"),
			Enabled:        !paused,
			BackupTemplate: templateJSON,
			Phase:          phase,
			CreatedBy:      createdBy,
		}
		if err := tx.Create(&record).Error; err != nil {
			return err
		}
	}
	return nil
}

func (s *BackupService) syncRestores(tx *gorm.DB, clusterID uint64, items []unstructured.Unstructured, createdBy string) error {
	existing := existingNames(tx, &VeleroRestore{}, clusterID)
	for i := range items {
		item := &items[i]
		phase := nestedStringField(item.Object, "status", "phase")
		updates := map[string]interface{}{
			"backup_name":     nestedStringField(item.Object, "spec", "backupName"),
			"status":          veleroPhaseToStatus(phase),
			"phase":           phase,
			"errors":          nestedIntField(item.Object, "status", "errors"),
			"warnings":        nestedIntField(item.Object, "status", "warnings"),
			"start_time":      nestedTimeField(item.Object, "status", "startTimestamp"),
			"completion_time": nestedTimeField(item.Object, "status", "completionTimestamp"),
		}
		if id, ok := existing[item.GetName()]; ok {
			if err := tx.Model(&VeleroRestore{}).Where(whereByID, id).Updates(updates).Error; err != nil {
				return err
			}
			continue
		}
		record := VeleroRestore{
			TenantID:   s.TenantOwnerID(),
			Name:       item.GetName(),
			ClusterID:  clusterID,
			BackupName: nestedStringField(item.Object, "spec", "backupName"),
			Status:     veleroPhaseToStatus(phase),
			Phase:      phase,
			CreatedBy:  createdBy,
		}
		if err := tx.Create(&record).Error; err != nil {
			return err
		}
	}
	return nil
}

func (s *BackupService) syncLocations(tx *gorm.DB, clusterID uint64, items []unstructured.Unstructured) error {
	existing := existingNames(tx, &VeleroStorageLocation{}, clusterID)
	for i := range items {
		item := &items[i]
		spec, _, _ := unstructured.NestedMap(item.Object, "spec")
		config := nestedStringMapField(item.Object, "spec", "config")
		bucket := nestedStringField(item.Object, "spec", "objectStorage", "bucket")
		updates := map[string]interface{}{
			"cluster_id": clusterID,
			"provider":   nestedStringField(item.Object, "spec", "provider"),
			"bucket":     bucket,
			"region":     config["region"],
			"endpoint":   config["s3Url"],
			"is_default": nestedBoolField(item.Object, "spec", "default"),
			"phase":      nestedStringField(item.Object, "status", "phase"),
			"message":    nestedStringField(item.Object, "status", "message"),
			"config":     jsonColumnFromMap(spec),
		}
		if id, ok := existing[item.GetName()]; ok {
			if err := tx.Model(&VeleroStorageLocation{}).Where(whereByID, id).Updates(updates).Error; err != nil {
				return err
			}
			continue
		}
		record := VeleroStorageLocation{
			TenantID:  s.TenantOwnerID(),
			Name:      item.GetName(),
			ClusterID: clusterID,
			Provider:  nestedStringField(item.Object, "spec", "provider"),
			Bucket:    bucket,
			Region:    config["region"],
			Endpoint:  config["s3Url"],
			IsDefault: nestedBoolField(item.Object, "spec", "default"),
			Phase:     nestedStringField(item.Object, "status", "phase"),
			Message:   nestedStringField(item.Object, "status", "message"),
			Config:    jsonColumnFromMap(spec),
		}
		if err := tx.Create(&record).Error; err != nil {
			return err
		}
	}
	return nil
}

// existingNames maps the registry rows of a kind to their ids for a cluster.
func existingNames(tx *gorm.DB, model interface{}, clusterID uint64) map[string]uint64 {
	var rows []struct {
		ID   uint64
		Name string
	}
	_ = tx.Model(model).Where("cluster_id = ?", clusterID).Select("id, name").Scan(&rows).Error
	result := make(map[string]uint64, len(rows))
	for _, row := range rows {
		result[row.Name] = row.ID
	}
	return result
}

// applyStorageLocationCRD projects a registry row onto the cluster: the object
// storage credential secret is written first, then the BackupStorageLocation
// is created or replaced.
func (s *BackupService) applyStorageLocationCRD(ctx context.Context, clusterID uint64, record *VeleroStorageLocation, accessKey, secretKey string, dataScope *common.DataScopeReq) error {
	vc, err := s.veleroClient(ctx, clusterID, dataScope)
	if err != nil {
		return err
	}
	opCtx, cancel := shared.WithCustomTimeout(ctx, backupOpTimeout)
	defer cancel()

	secretName := bslSecretName(record.Name)
	if accessKey != "" || secretKey != "" {
		credentials := fmt.Sprintf("[default]\naws_access_key_id=%s\naws_secret_access_key=%s\n", accessKey, secretKey)
		if err := vc.UpsertCredentialSecret(opCtx, secretName, map[string][]byte{bslSecretKey: []byte(credentials)}); err != nil {
			return fmt.Errorf("location.credential_failed: %w", err)
		}
	}

	spec := backupStorageLocationSpec(record, secretName)
	if err := vc.UpdateBackupStorageLocation(opCtx, record.Name, spec); err != nil {
		return fmt.Errorf("location.crd_apply_failed: %w", err)
	}
	return nil
}

func (s *BackupService) removeStorageLocationCRD(ctx context.Context, clusterID uint64, record *VeleroStorageLocation, dataScope *common.DataScopeReq) error {
	vc, err := s.veleroClient(ctx, clusterID, dataScope)
	if err != nil {
		return err
	}
	opCtx, cancel := shared.WithCustomTimeout(ctx, backupOpTimeout)
	defer cancel()
	if err := vc.DeleteBackupStorageLocation(opCtx, record.Name); err != nil {
		return fmt.Errorf("location.crd_delete_failed: %w", err)
	}
	return nil
}

func backupStorageLocationSpec(record *VeleroStorageLocation, secretName string) map[string]interface{} {
	provider := record.Provider
	// MinIO is S3-compatible; Velero only knows the aws provider.
	if provider == ProviderMinio {
		provider = ProviderAWS
	}
	region := record.Region
	if region == "" {
		region = "us-east-1"
	}
	config := map[string]interface{}{
		"region":           region,
		"s3ForcePathStyle": "true",
	}
	if record.Endpoint != "" {
		config["s3Url"] = record.Endpoint
	}
	spec := map[string]interface{}{
		"provider":      provider,
		"objectStorage": map[string]interface{}{"bucket": record.Bucket},
		"config":        config,
	}
	if secretName != "" && record.AccessKeyID != "" {
		spec["credential"] = map[string]interface{}{"name": secretName, "key": bslSecretKey}
	}
	if record.IsDefault {
		spec["default"] = true
	}
	return spec
}

func bslSecretName(name string) string {
	safe := strings.ToLower(name)
	var b strings.Builder
	for _, r := range safe {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '-':
			b.WriteRune(r)
		default:
			b.WriteRune('-')
		}
	}
	return bslSecretPrefix + strings.Trim(b.String(), "-")
}

func veleroPhaseToStatus(phase string) string {
	switch phase {
	case "Completed":
		return StatusCompleted
	case "Failed", "PartiallyFailed":
		return StatusFailed
	case "InProgress", "New", "Finalizing", "Deleting", "WaitingForPluginOperations":
		return StatusInProgress
	default:
		return StatusNew
	}
}

func nestedStringField(obj map[string]interface{}, fields ...string) string {
	value, _, _ := unstructured.NestedString(obj, fields...)
	return value
}

func nestedBoolField(obj map[string]interface{}, fields ...string) bool {
	value, _, _ := unstructured.NestedBool(obj, fields...)
	return value
}

func nestedIntField(obj map[string]interface{}, fields ...string) int {
	value, _, _ := unstructured.NestedInt64(obj, fields...)
	return int(value)
}

func nestedTimeField(obj map[string]interface{}, fields ...string) *time.Time {
	raw := nestedStringField(obj, fields...)
	if raw == "" {
		return nil
	}
	parsed, err := time.Parse(time.RFC3339, raw)
	if err != nil {
		return nil
	}
	return &parsed
}

func nestedStringSliceField(obj map[string]interface{}, fields ...string) []string {
	values, _, _ := unstructured.NestedStringSlice(obj, fields...)
	return values
}

func nestedStringMapField(obj map[string]interface{}, fields ...string) map[string]string {
	values, _, _ := unstructured.NestedStringMap(obj, fields...)
	return values
}

func jsonColumn(values []string) datatypes.JSON {
	if len(values) == 0 {
		return nil
	}
	encoded, err := json.Marshal(values)
	if err != nil {
		return nil
	}
	return encoded
}

func jsonColumnFromMap(value map[string]interface{}) datatypes.JSON {
	if value == nil {
		return nil
	}
	encoded, err := json.Marshal(value)
	if err != nil {
		return nil
	}
	return encoded
}

func ttlHours(raw string) int {
	// Velero TTLs look like "720h0m0s"; keep whole hours only.
	duration, err := time.ParseDuration(raw)
	if err != nil {
		return 0
	}
	return int(duration.Hours())
}
