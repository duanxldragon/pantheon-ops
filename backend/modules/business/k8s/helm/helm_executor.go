package helm

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os/exec"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gopkg.in/yaml.v3"
	"gorm.io/gorm"
	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

const (
	helmSecretType       = corev1.SecretType("helm.sh/release.v1")
	helmStatusDeployed   = "deployed"
	helmStatusSuperseded = "superseded"
	helmStatusFailed     = "failed"
	helmStatusUninstall  = "uninstalled"
	execModeK8sAPI       = "k8s-api"
	execModeHelmCLI      = "helm-cli"
	execModeClusterSync  = "cluster-sync"
	kindConfigMap        = "ConfigMap"
)

// CLIRunner abstracts controlled helm CLI execution for production and tests.
type CLIRunner interface {
	Available() bool
	Run(ctx context.Context, args ...string) (string, error)
}

type osHelmCLIRunner struct{}

func (osHelmCLIRunner) Available() bool {
	_, err := exec.LookPath("helm")
	return err == nil
}

func (osHelmCLIRunner) Run(ctx context.Context, args ...string) (string, error) {
	// Validate executable name via LookPath and disallow shell interpolation.
	bin, err := exec.LookPath("helm")
	if err != nil {
		return "", err
	}
	cmd := exec.CommandContext(ctx, bin, args...) //nolint:gosec // args are structured helm subcommand arguments
	configureHiddenCommand(cmd)
	out, err := cmd.CombinedOutput()
	return string(out), err
}

// DryRunHelmReleaseRequest previews rendered manifests without mutating the cluster.
type DryRunHelmReleaseRequest struct {
	ClusterID     uint64 `json:"clusterId" binding:"required"`
	Namespace     string `json:"namespace" binding:"required"`
	Name          string `json:"name" binding:"required"`
	Chart         string `json:"chart"`
	Version       string `json:"version"`
	ValuesYAML    string `json:"valuesYaml"`
	ManifestsYAML string `json:"manifestsYaml"`
}

// RenderedResource summarizes one Kubernetes object parsed from rendered manifests.
type RenderedResource struct {
	APIVersion string `json:"apiVersion"`
	Kind       string `json:"kind"`
	Namespace  string `json:"namespace"`
	Name       string `json:"name"`
}

// DryRunHelmReleaseResponse contains rendered manifests and validation results.
type DryRunHelmReleaseResponse struct {
	Name              string             `json:"name"`
	Namespace         string             `json:"namespace"`
	Chart             string             `json:"chart"`
	Version           string             `json:"version"`
	Mode              string             `json:"mode"`
	Valid             bool               `json:"valid"`
	RenderedManifests string             `json:"renderedManifests"`
	Resources         []RenderedResource `json:"resources"`
	Warnings          []string           `json:"warnings,omitempty"`
}

// UpgradeHelmReleaseRequest installs or upgrades a Helm release in a live cluster.
type UpgradeHelmReleaseRequest struct {
	ClusterID     uint64 `json:"clusterId" binding:"required"`
	Namespace     string `json:"namespace" binding:"required"`
	Name          string `json:"name" binding:"required"`
	Chart         string `json:"chart"`
	Version       string `json:"version"`
	AppVersion    string `json:"appVersion"`
	ValuesYAML    string `json:"valuesYaml"`
	ManifestsYAML string `json:"manifestsYaml"`
}

// RollbackHelmReleaseRequest rolls a Helm release back to an earlier revision.
type RollbackHelmReleaseRequest struct {
	TargetRevision int `json:"targetRevision"`
}

// SyncHelmReleasesRequest imports live Helm releases from a Kubernetes cluster.
type SyncHelmReleasesRequest struct {
	ClusterID uint64 `json:"clusterId" binding:"required"`
	Namespace string `json:"namespace"`
}

// SyncHelmReleasesResponse reports the number of synchronized releases.
type SyncHelmReleasesResponse struct {
	Synced int           `json:"synced"`
	Items  []HelmRelease `json:"items"`
}

// HelmReleaseRevision summarizes one revision decoded from a Helm release Secret.
//
//nolint:revive // retained as the public Helm revision DTO name.
type HelmReleaseRevision struct {
	Revision    int    `json:"revision"`
	Status      string `json:"status"`
	Chart       string `json:"chart"`
	Version     string `json:"version"`
	AppVersion  string `json:"appVersion"`
	Description string `json:"description"`
	UpdatedAt   string `json:"updatedAt"`
}

// helmSecretRelease models the JSON payload stored inside a Helm v3 release Secret.
type helmSecretRelease struct {
	Name      string          `json:"name"`
	Namespace string          `json:"namespace"`
	Version   int             `json:"version"`
	Info      helmReleaseInfo `json:"info"`
	Chart     helmChartData   `json:"chart"`
	Config    map[string]any  `json:"config,omitempty"`
	Manifest  string          `json:"manifest"`
}

type helmReleaseInfo struct {
	FirstDeployed string `json:"first_deployed,omitempty"`
	LastDeployed  string `json:"last_deployed,omitempty"`
	Description   string `json:"description,omitempty"`
	Status        string `json:"status"`
}

type helmChartData struct {
	Metadata helmChartMetadata `json:"metadata"`
}

type helmChartMetadata struct {
	Name       string `json:"name"`
	Version    string `json:"version"`
	AppVersion string `json:"appVersion,omitempty"`
}

