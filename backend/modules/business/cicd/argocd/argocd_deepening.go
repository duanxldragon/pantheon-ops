package argocd

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"

	"github.com/gin-gonic/gin"
)

const (
	deepeningHeaderContentType = "Content-Type"
	deepeningContentTypeJSON   = "application/json"
	deepeningAppNotFoundKey    = "cicd.argocd.app_not_found"
)

// RepositoryPayload is sent to Argo CD /api/v1/repositories endpoints.
type RepositoryPayload struct {
	Repo     string `json:"repo"`
	Name     string `json:"name,omitempty"`
	Type     string `json:"type,omitempty"`
	Username string `json:"username,omitempty"`
	Password string `json:"password,omitempty"`
	SSHKey   string `json:"sshPrivateKey,omitempty"`
}

// CreateRepository registers a repository on the remote Argo CD server.
func (c *ArgoCDClient) CreateRepository(ctx context.Context, payload RepositoryPayload) error {
	jsonBody, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.endpoint+"/api/v1/repositories", bytes.NewReader(jsonBody))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", authorizationBearerPrefix+c.authToken)
	req.Header.Set(deepeningHeaderContentType, deepeningContentTypeJSON)
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("create repository failed with status %d: %s", resp.StatusCode, string(body))
	}
	return nil
}

// UpdateRepository updates an existing repository on the remote Argo CD server.
func (c *ArgoCDClient) UpdateRepository(ctx context.Context, repoURL string, payload RepositoryPayload) error {
	jsonBody, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	reqURL := fmt.Sprintf("%s/api/v1/repositories/%s", c.endpoint, url.PathEscape(repoURL))
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, reqURL, bytes.NewReader(jsonBody))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", authorizationBearerPrefix+c.authToken)
	req.Header.Set(deepeningHeaderContentType, deepeningContentTypeJSON)
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("update repository failed with status %d: %s", resp.StatusCode, string(body))
	}
	return nil
}

// DeleteRepository removes a repository from the remote Argo CD server.
func (c *ArgoCDClient) DeleteRepository(ctx context.Context, repoURL string) error {
	reqURL := fmt.Sprintf("%s/api/v1/repositories/%s", c.endpoint, url.PathEscape(repoURL))
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, reqURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", authorizationBearerPrefix+c.authToken)
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusNotFound {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("delete repository failed with status %d: %s", resp.StatusCode, string(body))
	}
	return nil
}

// UpdateApplication updates an application spec on the remote Argo CD server.
func (c *ArgoCDClient) UpdateApplication(ctx context.Context, appName string, payload *CreateApplicationPayload) error {
	jsonBody, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	reqURL := fmt.Sprintf("%s/api/v1/applications/%s", c.endpoint, url.PathEscape(appName))
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, reqURL, bytes.NewReader(jsonBody))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", authorizationBearerPrefix+c.authToken)
	req.Header.Set(deepeningHeaderContentType, deepeningContentTypeJSON)
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("update application failed with status %d: %s", resp.StatusCode, string(body))
	}
	return nil
}

// GetResourceTree fetches /api/v1/applications/{name}/resource-tree from Argo CD.
func (c *ArgoCDClient) GetResourceTree(ctx context.Context, appName string) (map[string]interface{}, error) {
	reqURL := fmt.Sprintf("%s/api/v1/applications/%s/resource-tree", c.endpoint, url.PathEscape(appName))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", authorizationBearerPrefix+c.authToken)
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusNotFound {
		return nil, ErrApplicationNotFound
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("resource-tree failed with status %d", resp.StatusCode)
	}
	var tree map[string]interface{}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 8<<20)).Decode(&tree); err != nil {
		return nil, err
	}
	return tree, nil
}

