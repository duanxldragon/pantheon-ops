package argocd

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// SQL fragments shared by the Argo CD registry queries. They stay package constants so every
// GORM statement is provably literal (see scripts/check-gorm-sql-literal.mjs).
const (
	orderByCreatedAtDesc = "created_at DESC"
	idWhereClause        = "id = ?"
)

// ArgoCDService manages ArgoCD resources.
//
//nolint:revive // the exported service name keeps the Argo CD domain prefix for API clarity.
type ArgoCDService struct {
	tenant.Scoper
	db        *gorm.DB
	newClient func(string, string, string) (*ArgoCDClient, error)
}

// NewArgoCDService creates a new ArgoCDService.
func NewArgoCDService(db *gorm.DB) *ArgoCDService {
	return &ArgoCDService{Scoper: tenant.Scoper{TenantCtx: &tenant.Context{Mode: tenant.ModeCompat}}, db: db, newClient: NewArgoCDClient}
}

// WithTenantContext binds a copy to the tenant resolved by the handler.
func (s *ArgoCDService) WithTenantContext(ctx context.Context, tc *tenant.Context) *ArgoCDService {
	bound := *s
	bound.db = s.db.WithContext(ctx)
	if tc != nil {
		bound.Scoper = tenant.Scoper{TenantCtx: tc}
	}
	return &bound
}

// argoCDOwnerScope binds background work to the owner of a persisted row.
func argoCDOwnerScope(ownerID uint64) tenant.Scoper {
	return tenant.Scoper{TenantCtx: &tenant.Context{TenantID: ownerID, Mode: tenant.ModeMulti}}
}