func (s *HelmService) resolveClientset(ctx context.Context, clusterID uint64, dataScope *common.DataScopeReq) (kubernetes.Interface, error) {
	if s.clientsetFactory != nil {
		return s.clientsetFactory(ctx, clusterID, dataScope)
	}
	cSvc := s.clusterSvc
	if cSvc == nil && s.db != nil {
		cSvc = cluster.NewClusterService(s.db).WithTenantContext(s.tenantCtx)
	}
	if cSvc == nil {
		return nil, errors.New("k8s.cluster.provider_required")
	}
	return cSvc.GetClientsetWithContext(ctx, clusterID, dataScope)
}

func (s *HelmService) requireNamespaceWrite(clusterID uint64, ns, action string) error {
	nsSvc := s.namespaceSvc
	if nsSvc == nil {
		return nil
	}
	return nsSvc.RequireWrite(clusterID, ns, action)
}

func (s *HelmService) requireNamespaceRead(ctx context.Context, clusterID uint64, ns string, dataScope *common.DataScopeReq) error {
	nsSvc := s.namespaceSvc
	if nsSvc == nil {
		return nil
	}
	return nsSvc.RequireReadForClusterWithContext(ctx, clusterID, ns, dataScope)
}

// DryRun renders manifests (via helm CLI when available and chart is given, or
// via built-in manifest rendering/validation) without mutating the cluster.
func (s *HelmService) DryRun(req DryRunHelmReleaseRequest, dataScope *common.DataScopeReq) (*DryRunHelmReleaseResponse, error) {
	name := strings.TrimSpace(req.Name)
	ns := strings.TrimSpace(req.Namespace)
	if name == "" || ns == "" || req.ClusterID == 0 {
		return nil, common.NewBadRequest(msgParamInvalid)
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()
	if err := s.requireNamespaceRead(ctx, req.ClusterID, ns, dataScope); err != nil {
		return nil, err
	}

	mode := execModeK8sAPI
	rendered := strings.TrimSpace(req.ManifestsYAML)
	var warnings []string

	runner := s.cliRunner
	if runner == nil {
		runner = osHelmCLIRunner{}
	}
	if rendered == "" && strings.TrimSpace(req.Chart) != "" && runner.Available() {
		args := []string{"template", name, strings.TrimSpace(req.Chart), "--namespace", ns}
		if v := strings.TrimSpace(req.Version); v != "" {
			args = append(args, "--version", v)
		}
		if out, err := runner.Run(ctx, args...); err == nil && strings.TrimSpace(out) != "" {
			rendered = out
			mode = execModeHelmCLI
		} else if err != nil {
			warnings = append(warnings, "helm template unavailable, using built-in manifest renderer")
		}
	}

	if rendered == "" {
		rendered = defaultReleaseManifest(name, ns, req.Chart, req.Version, req.ValuesYAML)
	}
	resources, err := parseRenderedResources(rendered, ns)
	if err != nil {
		return nil, common.NewBadRequest("k8s.helm.invalid_manifest")
	}
	return &DryRunHelmReleaseResponse{
		Name:              name,
		Namespace:         ns,
		Chart:             req.Chart,
		Version:           req.Version,
		Mode:              mode,
		Valid:             true,
		RenderedManifests: rendered,
		Resources:         resources,
		Warnings:          warnings,
	}, nil
}

// Upgrade installs or upgrades a Helm release against the live Kubernetes cluster,
// applies rendered manifests, writes a genuine Helm v3 sh.helm.release.v1 Secret,
// and persists the real runtime status in DB.
func (s *HelmService) Upgrade(req UpgradeHelmReleaseRequest, dataScope *common.DataScopeReq) (*HelmRelease, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	name := strings.TrimSpace(req.Name)
	ns := strings.TrimSpace(req.Namespace)
	if name == "" || ns == "" || req.ClusterID == 0 {
		return nil, common.NewBadRequest(msgParamInvalid)
	}
	if err := s.requireNamespaceWrite(req.ClusterID, ns, "helm:upgrade"); err != nil {
		return nil, err
	}

	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()
	clientset, err := s.resolveClientset(ctx, req.ClusterID, dataScope)
	if err != nil {
		return nil, err
	}

	rendered, mode := s.renderUpgradeManifest(ctx, name, ns, req)
	ensureHelmTargetNamespace(ctx, clientset, ns)
	nextRev := nextReleaseRevision(ctx, clientset, ns, name)

	applyErr := applyManifests(ctx, clientset, ns, rendered)
	status, desc := resolveUpgradeOutcome(nextRev, applyErr)

	// Mark prior deployed revision secrets as superseded on success.
	if applyErr == nil {
		markPreviousRevisionsSuperseded(ctx, clientset, ns, name, nextRev)
	}

	now := time.Now().UTC().Format(time.RFC3339)
	relPayload := helmSecretRelease{
		Name:      name,
		Namespace: ns,
		Version:   nextRev,
		Info: helmReleaseInfo{
			FirstDeployed: now,
			LastDeployed:  now,
			Description:   desc,
			Status:        status,
		},
		Chart: helmChartData{
			Metadata: helmChartMetadata{
				Name:       req.Chart,
				Version:    req.Version,
				AppVersion: req.AppVersion,
			},
		},
		Config:   parseHelmValuesConfig(req.ValuesYAML),
		Manifest: rendered,
	}
	if err := writeReleaseSecret(ctx, clientset, relPayload); err != nil {
		return nil, err
	}

	record, err := s.upsertReleaseRecord(HelmRelease{
		TenantID:      tenant.OwnerTenantID(s.tenantCtx),
		Name:          name,
		ClusterID:     req.ClusterID,
		Namespace:     ns,
		Chart:         req.Chart,
		Version:       req.Version,
		AppVersion:    req.AppVersion,
		Revision:      nextRev,
		ExecutionMode: mode,
		ValuesYAML:    req.ValuesYAML,
		Manifest:      rendered,
		Notes:         desc,
		Status:        status,
	})
	if err != nil {
		return nil, err
	}
	if applyErr != nil {
		return record, common.NewBadRequest("k8s.helm.apply_failed")
	}
	return record, nil
}

func (s *HelmService) renderUpgradeManifest(ctx context.Context, name, ns string, req UpgradeHelmReleaseRequest) (string, string) {
	rendered := strings.TrimSpace(req.ManifestsYAML)
	mode := execModeK8sAPI
	runner := s.cliRunner
	if runner == nil {
		runner = osHelmCLIRunner{}
	}
	if rendered == "" && strings.TrimSpace(req.Chart) != "" && runner.Available() {
		args := []string{"template", name, strings.TrimSpace(req.Chart), "--namespace", ns}
		if v := strings.TrimSpace(req.Version); v != "" {
			args = append(args, "--version", v)
		}
		if out, runErr := runner.Run(ctx, args...); runErr == nil && strings.TrimSpace(out) != "" {
			rendered = out
			mode = execModeHelmCLI
		}
	}
	if rendered == "" {
		rendered = defaultReleaseManifest(name, ns, req.Chart, req.Version, req.ValuesYAML)
	}
	return rendered, mode
}

func ensureHelmTargetNamespace(ctx context.Context, clientset kubernetes.Interface, ns string) {
	if _, err := clientset.CoreV1().Namespaces().Get(ctx, ns, metav1.GetOptions{}); apierrors.IsNotFound(err) {
		_, _ = clientset.CoreV1().Namespaces().Create(ctx, &corev1.Namespace{ObjectMeta: metav1.ObjectMeta{Name: ns}}, metav1.CreateOptions{})
	}
}

func nextReleaseRevision(ctx context.Context, clientset kubernetes.Interface, ns, name string) int {
	prevRevisions, _ := listReleaseSecrets(ctx, clientset, ns, name)
	nextRev := 1
	for _, r := range prevRevisions {
		if r.Version >= nextRev {
			nextRev = r.Version + 1
		}
	}
	return nextRev
}

func resolveUpgradeOutcome(nextRev int, applyErr error) (string, string) {
	if applyErr != nil {
		return helmStatusFailed, applyErr.Error()
	}
	if nextRev == 1 {
		return helmStatusDeployed, "Install complete"
	}
	return helmStatusDeployed, "Upgrade complete"
}

func parseHelmValuesConfig(valuesYAML string) map[string]any {
	var cfg map[string]any
	if strings.TrimSpace(valuesYAML) != "" {
		_ = yaml.Unmarshal([]byte(valuesYAML), &cfg)
	}
	return cfg
}

// Rollback restores a Helm release to an earlier revision stored in the cluster's
// sh.helm.release.v1 Secret and records a new deployed revision.
func (s *HelmService) Rollback(id uint64, targetRevision int, dataScope *common.DataScopeReq) (*HelmRelease, error) {
	record, err := s.findScopedRelease(id, dataScope)
	if err != nil {
		return nil, err
	}
	if err := s.requireNamespaceWrite(record.ClusterID, record.Namespace, "helm:rollback"); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()
	clientset, err := s.resolveClientset(ctx, record.ClusterID, dataScope)
	if err != nil {
		return nil, err
	}

	revisions, err := listReleaseSecrets(ctx, clientset, record.Namespace, record.Name)
	if err != nil || len(revisions) == 0 {
		return nil, common.NewNotFound("k8s.helm.revision_not_found")
	}
	latest := revisions[len(revisions)-1]
	if targetRevision <= 0 {
		targetRevision = latest.Version - 1
	}
	if targetRevision <= 0 {
		return nil, common.NewBadRequest("k8s.helm.invalid_revision")
	}

	var target *helmSecretRelease
	for i := range revisions {
		if revisions[i].Version == targetRevision {
			target = &revisions[i]
			break
		}
	}
	if target == nil {
		return nil, common.NewNotFound("k8s.helm.revision_not_found")
	}

	if err := applyManifests(ctx, clientset, record.Namespace, target.Manifest); err != nil {
		return nil, err
	}
	nextRev := latest.Version + 1
	markPreviousRevisionsSuperseded(ctx, clientset, record.Namespace, record.Name, nextRev)

	now := time.Now().UTC().Format(time.RFC3339)
	rolled := helmSecretRelease{
		Name:      record.Name,
		Namespace: record.Namespace,
		Version:   nextRev,
		Info: helmReleaseInfo{
			FirstDeployed: target.Info.FirstDeployed,
			LastDeployed:  now,
			Description:   fmt.Sprintf("Rollback to %d", targetRevision),
			Status:        helmStatusDeployed,
		},
		Chart:    target.Chart,
		Config:   target.Config,
		Manifest: target.Manifest,
	}
	if err := writeReleaseSecret(ctx, clientset, rolled); err != nil {
		return nil, err
	}

	record.Chart = target.Chart.Metadata.Name
	record.Version = target.Chart.Metadata.Version
	record.AppVersion = target.Chart.Metadata.AppVersion
	record.Revision = nextRev
	record.Manifest = target.Manifest
	record.Status = helmStatusDeployed
	record.ExecutionMode = execModeK8sAPI
	record.Notes = rolled.Info.Description
	if err := s.tenantScoped(s.db).Save(record).Error; err != nil {
		return nil, err
	}
	projectReleaseStatus(record)
	return record, nil
}

// Uninstall removes the release's Kubernetes resources and sh.helm.release.v1 Secrets
// from the cluster and marks the DB row as uninstalled.
func (s *HelmService) Uninstall(id uint64, dataScope *common.DataScopeReq) (*HelmRelease, error) {
	record, err := s.findScopedRelease(id, dataScope)
	if err != nil {
		return nil, err
	}
	if err := s.requireNamespaceWrite(record.ClusterID, record.Namespace, "helm:uninstall"); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()
	clientset, err := s.resolveClientset(ctx, record.ClusterID, dataScope)
	if err != nil {
		return nil, err
	}

	manifest := record.Manifest
	revisions, _ := listReleaseSecrets(ctx, clientset, record.Namespace, record.Name)
	if manifest == "" && len(revisions) > 0 {
		manifest = revisions[len(revisions)-1].Manifest
	}
	if manifest != "" {
		deleteManifests(ctx, clientset, record.Namespace, manifest)
	}
	for _, r := range revisions {
		secName := releaseSecretName(record.Name, r.Version)
		_ = clientset.CoreV1().Secrets(record.Namespace).Delete(ctx, secName, metav1.DeleteOptions{})
	}

	record.Status = helmStatusUninstall
	record.ExecutionMode = execModeK8sAPI
	record.Notes = "Uninstalled from cluster"
	if err := s.tenantScoped(s.db).Save(record).Error; err != nil {
		return nil, err
	}
	projectReleaseStatus(record)
	return record, nil
}

func collectLatestHelmSecretReleases(secretItems []corev1.Secret) map[string]helmSecretRelease {
	latestByKey := make(map[string]helmSecretRelease)
	for i := range secretItems {
		rel, err := decodeReleaseSecret(&secretItems[i])
		if err != nil {
			continue
		}
		key := rel.Namespace + "/" + rel.Name
		if prev, exists := latestByKey[key]; !exists || rel.Version > prev.Version {
			latestByKey[key] = *rel
		}
	}
	return latestByKey
}

func sortHelmReleasesByNamespaceName(items []HelmRelease) {
	sort.Slice(items, func(i, j int) bool {
		if items[i].Namespace != items[j].Namespace {
			return items[i].Namespace < items[j].Namespace
		}
		return items[i].Name < items[j].Name
	})
}

// SyncFromCluster discovers real Helm v3 release Secrets (sh.helm.release.v1.*)
// in the cluster, decodes their gzipped payloads, and upserts latest revisions into DB.
func (s *HelmService) SyncFromCluster(clusterID uint64, ns string, dataScope *common.DataScopeReq) (*SyncHelmReleasesResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	if clusterID == 0 {
		return nil, common.NewBadRequest(msgParamInvalid)
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()
	trimmedNS := strings.TrimSpace(ns)
	if trimmedNS != "" {
		if err := s.requireNamespaceRead(ctx, clusterID, ns, dataScope); err != nil {
			return nil, err
		}
	}
	clientset, err := s.resolveClientset(ctx, clusterID, dataScope)
	if err != nil {
		return nil, err
	}

	secrets, err := clientset.CoreV1().Secrets(trimmedNS).List(ctx, metav1.ListOptions{
		LabelSelector: "owner=helm",
	})
	if err != nil {
		return nil, classifyHelmK8sError(err, "k8s.helm.sync_failed")
	}

	latestByKey := collectLatestHelmSecretReleases(secrets.Items)
	items := make([]HelmRelease, 0, len(latestByKey))
	for _, rel := range latestByKey {
		rec, err := s.upsertReleaseRecord(HelmRelease{
			TenantID:      tenant.OwnerTenantID(s.tenantCtx),
			Name:          rel.Name,
			ClusterID:     clusterID,
			Namespace:     rel.Namespace,
			Chart:         rel.Chart.Metadata.Name,
			Version:       rel.Chart.Metadata.Version,
			AppVersion:    rel.Chart.Metadata.AppVersion,
			Revision:      rel.Version,
			ExecutionMode: execModeClusterSync,
			Manifest:      rel.Manifest,
			Notes:         rel.Info.Description,
			Status:        rel.Info.Status,
		})
		if err != nil {
			return nil, err
		}
		items = append(items, *rec)
	}
	sortHelmReleasesByNamespaceName(items)
	return &SyncHelmReleasesResponse{Synced: len(items), Items: items}, nil
}

// History returns all Helm revisions decoded from sh.helm.release.v1 Secrets for a release.
func (s *HelmService) History(id uint64, dataScope *common.DataScopeReq) ([]HelmReleaseRevision, error) {
	record, err := s.findScopedRelease(id, dataScope)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()
	if err := s.requireNamespaceRead(ctx, record.ClusterID, record.Namespace, dataScope); err != nil {
		return nil, err
	}
	clientset, err := s.resolveClientset(ctx, record.ClusterID, dataScope)
	if err != nil {
		return nil, err
	}
	revs, err := listReleaseSecrets(ctx, clientset, record.Namespace, record.Name)
	if err != nil {
		return nil, err
	}
	out := make([]HelmReleaseRevision, 0, len(revs))
	for _, r := range revs {
		out = append(out, HelmReleaseRevision{
			Revision:    r.Version,
			Status:      r.Info.Status,
			Chart:       r.Chart.Metadata.Name,
			Version:     r.Chart.Metadata.Version,
			AppVersion:  r.Chart.Metadata.AppVersion,
			Description: r.Info.Description,
			UpdatedAt:   r.Info.LastDeployed,
		})
	}
	return out, nil
}

func (s *HelmService) findScopedRelease(id uint64, dataScope *common.DataScopeReq) (*HelmRelease, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	clusterIDs, err := s.scopedClusterIDs(dataScope)
	if err != nil {
		return nil, err
	}
	db := s.tenantScoped(s.db)
	if clusterIDs != nil {
		if len(clusterIDs) == 0 {
			return nil, common.NewNotFound(msgHelmNotFound)
		}
		db = db.Where("cluster_id IN ?", clusterIDs)
	}
	var record HelmRelease
	if err := db.First(&record, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, common.NewNotFound(msgHelmNotFound)
		}
		return nil, err
	}
	return &record, nil
}

func (s *HelmService) upsertReleaseRecord(row HelmRelease) (*HelmRelease, error) {
	var existing HelmRelease
	err := s.tenantScoped(s.db).
		Where("cluster_id = ? AND namespace = ? AND name = ?", row.ClusterID, row.Namespace, row.Name).
		First(&existing).Error
	if err == nil {
		existing.Chart = row.Chart
		existing.Version = row.Version
		existing.AppVersion = row.AppVersion
		existing.Revision = row.Revision
		existing.ExecutionMode = row.ExecutionMode
		if row.ValuesYAML != "" {
			existing.ValuesYAML = row.ValuesYAML
		}
		existing.Manifest = row.Manifest
		existing.Notes = row.Notes
		existing.Status = row.Status
		if saveErr := s.tenantScoped(s.db).Save(&existing).Error; saveErr != nil {
			return nil, saveErr
		}
		projectReleaseStatus(&existing)
		return &existing, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}
	if createErr := s.db.Create(&row).Error; createErr != nil {
		return nil, createErr
	}
	projectReleaseStatus(&row)
	return &row, nil
}

func releaseSecretName(name string, revision int) string {
	return fmt.Sprintf("sh.helm.release.v1.%s.v%d", name, revision)
}

func encodeReleasePayload(rel helmSecretRelease) ([]byte, error) {
	rawJSON, err := json.Marshal(rel)
	if err != nil {
		return nil, err
	}
	var gzBuf bytes.Buffer
	gz := gzip.NewWriter(&gzBuf)
	if _, err := gz.Write(rawJSON); err != nil {
		return nil, err
	}
	if err := gz.Close(); err != nil {
		return nil, err
	}
	encoded := base64.StdEncoding.EncodeToString(gzBuf.Bytes())
	return []byte(encoded), nil
}

func decodeReleaseSecret(sec *corev1.Secret) (*helmSecretRelease, error) {
	if sec == nil {
		return nil, errors.New("nil secret")
	}
	raw, ok := sec.Data["release"]
	if !ok || len(raw) == 0 {
		return nil, errors.New("missing release data")
	}
	// Helm v3 stores base64(gzip(json)) inside Secret.Data["release"].
	gzData, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(raw)))
	if err != nil {
		// Fall back if raw bytes are already gzipped.
		gzData = raw
	}
	gzReader, err := gzip.NewReader(bytes.NewReader(gzData))
	if err != nil {
		// Support plain JSON fallback for lightweight test fixtures.
		var rel helmSecretRelease
		if jsonErr := json.Unmarshal(gzData, &rel); jsonErr == nil && rel.Name != "" {
			return &rel, nil
		}
		return nil, err
	}
	defer func() { _ = gzReader.Close() }()
	plain, err := io.ReadAll(io.LimitReader(gzReader, 8<<20))
	if err != nil {
		return nil, err
	}
	var rel helmSecretRelease
	if err := json.Unmarshal(plain, &rel); err != nil {
		return nil, err
	}
	if rel.Namespace == "" {
		rel.Namespace = sec.Namespace
	}
	return &rel, nil
}