// GetManagedResources fetches /api/v1/applications/{name}/managed-resources for Live vs Desired diffing.
func (c *ArgoCDClient) GetManagedResources(ctx context.Context, appName string) ([]ManagedResourceDiff, error) {
	reqURL := fmt.Sprintf("%s/api/v1/applications/%s/managed-resources", c.endpoint, url.PathEscape(appName))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", authorizationBearerPrefix+c.authToken)
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusNotFound {
		return nil, ErrApplicationNotFound
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("managed-resources failed with status %d", resp.StatusCode)
	}
	var payload struct {
		Items []struct {
			Group               string `json:"group"`
			Version             string `json:"version"`
			Kind                string `json:"kind"`
			Namespace           string `json:"namespace"`
			Name                string `json:"name"`
			LiveState           string `json:"liveState"`
			NormalizedLiveState string `json:"normalizedLiveState"`
			TargetState         string `json:"targetState"`
			PredictedLiveState  string `json:"predictedLiveState"`
		} `json:"items"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 8<<20)).Decode(&payload); err != nil {
		return nil, err
	}
	items := make([]ManagedResourceDiff, 0, len(payload.Items))
	for _, it := range payload.Items {
		live := it.NormalizedLiveState
		if live == "" {
			live = it.LiveState
		}
		target := it.PredictedLiveState
		if target == "" {
			target = it.TargetState
		}
		livePretty := prettyJSONString(live)
		targetPretty := prettyJSONString(target)
		items = append(items, ManagedResourceDiff{
			Group:       it.Group,
			Version:     it.Version,
			Kind:        it.Kind,
			Namespace:   it.Namespace,
			Name:        it.Name,
			LiveState:   livePretty,
			TargetState: targetPretty,
			Diffed:      livePretty != targetPretty,
		})
	}
	return items, nil
}

func prettyJSONString(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || trimmed == "null" {
		return ""
	}
	var buf bytes.Buffer
	if err := json.Indent(&buf, []byte(trimmed), "", "  "); err != nil {
		return trimmed
	}
	return buf.String()
}

func (s *ArgoCDService) clientForApplication(id uint64) (*ArgoCDApplication, *ArgoCDClient, error) {
	var app ArgoCDApplication
	if err := s.Scoped(s.db).First(&app, id).Error; err != nil {
		return nil, nil, err
	}
	var server ArgoCDServer
	if err := s.Scoped(s.db).First(&server, app.ServerID).Error; err != nil {
		return nil, nil, fmt.Errorf("server.not_found: %w", err)
	}
	authToken, err := DecryptSecret(server.AuthToken)
	if err != nil {
		return nil, nil, fmt.Errorf("decryption_failed: %w", err)
	}
	client, err := s.newClient(server.Endpoint, authToken, server.CACert)
	if err != nil {
		return nil, nil, err
	}
	return &app, client, nil
}

// GetResourceTree returns the live Kubernetes resource tree of an Argo CD application.
func (s *ArgoCDService) GetResourceTree(id uint64) (map[string]interface{}, error) {
	app, client, err := s.clientForApplication(id)
	if err != nil {
		return nil, err
	}
	ctx, cancel := withCustomTimeout(s.db.Statement.Context, 15*time.Second)
	defer cancel()
	tree, err := client.GetResourceTree(ctx, app.Name)
	if errors.Is(err, ErrApplicationNotFound) {
		return nil, common.NewNotFound(deepeningAppNotFoundKey)
	}
	return tree, err
}

// GetApplicationDiff returns Live vs Desired manifests for frontend CodeDiffViewer.
func (s *ArgoCDService) GetApplicationDiff(id uint64) (*ApplicationDiffResponse, error) {
	app, client, err := s.clientForApplication(id)
	if err != nil {
		return nil, err
	}
	ctx, cancel := withCustomTimeout(s.db.Statement.Context, 15*time.Second)
	defer cancel()
	items, err := client.GetManagedResources(ctx, app.Name)
	if errors.Is(err, ErrApplicationNotFound) {
		return nil, common.NewNotFound(deepeningAppNotFoundKey)
	}
	if err != nil {
		return nil, err
	}
	return &ApplicationDiffResponse{
		ApplicationName: app.Name,
		Revision:        app.SourceTargetRev,
		Items:           items,
	}, nil
}

// GetSyncStatus returns real-time sync/health/operation state from the remote Argo CD server.
func (s *ArgoCDService) GetSyncStatus(id uint64) (*ApplicationSyncStatusResponse, error) {
	app, client, err := s.clientForApplication(id)
	if err != nil {
		return nil, err
	}
	ctx, cancel := withCustomTimeout(s.db.Statement.Context, 10*time.Second)
	defer cancel()
	status, err := client.GetApplicationStatus(ctx, app.Name)
	if errors.Is(err, ErrApplicationNotFound) {
		return nil, common.NewNotFound(deepeningAppNotFoundKey)
	}
	if err != nil {
		return nil, err
	}
	resp := &ApplicationSyncStatusResponse{
		ApplicationID:   app.ID,
		ApplicationName: app.Name,
		SyncStatus:      status.Sync.Status,
		HealthStatus:    status.Health.Status,
		Revision:        status.Sync.Revision,
	}
	if status.OperationState != nil {
		resp.OperationPhase = status.OperationState.Phase
		resp.OperationMsg = status.OperationState.Message
		resp.StartedAt = status.OperationState.StartedAt
	}
	return resp, nil
}

// ProcessWebhookAndRefresh verifies an HMAC-SHA256 webhook signature, persists
// the webhook event within the caller's tenant scope, and triggers incremental
// refresh for matching applications.
func (s *ArgoCDService) ProcessWebhookAndRefresh(source string, headers http.Header, body []byte) (int, error) {
	if err := verifyWebhookHMAC(source, headers, body); err != nil {
		return 0, common.NewUnauthorized("cicd.argocd.webhook_unauthorized")
	}
	var payload map[string]interface{}
	if err := json.Unmarshal(body, &payload); err != nil {
		return 0, common.NewBadRequest(msgParamInvalid)
	}
	repoURL := extractWebhookRepoURL(payload)
	appName := extractWebhookAppName(payload)
	event := &WebhookEvent{
		TenantID:   s.TenantOwnerID(),
		Source:     source,
		EventType:  extractWebhookEventType(source, headers),
		Repository: repoURL,
		Payload:    string(body),
		Processed:  false,
		CreatedAt:  time.Now().UTC(),
	}
	if event.Repository == "" {
		event.Repository = appName
	}
	if err := s.db.Create(event).Error; err != nil {
		return 0, err
	}

	var apps []ArgoCDApplication
	q := s.Scoped(s.db)
	switch {
	case appName != "":
		q = q.Where("name = ?", appName)
	case repoURL != "":
		q = q.Where("source_repo_url = ?", repoURL)
	default:
		return 0, nil
	}
	if err := q.Find(&apps).Error; err != nil {
		return 0, err
	}
	refreshed := 0
	for _, app := range apps {
		if err := s.RefreshApplication(app.ID); err == nil {
			refreshed++
		}
	}
	now := time.Now().UTC()
	_ = s.Scoped(s.db).Model(event).Updates(map[string]interface{}{
		"processed":    true,
		"processed_at": now,
	}).Error
	return refreshed, nil
}

const sha256SignaturePrefix = "sha256="

func verifyWebhookHMAC(source string, headers http.Header, body []byte) error {
	var envName, supplied, prefix string
	switch strings.ToLower(strings.TrimSpace(source)) {
	case sourceGitHub:
		envName, supplied, prefix = githubSignEnv, headers.Get("X-Hub-Signature-256"), sha256SignaturePrefix
	case sourceGitea:
		envName, supplied = giteaSignEnv, headers.Get("X-Gitea-Signature")
	case sourceGitLab:
		envName, supplied = gitlabSignEnv, headers.Get("X-Gitlab-Token")
	default:
		envName = argocdSignEnv
		if sig := headers.Get("X-ArgoCD-Signature-256"); sig != "" {
			supplied, prefix = sig, sha256SignaturePrefix
		} else if sig := headers.Get("X-Hub-Signature-256"); sig != "" {
			supplied, prefix = sig, sha256SignaturePrefix
		} else {
			supplied, prefix = headers.Get("Authorization"), "Bearer "
		}
	}
	if supplied == "" {
		return errors.New("missing webhook signature")
	}
	secret := strings.TrimSpace(os.Getenv(envName))
	if secret == "" {
		return errors.New("webhook secret not configured")
	}
	if prefix == "sha256=" || strings.EqualFold(source, sourceGitea) {
		mac := hmac.New(sha256.New, []byte(secret))
		_, _ = mac.Write(body)
		expected := prefix + hex.EncodeToString(mac.Sum(nil))
		if !hmac.Equal([]byte(supplied), []byte(expected)) {
			return errors.New("invalid hmac signature")
		}
		return nil
	}
	expected := prefix + secret
	if !hmac.Equal([]byte(supplied), []byte(expected)) {
		return errors.New("invalid webhook token")
	}
	return nil
}

func extractWebhookRepoURL(payload map[string]interface{}) string {
	for _, path := range [][]string{
		{"repository", "clone_url"},
		{"repository", "html_url"},
		{"project", "git_http_url"},
	} {
		if val, ok := webhookString(payload, path...); ok && val != "" {
			return val
		}
	}
	return ""
}

func extractWebhookAppName(payload map[string]interface{}) string {
	if val, ok := webhookString(payload, "application", "metadata", "name"); ok && val != "" {
		return val
	}
	if val, ok := webhookString(payload, "app"); ok && val != "" {
		return val
	}
	return ""
}

func extractWebhookEventType(source string, headers http.Header) string {
	for _, h := range []string{"X-GitHub-Event", "X-Gitlab-Event", "X-Gitea-Event", "X-ArgoCD-Event"} {
		if val := headers.Get(h); val != "" {
			return val
		}
	}
	if source == "" {
		return "app-sync"
	}
	return source
}

// GetResourceTree handles GET /cicd/argocd/applications/:id/resource-tree.
func (h *ArgoCDHandler) GetResourceTree(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	tree, err := h.requestService(c).GetResourceTree(id)
	if err != nil {
		failArgoCDResourceRequest(c, err, "cicd.argocd.resource_tree_failed")
		return
	}
	common.Success(c, tree)
}

// GetApplicationDiff handles GET /cicd/argocd/applications/:id/diff.
func (h *ArgoCDHandler) GetApplicationDiff(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	diff, err := h.requestService(c).GetApplicationDiff(id)
	if err != nil {
		failArgoCDResourceRequest(c, err, "cicd.argocd.diff_failed")
		return
	}
	common.Success(c, diff)
}

// GetSyncStatus handles GET /cicd/argocd/applications/:id/sync-status.
func (h *ArgoCDHandler) GetSyncStatus(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	status, err := h.requestService(c).GetSyncStatus(id)
	if err != nil {
		failArgoCDResourceRequest(c, err, "cicd.argocd.sync_status_failed")
		return
	}
	common.Success(c, status)
}

// ReceiveWebhook handles POST /cicd/argocd/webhook and /cicd/argocd/webhooks/:source.
func (h *ArgoCDHandler) ReceiveWebhook(c *gin.Context) {
	common.SetAuditMetadata(c, "接收 ArgoCD Webhook 刷新", common.BusinessUpdate)
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxWebhookBodyBytes+1))
	if err != nil || len(body) > maxWebhookBodyBytes {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	source := strings.TrimSpace(c.Param("source"))
	if source == "" {
		source = sourceArgoCD
		if c.GetHeader("X-GitHub-Event") != "" {
			source = sourceGitHub
		} else if c.GetHeader("X-Gitlab-Event") != "" {
			source = sourceGitLab
		} else if c.GetHeader("X-Gitea-Event") != "" {
			source = sourceGitea
		}
	}
	refreshed, err := h.requestService(c).ProcessWebhookAndRefresh(source, c.Request.Header, body)
	if err != nil {
		failArgoCDResourceRequest(c, err, "cicd.argocd.webhook_failed")
		return
	}
	common.Success(c, gin.H{"accepted": true, "refreshed": refreshed})
}