// changedArgoCDRow makes inaccessible IDs indistinguishable from missing ones.
func changedArgoCDRow(result *gorm.DB) error {
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

func (s *ArgoCDService) updateOwned(model any, id uint64, updates map[string]interface{}) error {
	// An explicit SET clause binds values and supplies the timestamp GORM otherwise adds.
	updates["updated_at"] = s.db.NowFunc()
	result := s.Scoped(s.db).Model(model).Where(idWhereClause, id).
		Clauses(clause.Assignments(updates)).Updates(struct{}{})
	if result.Error != nil || result.RowsAffected != 0 {
		return result.Error
	}
	// MySQL can report zero changed rows for a valid idempotent update.
	return s.Scoped(s.db).Where(idWhereClause, id).Take(model).Error
}

// Migrate creates or updates database schema.
func (s *ArgoCDService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	return s.db.AutoMigrate(
		&ArgoCDServer{},
		&ArgoCDRepository{},
		&ArgoCDApplication{},
		&ArgoCDSyncHistory{},
		// The webhook receiver is not mounted, but its two tables are part of the
		// module contract: a receiver that cannot persist an event or record a
		// delivery would either lose the delivery or apply it twice.
		&WebhookEvent{},
		&WebhookReceipt{},
	)
}

// --- Server ---

// AddServer stores an Argo CD server, keeping its auth token encrypted at rest.
func (s *ArgoCDService) AddServer(req AddServerRequest, createdBy string) (*ServerResponse, error) {
	// ClusterID has no tenant-aware owner lookup in the Argo CD wiring.
	if s.TenantCtx.IsMulti() && req.ClusterID != 0 {
		return nil, common.NewBadRequest(msgParamInvalid)
	}
	// Encrypt auth token before storing
	encryptedToken, err := EncryptSecret(req.AuthToken)
	if err != nil {
		return nil, fmt.Errorf("encryption_failed: %w", err)
	}
	// Reject an unusable CA bundle at save time rather than on the first request.
	if _, err := serverTLSConfig(req.CACert); err != nil {
		return nil, err
	}

	record := &ArgoCDServer{
		TenantID:  s.TenantOwnerID(),
		Name:      req.Name,
		ClusterID: req.ClusterID,
		Endpoint:  req.Endpoint,
		AuthToken: encryptedToken,
		CACert:    strings.TrimSpace(req.CACert),
		Status:    ArgoCDStatusUnknown,
		CreatedBy: createdBy,
	}
	if err := s.db.Create(record).Error; err != nil {
		return nil, err
	}
	return s.toServerResponse(record), nil
}

// ListServers returns every registered Argo CD server.
func (s *ArgoCDService) ListServers() (*ServerListResponse, error) {
	var records []ArgoCDServer
	if err := s.Scoped(s.db).Order(orderByCreatedAtDesc).Find(&records).Error; err != nil {
		return nil, err
	}
	items := make([]ServerResponse, len(records))
	for i, r := range records {
		items[i] = *s.toServerResponse(&r)
	}
	return &ServerListResponse{Items: items, Total: int64(len(items))}, nil
}

// GetServer returns the Argo CD server identified by id.
func (s *ArgoCDService) GetServer(id uint64) (*ServerResponse, error) {
	var record ArgoCDServer
	if err := s.Scoped(s.db).First(&record, id).Error; err != nil {
		return nil, err
	}
	return s.toServerResponse(&record), nil
}

// UpdateServer applies req to the Argo CD server identified by id.
func (s *ArgoCDService) UpdateServer(id uint64, req UpdateServerRequest) error {
	updates := map[string]interface{}{
		"name":     req.Name,
		"endpoint": req.Endpoint,
	}
	if req.AuthToken != "" {
		encryptedToken, err := EncryptSecret(req.AuthToken)
		if err != nil {
			return fmt.Errorf("encryption_failed: %w", err)
		}
		updates["auth_token"] = encryptedToken
	}
	if req.CACert != nil {
		bundle := strings.TrimSpace(*req.CACert)
		if bundle != "" {
			if _, err := serverTLSConfig(bundle); err != nil {
				return err
			}
		}
		updates["ca_cert"] = bundle
	}
	return s.updateOwned(&ArgoCDServer{}, id, updates)
}

// DeleteServer removes the Argo CD server identified by id.
func (s *ArgoCDService) DeleteServer(id uint64) error {
	return changedArgoCDRow(s.Scoped(s.db).Delete(&ArgoCDServer{}, id))
}

// TestServerConnection reaches the stored server and records whether the probe succeeded.
func (s *ArgoCDService) TestServerConnection(id uint64) (bool, error) {
	var record ArgoCDServer
	if err := s.Scoped(s.db).First(&record, id).Error; err != nil {
		return false, err
	}

	// Decrypt auth token
	authToken, err := DecryptSecret(record.AuthToken)
	if err != nil {
		return false, fmt.Errorf("decryption_failed: %w", err)
	}

	// Create ArgoCD client and test connection
	client, err := s.newClient(record.Endpoint, authToken, record.CACert)
	if err != nil {
		return false, err
	}
	opCtx, cancel := withCustomTimeout(s.db.Statement.Context, 10*time.Second)
	defer cancel()

	if err := client.TestConnection(opCtx); err != nil {
		// Update server status to disconnected
		_ = s.Scoped(s.db).Model(&record).Updates(map[string]interface{}{
			"status":       ArgoCDStatusDisconnected,
			"last_checked": time.Now(),
		}).Error
		return false, err
	}

	// Update server status and version
	version, _ := client.GetVersion(opCtx)
	_ = s.Scoped(s.db).Model(&record).Updates(map[string]interface{}{
		"status":       ArgoCDStatusConnected,
		"version":      version,
		"installed":    true,
		"last_checked": time.Now(),
	}).Error

	return true, nil
}

func (s *ArgoCDService) toServerResponse(r *ArgoCDServer) *ServerResponse {
	return &ServerResponse{
		ID:          r.ID,
		Name:        r.Name,
		ClusterID:   r.ClusterID,
		Endpoint:    r.Endpoint,
		HasCACert:   strings.TrimSpace(r.CACert) != "",
		Status:      r.Status,
		Version:     r.Version,
		Installed:   r.Installed,
		LastChecked: r.LastChecked,
		CreatedAt:   r.CreatedAt,
		CreatedBy:   r.CreatedBy,
	}
}

// --- Repository ---

// AddRepository registers a Git repository both in Argo CD and in the local registry.
func (s *ArgoCDService) AddRepository(req AddRepositoryRequest, createdBy string) (*RepositoryResponse, error) {
	// Verify server exists inside caller's tenant before any remote call.
	var server ArgoCDServer
	if err := s.Scoped(s.db).Where(idWhereClause, req.ServerID).First(&server).Error; err != nil {
		return nil, fmt.Errorf("server.not_found: %w", err)
	}

	authToken, err := DecryptSecret(server.AuthToken)
	if err != nil {
		return nil, fmt.Errorf("decryption_failed: %w", err)
	}
	client, err := s.newClient(server.Endpoint, authToken, server.CACert)
	if err != nil {
		return nil, err
	}
	opCtx, cancel := withCustomTimeout(s.db.Statement.Context, 10*time.Second)
	defer cancel()
	if err := client.CreateRepository(opCtx, RepositoryPayload{
		Repo:     req.RepoURL,
		Name:     req.Name,
		Type:     req.Type,
		Username: req.Username,
		Password: req.Password,
		SSHKey:   req.SSHKey,
	}); err != nil {
		return nil, fmt.Errorf("argocd.repo_create_failed: %w", err)
	}

	// Encrypt sensitive fields
	encryptedPassword, err := EncryptSecret(req.Password)
	if err != nil {
		return nil, fmt.Errorf("encryption_failed: %w", err)
	}
	encryptedSSHKey, err := EncryptSecret(req.SSHKey)
	if err != nil {
		return nil, fmt.Errorf("encryption_failed: %w", err)
	}

	record := &ArgoCDRepository{
		TenantID:  s.TenantOwnerID(),
		ServerID:  req.ServerID,
		RepoURL:   req.RepoURL,
		Name:      req.Name,
		Branch:    req.Branch,
		Type:      req.Type,
		Username:  req.Username,
		Password:  encryptedPassword,
		SSHKey:    encryptedSSHKey,
		Status:    ArgoCDStatusConnected,
		CreatedBy: createdBy,
	}
	if err := s.db.Create(record).Error; err != nil {
		return nil, err
	}
	return s.toRepositoryResponse(record), nil
}

// ListRepositories reads the repositories configured on the remote Argo CD server.
func (s *ArgoCDService) ListRepositories(serverID uint64) (*RepositoryListResponse, error) {
	var records []ArgoCDRepository
	db := s.Scoped(s.db)
	if serverID > 0 {
		db = db.Where("server_id = ?", serverID)
	}
	if err := db.Order(orderByCreatedAtDesc).Find(&records).Error; err != nil {
		return nil, err
	}
	items := make([]RepositoryResponse, len(records))
	for i, r := range records {
		items[i] = *s.toRepositoryResponse(&r)
	}
	return &RepositoryListResponse{Items: items, Total: int64(len(items))}, nil
}

// GetRepository returns the Argo CD repository identified by id.
func (s *ArgoCDService) GetRepository(id uint64) (*RepositoryResponse, error) {
	var record ArgoCDRepository
	if err := s.Scoped(s.db).First(&record, id).Error; err != nil {
		return nil, err
	}
	return s.toRepositoryResponse(&record), nil
}

func resolveOrDecryptRepoSecret(override, encryptedFallback string) string {
	if override != "" || encryptedFallback == "" {
		return override
	}
	if plain, err := DecryptSecret(encryptedFallback); err == nil {
		return plain
	}
	return ""
}

func buildRepoUpdateFields(req AddRepositoryRequest) (map[string]interface{}, error) {
	updates := map[string]interface{}{
		"repo_url": req.RepoURL,
		"name":     req.Name,
		"branch":   req.Branch,
		"type":     req.Type,
		"status":   ArgoCDStatusConnected,
	}
	if req.Username != "" {
		updates["username"] = req.Username
	}
	if req.Password != "" {
		encrypted, err := EncryptSecret(req.Password)
		if err != nil {
			return nil, fmt.Errorf("encryption_failed: %w", err)
		}
		updates["password"] = encrypted
	}
	if req.SSHKey != "" {
		encrypted, err := EncryptSecret(req.SSHKey)
		if err != nil {
			return nil, fmt.Errorf("encryption_failed: %w", err)
		}
		updates["ssh_key"] = encrypted
	}
	return updates, nil
}

// UpdateRepository updates the repository in Argo CD and in the local registry.
func (s *ArgoCDService) UpdateRepository(id uint64, req AddRepositoryRequest) error {
	var existing ArgoCDRepository
	if err := s.Scoped(s.db).First(&existing, id).Error; err != nil {
		return err
	}
	var server ArgoCDServer
	if err := s.Scoped(s.db).First(&server, existing.ServerID).Error; err != nil {
		return fmt.Errorf("server.not_found: %w", err)
	}
	authToken, err := DecryptSecret(server.AuthToken)
	if err != nil {
		return fmt.Errorf("decryption_failed: %w", err)
	}
	password := resolveOrDecryptRepoSecret(req.Password, existing.Password)
	sshKey := resolveOrDecryptRepoSecret(req.SSHKey, existing.SSHKey)
	username := req.Username
	if username == "" {
		username = existing.Username
	}
	client, err := s.newClient(server.Endpoint, authToken, server.CACert)
	if err != nil {
		return err
	}
	opCtx, cancel := withCustomTimeout(s.db.Statement.Context, 10*time.Second)
	defer cancel()
	if err := client.UpdateRepository(opCtx, existing.RepoURL, RepositoryPayload{
		Repo:     req.RepoURL,
		Name:     req.Name,
		Type:     req.Type,
		Username: username,
		Password: password,
		SSHKey:   sshKey,
	}); err != nil {
		return fmt.Errorf("argocd.repo_update_failed: %w", err)
	}

	updates, err := buildRepoUpdateFields(req)
	if err != nil {
		return err
	}
	return s.updateOwned(&ArgoCDRepository{}, id, updates)
}

// DeleteRepository removes the repository from Argo CD and from the local registry.
func (s *ArgoCDService) DeleteRepository(id uint64) error {
	var existing ArgoCDRepository
	if err := s.Scoped(s.db).First(&existing, id).Error; err != nil {
		return err
	}
	var server ArgoCDServer
	if err := s.Scoped(s.db).First(&server, existing.ServerID).Error; err != nil {
		return fmt.Errorf("server.not_found: %w", err)
	}
	authToken, err := DecryptSecret(server.AuthToken)
	if err != nil {
		return fmt.Errorf("decryption_failed: %w", err)
	}
	client, err := s.newClient(server.Endpoint, authToken, server.CACert)
	if err != nil {
		return err
	}
	opCtx, cancel := withCustomTimeout(s.db.Statement.Context, 10*time.Second)
	defer cancel()
	if err := client.DeleteRepository(opCtx, existing.RepoURL); err != nil {
		return fmt.Errorf("argocd.repo_delete_failed: %w", err)
	}
	return changedArgoCDRow(s.Scoped(s.db).Delete(&ArgoCDRepository{}, id))
}

func (s *ArgoCDService) toRepositoryResponse(r *ArgoCDRepository) *RepositoryResponse {
	return &RepositoryResponse{
		ID:        r.ID,
		ServerID:  r.ServerID,
		RepoURL:   r.RepoURL,
		Name:      r.Name,
		Branch:    r.Branch,
		Type:      r.Type,
		Username:  r.Username,
		Status:    r.Status,
		CreatedAt: r.CreatedAt,
		CreatedBy: r.CreatedBy,
	}
}

// --- Application ---

// CreateApplication deploys the application described by req and records the result.
func (s *ArgoCDService) CreateApplication(req CreateApplicationRequest, createdBy string) (*ApplicationResponse, error) {
	var server ArgoCDServer
	if err := s.Scoped(s.db).Where(idWhereClause, req.ServerID).First(&server).Error; err != nil {
		return nil, fmt.Errorf("server.not_found: %w", err)
	}

	authToken, err := DecryptSecret(server.AuthToken)
	if err != nil {
		return nil, fmt.Errorf("decryption_failed: %w", err)
	}

	if req.Project == "" {
		req.Project = "default"
	}
	if req.DestinationServer == "" {
		req.DestinationServer = "https://kubernetes.default.svc"
	}

	// Create the application on the remote ArgoCD server first; the local
	// record is only persisted once the remote create succeeds.
	payload := &CreateApplicationPayload{}
	payload.Metadata.Name = req.Name
	payload.Spec.Project = req.Project
	payload.Spec.Source.RepoURL = req.SourceRepoURL
	payload.Spec.Source.Path = req.SourcePath
	payload.Spec.Source.TargetRevision = req.SourceTargetRev
	payload.Spec.Destination.Server = req.DestinationServer
	payload.Spec.Destination.Namespace = req.DestinationNS

	client, err := s.newClient(server.Endpoint, authToken, server.CACert)
	if err != nil {
		return nil, err
	}
	opCtx, cancel := withCustomTimeout(s.db.Statement.Context, 10*time.Second)
	defer cancel()
	if err := client.CreateApplication(opCtx, payload); err != nil {
		return nil, fmt.Errorf("argocd.create_failed: %w", err)
	}

	record := &ArgoCDApplication{
		TenantID:          s.TenantOwnerID(),
		ServerID:          req.ServerID,
		Name:              req.Name,
		Project:           req.Project,
		SourceRepoURL:     req.SourceRepoURL,
		SourcePath:        req.SourcePath,
		SourceTargetRev:   req.SourceTargetRev,
		DestinationServer: req.DestinationServer,
		DestinationNS:     req.DestinationNS,
		Status:            AppStatusUnknown,
		HealthStatus:      HealthUnknown,
		SyncStatus:        "Unknown",
		CreatedBy:         createdBy,
	}
	if err := s.db.Create(record).Error; err != nil {
		return nil, err
	}
	return s.toApplicationResponse(record), nil
}

// ListApplications reads the applications deployed on the given Argo CD server.
func (s *ArgoCDService) ListApplications(serverID uint64) (*ApplicationListResponse, error) {
	var records []ArgoCDApplication
	db := s.Scoped(s.db)
	if serverID > 0 {
		db = db.Where("server_id = ?", serverID)
	}
	if err := db.Order(orderByCreatedAtDesc).Find(&records).Error; err != nil {
		return nil, err
	}
	items := make([]ApplicationResponse, len(records))
	for i, r := range records {
		items[i] = *s.toApplicationResponse(&r)
	}
	return &ApplicationListResponse{Items: items, Total: int64(len(items))}, nil
}

// GetApplication returns the stored application identified by id.
func (s *ArgoCDService) GetApplication(id uint64) (*ApplicationResponse, error) {
	var record ArgoCDApplication
	if err := s.Scoped(s.db).First(&record, id).Error; err != nil {
		return nil, err
	}
	return s.toApplicationResponse(&record), nil
}

// UpdateApplication updates the application on the remote Argo CD server and locally.
func (s *ArgoCDService) UpdateApplication(id uint64, req UpdateApplicationRequest) error {
	var record ArgoCDApplication
	if err := s.Scoped(s.db).First(&record, id).Error; err != nil {
		return err
	}
	updates := map[string]interface{}{}
	if req.SourceRepoURL != "" {
		updates["source_repo_url"] = req.SourceRepoURL
		record.SourceRepoURL = req.SourceRepoURL
	}
	if req.SourcePath != "" {
		updates["source_path"] = req.SourcePath
		record.SourcePath = req.SourcePath
	}
	if req.SourceTargetRev != "" {
		updates["source_target_rev"] = req.SourceTargetRev
		record.SourceTargetRev = req.SourceTargetRev
	}
	if req.DestinationServer != "" {
		updates["destination_server"] = req.DestinationServer
		record.DestinationServer = req.DestinationServer
	}
	if req.DestinationNS != "" {
		updates["destination_ns"] = req.DestinationNS
		record.DestinationNS = req.DestinationNS
	}
	if req.Project != "" {
		updates["project"] = req.Project
		record.Project = req.Project
	}
	if len(updates) == 0 {
		return nil
	}

	var server ArgoCDServer
	if err := s.Scoped(s.db).First(&server, record.ServerID).Error; err != nil {
		return fmt.Errorf("server.not_found: %w", err)
	}
	authToken, err := DecryptSecret(server.AuthToken)
	if err != nil {
		return fmt.Errorf("decryption_failed: %w", err)
	}
	client, err := s.newClient(server.Endpoint, authToken, server.CACert)
	if err != nil {
		return err
	}
	payload := &CreateApplicationPayload{}
	payload.Metadata.Name = record.Name
	payload.Spec.Project = record.Project
	payload.Spec.Source.RepoURL = record.SourceRepoURL
	payload.Spec.Source.Path = record.SourcePath
	payload.Spec.Source.TargetRevision = record.SourceTargetRev
	payload.Spec.Destination.Server = record.DestinationServer
	payload.Spec.Destination.Namespace = record.DestinationNS

	opCtx, cancel := withCustomTimeout(s.db.Statement.Context, 10*time.Second)
	defer cancel()
	if err := client.UpdateApplication(opCtx, record.Name, payload); err != nil {
		return fmt.Errorf("argocd.update_failed: %w", err)
	}
	return s.updateOwned(&ArgoCDApplication{}, id, updates)
}

// DeleteApplication removes the application from Argo CD and from the local registry.
func (s *ArgoCDService) DeleteApplication(id uint64) error {
	var record ArgoCDApplication
	if err := s.Scoped(s.db).First(&record, id).Error; err != nil {
		return err
	}

	var server ArgoCDServer
	if err := s.Scoped(s.db).First(&server, record.ServerID).Error; err != nil {
		return fmt.Errorf("server.not_found: %w", err)
	}
	authToken, err := DecryptSecret(server.AuthToken)
	if err != nil {
		return fmt.Errorf("decryption_failed: %w", err)
	}

	// Delete on the remote server first so local and remote state stay
	// consistent; the local record is only removed after the remote delete
	// succeeds.
	client, err := s.newClient(server.Endpoint, authToken, server.CACert)
	if err != nil {
		return err
	}
	opCtx, cancel := withCustomTimeout(s.db.Statement.Context, 10*time.Second)
	defer cancel()
	if err := client.DeleteApplication(opCtx, record.Name, false); err != nil {
		return fmt.Errorf("argocd.delete_failed: %w", err)
	}
	return changedArgoCDRow(s.Scoped(s.db).Delete(&ArgoCDApplication{}, id))
}

// SyncApplication records request acceptance. Only reconciliation of the remote
// operation and health can complete its history successfully.
func (s *ArgoCDService) SyncApplication(id uint64, revision string) (*SyncHistoryResponse, error) {
	return s.SyncApplicationWithOptions(id, SyncOptions{Revision: revision})
}

// SyncApplicationWithOptions records request acceptance and forwards revision, prune, and dryRun options to Argo CD.
func (s *ArgoCDService) SyncApplicationWithOptions(id uint64, opts SyncOptions) (*SyncHistoryResponse, error) {
	revision := opts.Revision
	var record ArgoCDApplication
	if err := s.Scoped(s.db).First(&record, id).Error; err != nil {
		return nil, err
	}

	var server ArgoCDServer
	if err := s.Scoped(s.db).First(&server, record.ServerID).Error; err != nil {
		return nil, fmt.Errorf("server.not_found: %w", err)
	}
	authToken, err := DecryptSecret(server.AuthToken)
	if err != nil {
		return nil, fmt.Errorf("decryption_failed: %w", err)
	}

	client, clientErr := s.newClient(server.Endpoint, authToken, server.CACert)
	opCtx, cancel := withCustomTimeout(s.db.Statement.Context, 30*time.Second)
	defer cancel()
	history := &ArgoCDSyncHistory{}
	var appName string
	alreadyRunning := false

	// Phase 1: short transaction to validate source consistency, deduplicate
	// concurrent syncs, create the running history row, and release the FOR UPDATE
	// row lock BEFORE performing any external HTTP call to ArgoCD.
	err = s.db.WithContext(opCtx).Transaction(func(tx *gorm.DB) error {
		var current ArgoCDApplication
		if err := s.Scoped(tx).Clauses(clause.Locking{Strength: "UPDATE"}).First(&current, id).Error; err != nil {
			return err
		}
		if !sameApplicationSource(&current, &record) {
			return errors.New("business.cicd.application.sourceChanged")
		}
		var pending ArgoCDSyncHistory
		if err := s.Scoped(tx).Where("application_id = ? AND status = ?", id, syncHistoryRunning).Order("id DESC").First(&pending).Error; err == nil {
			if pending.Revision != revision {
				return errors.New("business.cicd.application.syncInProgress")
			}
			*history = pending
			alreadyRunning = true
			return nil
		} else if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		appName = current.Name
		*history = ArgoCDSyncHistory{TenantID: current.TenantID, ApplicationID: id, Revision: revision, Status: syncHistoryRunning, StartedAt: time.Now().UTC()}
		if err := tx.Create(history).Error; err != nil {
			return err
		}
		updates := map[string]interface{}{"status": appStatusProgressing, "sync_status": AppStatusUnknown, "health_status": HealthUnknown, "last_error": ""}
		return s.Scoped(tx).Model(&current).Updates(updates).Error
	})
	if err != nil {
		return nil, err
	}
	if alreadyRunning {
		return &SyncHistoryResponse{
			ID:         history.ID,
			Revision:   history.Revision,
			Status:     history.Status,
			Message:    history.Message,
			StartedAt:  history.StartedAt,
			FinishedAt: history.FinishedAt,
		}, nil
	}

	// Phase 2: execute the external ArgoCD HTTP sync call outside the DB transaction.
	requestCtx, requestCancel := withCustomTimeout(opCtx, 10*time.Second)
	var requestErr error
	if clientErr != nil {
		requestErr = clientErr
	} else {
		requestErr = client.SyncApplicationWithOptions(requestCtx, appName, opts)
	}
	requestCancel()

	// Phase 3: short transaction to persist definitive rejection or uncertain error.
	if requestErr != nil {
		persistCtx, persistCancel := withCustomTimeout(opCtx, 5*time.Second)
		defer persistCancel()
		history.Message = appSyncFailedKey
		appUpdates := map[string]interface{}{"last_error": history.Message}
		if clientErr != nil || errors.Is(requestErr, errSyncRequestRejected) {
			finished := time.Now().UTC()
			history.Status, history.FinishedAt = syncHistoryFailed, &finished
			appUpdates["status"] = AppStatusError
		}
		if err := s.db.WithContext(persistCtx).Transaction(func(tx *gorm.DB) error {
			if err := s.Scoped(tx).Model(history).Updates(map[string]interface{}{
				"status":      history.Status,
				"message":     history.Message,
				"finished_at": history.FinishedAt,
			}).Error; err != nil {
				return err
			}
			return s.Scoped(tx).Model(&ArgoCDApplication{}).Where(idWhereClause, id).Updates(appUpdates).Error
		}); err != nil {
			return nil, err
		}
		if clientErr != nil {
			return nil, clientErr
		}
		return nil, errors.New(appSyncFailedKey)
	}

	return &SyncHistoryResponse{
		ID:         history.ID,
		Revision:   history.Revision,
		Status:     history.Status,
		Message:    history.Message,
		StartedAt:  history.StartedAt,
		FinishedAt: history.FinishedAt,
	}, nil
}

// RefreshApplication updates the app status from the remote.
func (s *ArgoCDService) RefreshApplication(id uint64) error {
	var record ArgoCDApplication
	if err := s.Scoped(s.db).First(&record, id).Error; err != nil {
		return err
	}

	// Get server info
	var server ArgoCDServer
	if err := s.Scoped(s.db).First(&server, record.ServerID).Error; err != nil {
		return fmt.Errorf("server.not_found: %w", err)
	}

	// Decrypt auth token
	authToken, err := DecryptSecret(server.AuthToken)
	if err != nil {
		return fmt.Errorf("decryption_failed: %w", err)
	}

	// Create client and refresh
	client, err := s.newClient(server.Endpoint, authToken, server.CACert)
	if err != nil {
		return err
	}
	opCtx, cancel := withCustomTimeout(s.db.Statement.Context, 10*time.Second)
	defer cancel()

	if err := client.RefreshApplication(opCtx, record.Name); err != nil {
		return err
	}

	// Refresh and background reconciliation share the same success and ordering rules.
	return NewReconciler(s.db, 30*time.Second).reconcileApplication(opCtx, client, &record)
}

// RollbackApplication records a rollback sync event.
func (s *ArgoCDService) RollbackApplication(id uint64, revision string) (*SyncHistoryResponse, error) {
	return s.SyncApplication(id, revision)
}

func (s *ArgoCDService) syncApplicationForOwner(ownerID, id uint64, revision string) (*SyncHistoryResponse, error) {
	return s.WithTenantContext(context.Background(), argoCDOwnerScope(ownerID).TenantCtx).SyncApplication(id, revision)
}

// GetSyncHistory returns sync history for an application.
func (s *ArgoCDService) GetSyncHistory(appID uint64) ([]SyncHistoryResponse, error) {
	var app ArgoCDApplication
	// Keep history readable after a soft delete, provided the app is still owned.
	if err := s.Scoped(s.db.Unscoped()).First(&app, appID).Error; errors.Is(err, gorm.ErrRecordNotFound) {
		return []SyncHistoryResponse{}, nil
	} else if err != nil {
		return nil, err
	}
	var records []ArgoCDSyncHistory
	if err := s.Scoped(s.db).Where("application_id = ?", appID).Order("started_at DESC").Limit(50).Find(&records).Error; err != nil {
		return nil, err
	}
	items := make([]SyncHistoryResponse, len(records))
	for i, r := range records {
		items[i] = SyncHistoryResponse{
			ID:         r.ID,
			Revision:   r.Revision,
			Status:     r.Status,
			Message:    r.Message,
			StartedAt:  r.StartedAt,
			FinishedAt: r.FinishedAt,
		}
	}
	return items, nil
}

func (s *ArgoCDService) toApplicationResponse(r *ArgoCDApplication) *ApplicationResponse {
	return &ApplicationResponse{
		ID:                r.ID,
		ServerID:          r.ServerID,
		Name:              r.Name,
		Project:           r.Project,
		SourceRepoURL:     r.SourceRepoURL,
		SourcePath:        r.SourcePath,
		SourceTargetRev:   r.SourceTargetRev,
		DestinationServer: r.DestinationServer,
		DestinationNS:     r.DestinationNS,
		Status:            r.Status,
		HealthStatus:      r.HealthStatus,
		SyncStatus:        r.SyncStatus,
		LastError:         r.LastError,
		LastSyncedAt:      r.LastSyncedAt,
		CreatedAt:         r.CreatedAt,
		CreatedBy:         r.CreatedBy,
	}
}