func writeReleaseSecret(ctx context.Context, clientset kubernetes.Interface, rel helmSecretRelease) error {
	payload, err := encodeReleasePayload(rel)
	if err != nil {
		return err
	}
	sec := &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{
			Name:      releaseSecretName(rel.Name, rel.Version),
			Namespace: rel.Namespace,
			Labels: map[string]string{
				"owner":   "helm",
				"name":    rel.Name,
				"status":  rel.Info.Status,
				"version": strconv.Itoa(rel.Version),
			},
		},
		Type: helmSecretType,
		Data: map[string][]byte{"release": payload},
	}
	if _, err := clientset.CoreV1().Secrets(rel.Namespace).Create(ctx, sec, metav1.CreateOptions{}); err != nil {
		if apierrors.IsAlreadyExists(err) {
			_, err = clientset.CoreV1().Secrets(rel.Namespace).Update(ctx, sec, metav1.UpdateOptions{})
		}
		if err != nil {
			return classifyHelmK8sError(err, "k8s.helm.secret_write_failed")
		}
	}
	return nil
}

func listReleaseSecrets(ctx context.Context, clientset kubernetes.Interface, ns, name string) ([]helmSecretRelease, error) {
	list, err := clientset.CoreV1().Secrets(ns).List(ctx, metav1.ListOptions{
		LabelSelector: fmt.Sprintf("owner=helm,name=%s", name),
	})
	if err != nil {
		return nil, classifyHelmK8sError(err, "k8s.helm.list_failed")
	}
	revs := make([]helmSecretRelease, 0, len(list.Items))
	for i := range list.Items {
		rel, decErr := decodeReleaseSecret(&list.Items[i])
		if decErr != nil {
			continue
		}
		revs = append(revs, *rel)
	}
	sort.Slice(revs, func(i, j int) bool {
		return revs[i].Version < revs[j].Version
	})
	return revs, nil
}

