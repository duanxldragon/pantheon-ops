package argocd

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/logging"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"go.uber.org/zap"

	"gorm.io/gorm"
)

// Webhook sources stored in biz_cicd_webhook_event.source and matched by
// parseGitEvent, so the value is part of the persisted data contract.
const (
	sourceGitHub = "github"
	sourceGitLab = "gitlab"
	sourceGitea  = "gitea"
	sourceArgoCD = "argocd"
)

// Signature verification material is read from the environment. The names are
// environment variables, not credentials.
const (
	githubSignEnv       = "PANTHEON_CICD_WEBHOOK_SIGN_GITHUB"
	gitlabSignEnv       = "PANTHEON_CICD_WEBHOOK_SIGN_GITLAB"
	giteaSignEnv        = "PANTHEON_CICD_WEBHOOK_SIGN_GITEA"
	argocdSignEnv       = "PANTHEON_CICD_WEBHOOK_SIGN_ARGOCD"
	maxWebhookBodyBytes = 1 << 20
)

// WebhookEvent represents a webhook event
type WebhookEvent struct {
	ID          uint64     `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID    uint64     `gorm:"column:tenant_id;not null;default:0" json:"-"`
	Source      string     `gorm:"size:32;not null" json:"source"` // github, gitlab, argocd
	EventType   string     `gorm:"size:64;not null" json:"eventType"`
	Repository  string     `gorm:"size:255" json:"repository"`
	Ref         string     `gorm:"size:255" json:"ref"`
	CommitSHA   string     `gorm:"size:128" json:"commitSha"`
	CommitMsg   string     `gorm:"type:text" json:"commitMessage"`
	Author      string     `gorm:"size:128" json:"author"`
	Payload     string     `gorm:"type:longtext" json:"payload"`
	Processed   bool       `gorm:"default:false" json:"processed"`
	ProcessedAt *time.Time `json:"processedAt,omitempty"`
	CreatedAt   time.Time  `json:"createdAt"`
}

// TableName returns the biz_cicd_webhook_event table name.
func (WebhookEvent) TableName() string {
	return "biz_cicd_webhook_event"
}

// WebhookHandler handles webhook events
type WebhookHandler struct {
	db         *gorm.DB
	sync       func(ownerID, appID uint64, revision string) (*SyncHistoryResponse, error)
	modeReader tenant.ModeReader
}

// NewWebhookHandler creates a webhook handler
func NewWebhookHandler(db *gorm.DB) *WebhookHandler {
	return &WebhookHandler{db: db, sync: NewArgoCDService(db).syncApplicationForOwner, modeReader: contracts.RegisteredBusinessTenantModeReader()}
}

// Legacy webhook receipts have no authenticated tenant provenance. These
// handlers remain unmounted and only admit compat events if explicitly used.
func (h *WebhookHandler) allowLegacyReceipt(ctx context.Context) bool {
	if h.modeReader == nil {
		return false
	}
	mode, err := h.modeReader.ReadMode(ctx)
	return err == nil && mode == tenant.ModeCompat
}

// HandleGitWebhook handles Git webhook events (GitHub/GitLab/Gitea)
func (h *WebhookHandler) HandleGitWebhook(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !h.allowLegacyReceipt(r.Context()) {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}

	// Read body
	body, ok := readWebhookBody(w, r)
	if !ok {
		return
	}

	// Determine source
	source := sourceGitHub
	if r.Header.Get("X-Gitlab-Event") != "" {
		source = sourceGitLab
	} else if r.Header.Get("X-Gitea-Event") != "" {
		source = sourceGitea
	}

	// Verify signature. An unverified delivery is refused: it would otherwise
	// let any caller that knows the endpoint write webhook rows and trigger
	// syncs for the applications named in them.
	if err := h.verifySignature(r, body, source); err != nil {
		logging.Warn("webhook signature verification failed", zap.Error(err))
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// Parse event
	event := h.parseGitEvent(r, body, source)
	if event == nil {
		http.Error(w, "Failed to parse event", http.StatusBadRequest)
		return
	}

	// Refuse a delivery this receiver already accepted: a retry or a replay must
	// not write a second event row or trigger a second sync.
	if err := h.claimDelivery(source, r, body); err != nil {
		if errors.Is(err, errDuplicateDelivery) {
			logging.Info("duplicate git webhook delivery ignored",
				zap.String("source", source), zap.String("repo", event.Repository))
		} else {
			logging.Error("failed to record webhook delivery", zap.Error(err))
		}
		writeDeliveryRejection(w, err)
		return
	}

	// Save event
	if err := h.db.Create(event).Error; err != nil {
		logging.Error("failed to save webhook event", zap.Error(err))
		http.Error(w, "Internal server error", http.StatusInternalServerError)
		return
	}

	// Process event asynchronously
	go h.processGitEvent(event)

	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
}

// HandleArgoCDWebhook handles ArgoCD webhook events
func (h *WebhookHandler) HandleArgoCDWebhook(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !h.allowLegacyReceipt(r.Context()) {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}

	// Read body
	body, ok := readWebhookBody(w, r)
	if !ok {
		return
	}

	// Verify the delivery before the payload is trusted: an unauthenticated
	// notification would otherwise let any caller rewrite the sync and health
	// status of the application it names.
	if err := h.verifySignature(r, body, sourceArgoCD); err != nil {
		logging.Warn("ArgoCD webhook authentication failed", zap.Error(err))
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// Parse event
	var payload map[string]interface{}
	if err := json.Unmarshal(body, &payload); err != nil {
		http.Error(w, "Invalid JSON", http.StatusBadRequest)
		return
	}

	// Create event record
	event := &WebhookEvent{
		Source:    sourceArgoCD,
		EventType: "app-sync",
		Payload:   string(body),
		Processed: false,
		CreatedAt: time.Now(),
	}

	// Extract info from payload
	if app, ok := payload["application"].(map[string]interface{}); ok {
		if metadata, ok := app["metadata"].(map[string]interface{}); ok {
			if name, ok := metadata["name"].(string); ok {
				event.Repository = name
			}
		}
	}

	// Refuse a delivery this receiver already accepted before it writes the
	// event row and hands it to the background processor.
	if err := h.claimDelivery(sourceArgoCD, r, body); err != nil {
		if errors.Is(err, errDuplicateDelivery) {
			logging.Info("duplicate argocd webhook delivery ignored",
				zap.String("repo", event.Repository))
		} else {
			logging.Error("failed to record ArgoCD webhook delivery", zap.Error(err))
		}
		writeDeliveryRejection(w, err)
		return
	}

	// Save event
	if err := h.db.Create(event).Error; err != nil {
		logging.Error("failed to save ArgoCD webhook event", zap.Error(err))
		http.Error(w, "Internal server error", http.StatusInternalServerError)
		return
	}

	// Process event asynchronously
	go h.processArgoCDEvent(event)

	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
}

// readWebhookBody reads a delivery body under a hard size cap. An oversized or
// unreadable delivery is answered here and reported as ok=false, so callers
// never verify or persist a truncated payload.
func readWebhookBody(w http.ResponseWriter, r *http.Request) ([]byte, bool) {
	defer func() { _ = r.Body.Close() }()
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxWebhookBodyBytes))
	if err == nil {
		return body, true
	}
	var limitErr *http.MaxBytesError
	if errors.As(err, &limitErr) {
		http.Error(w, "Payload too large", http.StatusRequestEntityTooLarge)
	} else {
		http.Error(w, "Failed to read body", http.StatusBadRequest)
	}
	return nil, false
}

// verifySignature checks the source-specific signature of a webhook delivery.
// A source whose verification material is not configured is rejected instead
// of falling back to a placeholder, so an unconfigured deployment fails closed.
func (h *WebhookHandler) verifySignature(r *http.Request, body []byte, source string) error {
	var envName, supplied, prefix string
	switch source {
	case sourceGitHub:
		envName, supplied, prefix = githubSignEnv, r.Header.Get("X-Hub-Signature-256"), "sha256="
	case sourceGitea:
		envName, supplied = giteaSignEnv, r.Header.Get("X-Gitea-Signature")
	case sourceGitLab:
		envName, supplied = gitlabSignEnv, r.Header.Get("X-Gitlab-Token")
	case sourceArgoCD:
		envName, supplied, prefix = argocdSignEnv, r.Header.Get("Authorization"), "Bearer "
	default:
		return errors.New("unsupported webhook source")
	}
	if supplied == "" {
		return errors.New("missing webhook authentication")
	}
	secret := strings.TrimSpace(os.Getenv(envName))
	if secret == "" {
		return fmt.Errorf("webhook authentication unavailable: %s is unset", envName)
	}
	expected := prefix + secret
	if source == sourceGitHub || source == sourceGitea {
		mac := hmac.New(sha256.New, []byte(secret))
		_, _ = mac.Write(body)
		expected = prefix + hex.EncodeToString(mac.Sum(nil))
	}
	if !hmac.Equal([]byte(supplied), []byte(expected)) {
		return errors.New("invalid webhook authentication")
	}
	return nil
}

// parseGitEvent parses Git webhook event
func (h *WebhookHandler) parseGitEvent(r *http.Request, body []byte, source string) *WebhookEvent {
	var payload map[string]interface{}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil
	}

	event := &WebhookEvent{
		Source:    source,
		Processed: false,
		CreatedAt: time.Now(),
	}

	switch source {
	case sourceGitHub:
		parseGitHubEventFields(event, payload, r.Header)
	case sourceGitLab:
		parseGitLabEventFields(event, payload, r.Header)
	case sourceGitea:
		parseGiteaEventFields(event, payload, r.Header)
	}

	return event
}

// parseGitHubEventFields copies the repository, ref, commit and sender of a GitHub delivery
// onto the event row.
func parseGitHubEventFields(event *WebhookEvent, payload map[string]interface{}, header http.Header) {
	event.EventType = header.Get("X-GitHub-Event")
	if url, ok := webhookString(payload, "repository", "clone_url"); ok {
		event.Repository = url
	}
	if ref, ok := webhookString(payload, "ref"); ok {
		event.Ref = ref
	}
	if after, ok := webhookString(payload, "after"); ok {
		event.CommitSHA = after
	}
	if login, ok := webhookString(payload, "sender", "login"); ok {
		event.Author = login
	}
}

// parseGitLabEventFields copies the project, ref and head commit of a GitLab delivery onto
// the event row.
func parseGitLabEventFields(event *WebhookEvent, payload map[string]interface{}, header http.Header) {
	event.EventType = header.Get("X-Gitlab-Event")
	if url, ok := webhookString(payload, "project", "git_http_url"); ok {
		event.Repository = url
	}
	if ref, ok := webhookString(payload, "ref"); ok {
		event.Ref = ref
	}
	commits, ok := payload["commits"].([]interface{})
	if !ok || len(commits) == 0 {
		return
	}
	applyGitLabHeadCommit(event, commits[0])
}

// applyGitLabHeadCommit reads the first commit of a GitLab push payload.
func applyGitLabHeadCommit(event *WebhookEvent, item interface{}) {
	commit, ok := item.(map[string]interface{})
	if !ok {
		return
	}
	if id, ok := webhookString(commit, "id"); ok {
		event.CommitSHA = id
	}
	if msg, ok := webhookString(commit, "message"); ok {
		event.CommitMsg = msg
	}
	if name, ok := webhookString(commit, "author", "name"); ok {
		event.Author = name
	}
}

// parseGiteaEventFields copies the repository and ref of a Gitea delivery onto the event row.
func parseGiteaEventFields(event *WebhookEvent, payload map[string]interface{}, header http.Header) {
	event.EventType = header.Get("X-Gitea-Event")
	if url, ok := webhookString(payload, "repository", "clone_url"); ok {
		event.Repository = url
	}
	if ref, ok := webhookString(payload, "ref"); ok {
		event.Ref = ref
	}
}

// webhookString walks an object path inside a decoded webhook payload and returns the string
// stored at the last key. A missing step, or a step that is not a JSON object, reports ok=false
// so callers keep the field untouched, exactly as the per-key type assertions they replace did.
func webhookString(payload map[string]interface{}, path ...string) (string, bool) {
	if len(path) == 0 {
		return "", false
	}
	current := payload
	for _, key := range path[:len(path)-1] {
		next, ok := current[key].(map[string]interface{})
		if !ok {
			return "", false
		}
		current = next
	}
	value, ok := current[path[len(path)-1]].(string)
	return value, ok
}

// gitSyncAutomated is Argo CD's automation marker object: its presence in the policy, not its
// fields, is what makes Argo CD reconcile on its own.
type gitSyncAutomated struct{}

// gitSyncPolicy is the subset of Argo CD's spec.syncPolicy that decides whether a Git push may
// trigger a sync.
type gitSyncPolicy struct {
	Automated *gitSyncAutomated `json:"automated"`
}

// hasAutomatedSyncPolicy reports whether a stored Argo CD syncPolicy object declares automated
// sync. An absent, null, unparseable or automated-less policy all mean "a push must not
// trigger a sync", so a malformed column fails closed instead of touching the deployment.
func hasAutomatedSyncPolicy(policy []byte) bool {
	trimmed := strings.TrimSpace(string(policy))
	if trimmed == "" || trimmed == "null" {
		return false
	}
	var parsed gitSyncPolicy
	if err := json.Unmarshal([]byte(trimmed), &parsed); err != nil {
		return false
	}
	return parsed.Automated != nil
}

// processGitEvent processes a Git webhook event
func (h *WebhookHandler) processGitEvent(event *WebhookEvent) {
	owner := argoCDOwnerScope(event.TenantID)
	logging.Info("processing git webhook event",
		zap.String("source", event.Source),
		zap.String("type", event.EventType),
		zap.String("repo", event.Repository))

	// Find applications that should be synced
	var apps []ArgoCDApplication
	if err := owner.Scoped(h.db).Where("source_repo_url = ? AND status != ?",
		event.Repository, "Error").Find(&apps).Error; err != nil {
		logging.Error("failed to find applications for webhook", zap.Error(err))
		return
	}

	for _, app := range apps {
		if !hasAutomatedSyncPolicy(app.SyncPolicy) {
			continue
		}
		logging.Info("triggering auto-sync for application", zap.String("app", app.Name))
		if _, err := h.sync(event.TenantID, app.ID, app.SourceTargetRev); err != nil {
			logging.Error("auto-sync trigger failed",
				zap.String("app", app.Name), zap.Error(err))
		}
	}

	// Mark as processed
	now := time.Now()
	owner.Scoped(h.db).Model(event).Updates(map[string]interface{}{
		"processed":    true,
		"processed_at": now,
	})
}

// processArgoCDEvent processes an ArgoCD webhook event
func (h *WebhookHandler) processArgoCDEvent(event *WebhookEvent) {
	owner := argoCDOwnerScope(event.TenantID)
	logging.Info("processing argocd webhook event",
		zap.String("type", event.EventType),
		zap.String("repo", event.Repository))

	// Parse payload
	var payload map[string]interface{}
	if err := json.Unmarshal([]byte(event.Payload), &payload); err != nil {
		logging.Warn("unparseable argocd webhook payload", zap.Error(err))
		return
	}

	// Extract application name
	appName := event.Repository
	if appName == "" {
		if name, ok := webhookString(payload, "application", "metadata", "name"); ok {
			appName = name
		}
	}

	// Find and update application
	var app ArgoCDApplication
	if err := owner.Scoped(h.db).Where("name = ?", appName).First(&app).Error; err != nil {
		logging.Warn("application not found for webhook", zap.String("app", appName))
		return
	}

	// Update application status from payload, sync status first and health status
	// second, exactly as the previous inline extraction did. The write carries the
	// upstream identity so a delayed event cannot roll a newer observation back.
	syncStatus, healthStatus := argoCDStatusFields(payload)
	updates := map[string]interface{}{}
	if syncStatus != nil {
		updates["sync_status"] = *syncStatus
	}
	if healthStatus != nil {
		updates["health_status"] = *healthStatus
	}
	if len(updates) > 0 {
		remoteUID, remoteGeneration := argoCDRemoteIdentity(payload)
		applyArgoCDStatusUpdate(owner.Scoped(h.db), app, updates, remoteUID, remoteGeneration)
	}

	// Mark as processed
	now := time.Now()
	owner.Scoped(h.db).Model(event).Updates(map[string]interface{}{
		"processed":    true,
		"processed_at": now,
	})
}

// argoCDRemoteIdentity reads the identity and generation of the upstream object
// a notification describes. Zero values mean the payload carried neither, in
// which case the caller keeps the historical unguarded write.
func argoCDRemoteIdentity(payload map[string]interface{}) (uid string, generation int64) {
	application, ok := payload["application"].(map[string]interface{})
	if !ok {
		return "", 0
	}
	metadata, ok := application["metadata"].(map[string]interface{})
	if !ok {
		return "", 0
	}
	if value, ok := metadata["uid"].(string); ok {
		uid = strings.TrimSpace(value)
	}
	if value, ok := metadata["generation"].(float64); ok && value > 0 {
		generation = int64(value)
	}
	return uid, generation
}

// applyArgoCDStatusUpdate writes the status a notification reports.
//
// With a generation in the payload the write only lands while the stored row is
// not already newer, so a delayed or replayed event cannot roll a newer
// observation back. A different upstream identity is refused rather than
// applied: this row describes another object, and the reconciler owns the
// identity repair. A payload without a generation keeps the historical
// unguarded write, because nothing in it can be compared.
func applyArgoCDStatusUpdate(scoped *gorm.DB, app ArgoCDApplication, updates map[string]interface{}, uid string, generation int64) {
	if generation <= 0 {
		_ = scoped.Model(&ArgoCDApplication{}).Where(idWhereClause, app.ID).Updates(updates).Error
		return
	}
	updates["remote_generation"] = generation
	query := scoped.Model(&ArgoCDApplication{}).
		Where("id = ? AND (remote_generation = 0 OR remote_generation <= ?)", app.ID, generation)
	if uid != "" {
		updates["remote_uid"] = uid
		// A row that never recorded an identity, or recorded this one, is the
		// same object. NULL is tolerated because the column is nullable on rows
		// created before the identity was tracked.
		query = query.Where("(remote_uid IS NULL OR remote_uid = '' OR remote_uid = ?)", uid)
	}
	result := query.Updates(updates)
	if result.Error != nil {
		logging.Warn("failed to apply webhook status update", zap.Error(result.Error))
		return
	}
	if result.RowsAffected == 0 {
		logging.Info("stale or foreign argocd webhook event ignored",
			zap.String("app", app.Name), zap.Int64("generation", generation))
	}
}

// argoCDStatusFields reads the sync and health statuses of an Argo CD notification payload.
// A nil value means the payload carried no string for that field, so the caller leaves the
// stored status untouched rather than writing an empty one.
func argoCDStatusFields(payload map[string]interface{}) (syncStatus *string, healthStatus *string) {
	status, ok := payload["status"].(map[string]interface{})
	if !ok {
		return nil, nil
	}
	if value, ok := webhookString(status, "sync", "status"); ok {
		syncStatus = &value
	}
	if value, ok := webhookString(status, "health", "status"); ok {
		healthStatus = &value
	}
	return syncStatus, healthStatus
}

// ListEvents lists webhook events
func (h *WebhookHandler) ListEvents(source string, limit int) ([]WebhookEvent, error) {
	var events []WebhookEvent
	query := argoCDOwnerScope(tenant.PlatformGlobalTenantID).Scoped(h.db).Order(orderByCreatedAtDesc)
	if source != "" {
		query = query.Where("source = ?", source)
	}
	if limit > 0 {
		query = query.Limit(limit)
	}
	if err := query.Find(&events).Error; err != nil {
		return nil, err
	}
	return events, nil
}