func markPreviousRevisionsSuperseded(ctx context.Context, clientset kubernetes.Interface, ns, name string, currentRev int) {
	list, err := clientset.CoreV1().Secrets(ns).List(ctx, metav1.ListOptions{
		LabelSelector: fmt.Sprintf("owner=helm,name=%s", name),
	})
	if err != nil {
		return
	}
	for i := range list.Items {
		sec := list.Items[i].DeepCopy()
		if sec.Name == releaseSecretName(name, currentRev) {
			continue
		}
		if sec.Labels["status"] != helmStatusDeployed {
			continue
		}
		sec.Labels["status"] = helmStatusSuperseded
		if rel, decErr := decodeReleaseSecret(sec); decErr == nil {
			rel.Info.Status = helmStatusSuperseded
			if payload, encErr := encodeReleasePayload(*rel); encErr == nil {
				sec.Data["release"] = payload
			}
		}
		_, _ = clientset.CoreV1().Secrets(ns).Update(ctx, sec, metav1.UpdateOptions{})
	}
}

func defaultReleaseManifest(name, ns, chart, version, valuesYAML string) string {
	cm := map[string]any{
		"apiVersion": "v1",
		"kind":       kindConfigMap,
		"metadata": map[string]any{
			"name":      name + "-helm-release",
			"namespace": ns,
			"labels": map[string]string{
				"app.kubernetes.io/managed-by": "Helm",
				"app.kubernetes.io/instance":   name,
			},
		},
		"data": map[string]string{
			"chart":   chart,
			"version": version,
			"values":  valuesYAML,
		},
	}
	out, _ := yaml.Marshal(cm)
	return string(out)
}

func splitYAMLDocuments(manifest string) ([]map[string]any, error) {
	dec := yaml.NewDecoder(strings.NewReader(manifest))
	var docs []map[string]any
	for {
		var doc map[string]any
		err := dec.Decode(&doc)
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, err
		}
		if len(doc) == 0 {
			continue
		}
		docs = append(docs, doc)
	}
	return docs, nil
}

func parseRenderedResources(manifest, defaultNS string) ([]RenderedResource, error) {
	docs, err := splitYAMLDocuments(manifest)
	if err != nil {
		return nil, err
	}
	resources := make([]RenderedResource, 0, len(docs))
	for _, doc := range docs {
		apiVersion, _ := doc["apiVersion"].(string)
		kind, _ := doc["kind"].(string)
		meta, _ := doc["metadata"].(map[string]any)
		objName, _ := meta["name"].(string)
		objNS, _ := meta["namespace"].(string)
		if objNS == "" {
			objNS = defaultNS
		}
		if kind == "" || objName == "" {
			return nil, errors.New("manifest missing kind or metadata.name")
		}
		resources = append(resources, RenderedResource{
			APIVersion: apiVersion,
			Kind:       kind,
			Namespace:  objNS,
			Name:       objName,
		})
	}
	return resources, nil
}

func applyManifests(ctx context.Context, clientset kubernetes.Interface, defaultNS, manifest string) error {
	docs, err := splitYAMLDocuments(manifest)
	if err != nil {
		return err
	}
	for _, doc := range docs {
		if err := applyOneDocument(ctx, clientset, defaultNS, doc); err != nil {
			return err
		}
	}
	return nil
}

func applyOneDocument(ctx context.Context, clientset kubernetes.Interface, defaultNS string, doc map[string]any) error {
	rawJSON, err := json.Marshal(doc)
	if err != nil {
		return err
	}
	kind, _ := doc["kind"].(string)
	switch kind {
	case kindConfigMap:
		return applyHelmConfigMapDoc(ctx, clientset, defaultNS, rawJSON)
	case "Secret":
		return applyHelmSecretDoc(ctx, clientset, defaultNS, rawJSON)
	case "Service":
		return applyHelmServiceDoc(ctx, clientset, defaultNS, rawJSON)
	case "Deployment":
		return applyHelmDeploymentDoc(ctx, clientset, defaultNS, rawJSON)
	case "StatefulSet":
		return applyHelmStatefulSetDoc(ctx, clientset, defaultNS, rawJSON)
	case "DaemonSet":
		return applyHelmDaemonSetDoc(ctx, clientset, defaultNS, rawJSON)
	default:
		return nil
	}
}

func applyHelmConfigMapDoc(ctx context.Context, clientset kubernetes.Interface, defaultNS string, rawJSON []byte) error {
	var obj corev1.ConfigMap
	if err := json.Unmarshal(rawJSON, &obj); err != nil {
		return err
	}
	if obj.Namespace == "" {
		obj.Namespace = defaultNS
	}
	_, err := clientset.CoreV1().ConfigMaps(obj.Namespace).Create(ctx, &obj, metav1.CreateOptions{})
	if apierrors.IsAlreadyExists(err) {
		_, err = clientset.CoreV1().ConfigMaps(obj.Namespace).Update(ctx, &obj, metav1.UpdateOptions{})
	}
	return err
}

func applyHelmSecretDoc(ctx context.Context, clientset kubernetes.Interface, defaultNS string, rawJSON []byte) error {
	var obj corev1.Secret
	if err := json.Unmarshal(rawJSON, &obj); err != nil {
		return err
	}
	if obj.Namespace == "" {
		obj.Namespace = defaultNS
	}
	_, err := clientset.CoreV1().Secrets(obj.Namespace).Create(ctx, &obj, metav1.CreateOptions{})
	if apierrors.IsAlreadyExists(err) {
		_, err = clientset.CoreV1().Secrets(obj.Namespace).Update(ctx, &obj, metav1.UpdateOptions{})
	}
	return err
}

func applyHelmServiceDoc(ctx context.Context, clientset kubernetes.Interface, defaultNS string, rawJSON []byte) error {
	var obj corev1.Service
	if err := json.Unmarshal(rawJSON, &obj); err != nil {
		return err
	}
	if obj.Namespace == "" {
		obj.Namespace = defaultNS
	}
	_, err := clientset.CoreV1().Services(obj.Namespace).Create(ctx, &obj, metav1.CreateOptions{})
	if apierrors.IsAlreadyExists(err) {
		existing, getErr := clientset.CoreV1().Services(obj.Namespace).Get(ctx, obj.Name, metav1.GetOptions{})
		if getErr != nil {
			return getErr
		}
		obj.ResourceVersion = existing.ResourceVersion
		obj.Spec.ClusterIP = existing.Spec.ClusterIP
		_, err = clientset.CoreV1().Services(obj.Namespace).Update(ctx, &obj, metav1.UpdateOptions{})
	}
	return err
}

func applyHelmDeploymentDoc(ctx context.Context, clientset kubernetes.Interface, defaultNS string, rawJSON []byte) error {
	var obj appsv1.Deployment
	if err := json.Unmarshal(rawJSON, &obj); err != nil {
		return err
	}
	if obj.Namespace == "" {
		obj.Namespace = defaultNS
	}
	_, err := clientset.AppsV1().Deployments(obj.Namespace).Create(ctx, &obj, metav1.CreateOptions{})
	if apierrors.IsAlreadyExists(err) {
		_, err = clientset.AppsV1().Deployments(obj.Namespace).Update(ctx, &obj, metav1.UpdateOptions{})
	}
	return err
}

func applyHelmStatefulSetDoc(ctx context.Context, clientset kubernetes.Interface, defaultNS string, rawJSON []byte) error {
	var obj appsv1.StatefulSet
	if err := json.Unmarshal(rawJSON, &obj); err != nil {
		return err
	}
	if obj.Namespace == "" {
		obj.Namespace = defaultNS
	}
	_, err := clientset.AppsV1().StatefulSets(obj.Namespace).Create(ctx, &obj, metav1.CreateOptions{})
	if apierrors.IsAlreadyExists(err) {
		_, err = clientset.AppsV1().StatefulSets(obj.Namespace).Update(ctx, &obj, metav1.UpdateOptions{})
	}
	return err
}

func applyHelmDaemonSetDoc(ctx context.Context, clientset kubernetes.Interface, defaultNS string, rawJSON []byte) error {
	var obj appsv1.DaemonSet
	if err := json.Unmarshal(rawJSON, &obj); err != nil {
		return err
	}
	if obj.Namespace == "" {
		obj.Namespace = defaultNS
	}
	_, err := clientset.AppsV1().DaemonSets(obj.Namespace).Create(ctx, &obj, metav1.CreateOptions{})
	if apierrors.IsAlreadyExists(err) {
		_, err = clientset.AppsV1().DaemonSets(obj.Namespace).Update(ctx, &obj, metav1.UpdateOptions{})
	}
	return err
}

func deleteManifests(ctx context.Context, clientset kubernetes.Interface, defaultNS, manifest string) {
	resources, err := parseRenderedResources(manifest, defaultNS)
	if err != nil {
		return
	}
	for _, res := range resources {
		switch res.Kind {
		case kindConfigMap:
			_ = clientset.CoreV1().ConfigMaps(res.Namespace).Delete(ctx, res.Name, metav1.DeleteOptions{})
		case "Secret":
			_ = clientset.CoreV1().Secrets(res.Namespace).Delete(ctx, res.Name, metav1.DeleteOptions{})
		case "Service":
			_ = clientset.CoreV1().Services(res.Namespace).Delete(ctx, res.Name, metav1.DeleteOptions{})
		case "Deployment":
			_ = clientset.AppsV1().Deployments(res.Namespace).Delete(ctx, res.Name, metav1.DeleteOptions{})
		case "StatefulSet":
			_ = clientset.AppsV1().StatefulSets(res.Namespace).Delete(ctx, res.Name, metav1.DeleteOptions{})
		case "DaemonSet":
			_ = clientset.AppsV1().DaemonSets(res.Namespace).Delete(ctx, res.Name, metav1.DeleteOptions{})
		}
	}
}

func classifyHelmK8sError(err error, fallbackKey string) error {
	switch {
	case apierrors.IsConflict(err) || apierrors.IsAlreadyExists(err):
		return common.NewConflict(msgHelmConflict)
	case apierrors.IsNotFound(err):
		return common.NewNotFound(msgHelmNotFound)
	case apierrors.IsForbidden(err):
		return common.NewForbidden("k8s.rbac.permission_denied")
	case apierrors.IsInvalid(err) || apierrors.IsBadRequest(err):
		return common.NewBadRequest(msgParamInvalid)
	default:
		return errors.New(fallbackKey)
	}
}

func helmErrorCode(err error) int {
	if errors.Is(err, common.ErrConflict) {
		return codeConflict
	}
	code := common.CodeForError(err)
	if code != common.CodeError || err == nil {
		return code
	}
	switch err.Error() {
	case "k8s.namespace.binding_required", "k8s.namespace.binding_invalid", "k8s.namespace.action_forbidden":
		return common.CodeForbidden
	case msgHelmNotFound:
		return common.CodeNotFound
	}
	return common.CodeError
}

// DryRun handles Helm dry-run manifest rendering.
func (h *HelmHandler) DryRun(c *gin.Context) {
	var req DryRunHelmReleaseRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.serviceFor(c).DryRun(req, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, helmErrorCode(err), err, "k8s.helm.dry_run_failed")
		return
	}
	common.Success(c, resp)
}

// Upgrade handles Helm install/upgrade execution.
func (h *HelmHandler) Upgrade(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.helm.audit.upgrade", common.BusinessUpdate)

	var req UpgradeHelmReleaseRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	rec, err := h.serviceFor(c).Upgrade(req, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, helmErrorCode(err), err, "k8s.helm.upgrade_failed")
		return
	}
	common.Success(c, rec)
}

// UpgradeByID handles Helm upgrade by existing release ID.
func (h *HelmHandler) UpgradeByID(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.helm.audit.upgrade", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	svc := h.serviceFor(c)
	existing, err := svc.findScopedRelease(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, helmErrorCode(err), err, msgHelmNotFound)
		return
	}
	var body struct {
		Chart         string `json:"chart"`
		Version       string `json:"version"`
		AppVersion    string `json:"appVersion"`
		ValuesYAML    string `json:"valuesYaml"`
		ManifestsYAML string `json:"manifestsYaml"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	chart := body.Chart
	if chart == "" {
		chart = existing.Chart
	}
	version := body.Version
	if version == "" {
		version = existing.Version
	}
	rec, err := svc.Upgrade(UpgradeHelmReleaseRequest{
		ClusterID:     existing.ClusterID,
		Namespace:     existing.Namespace,
		Name:          existing.Name,
		Chart:         chart,
		Version:       version,
		AppVersion:    body.AppVersion,
		ValuesYAML:    body.ValuesYAML,
		ManifestsYAML: body.ManifestsYAML,
	}, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, helmErrorCode(err), err, "k8s.helm.upgrade_failed")
		return
	}
	common.Success(c, rec)
}

// Rollback handles Helm release rollback to an earlier revision.
func (h *HelmHandler) Rollback(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.helm.audit.rollback", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req RollbackHelmReleaseRequest
	_ = c.ShouldBindJSON(&req)
	rec, err := h.serviceFor(c).Rollback(id, req.TargetRevision, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, helmErrorCode(err), err, "k8s.helm.rollback_failed")
		return
	}
	common.Success(c, rec)
}

// Uninstall handles real Helm release uninstallation from the cluster.
func (h *HelmHandler) Uninstall(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.helm.audit.uninstall", common.BusinessDelete)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	rec, err := h.serviceFor(c).Uninstall(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, helmErrorCode(err), err, "k8s.helm.uninstall_failed")
		return
	}
	common.Success(c, rec)
}

// SyncFromCluster handles discovering Helm releases from a Kubernetes cluster.
func (h *HelmHandler) SyncFromCluster(c *gin.Context) {
	common.SetAuditMetadata(c, "k8s.helm.audit.sync", common.BusinessUpdate)

	var req SyncHelmReleasesRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.serviceFor(c).SyncFromCluster(req.ClusterID, req.Namespace, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, helmErrorCode(err), err, "k8s.helm.sync_failed")
		return
	}
	common.Success(c, resp)
}

// History handles listing Helm release revision history from cluster Secrets.
func (h *HelmHandler) History(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	revs, err := h.serviceFor(c).History(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, helmErrorCode(err), err, "k8s.helm.history_failed")
		return
	}
	common.Success(c, gin.H{"items": revs, "total": len(revs)})
}
