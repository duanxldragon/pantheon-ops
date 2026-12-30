package modulegovernance

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ModuleStateRecord is the persisted administrator intent for one module.
// Runtime state is never stored here; it belongs to the running process.
type ModuleStateRecord struct {
	ID            uint64    `gorm:"primaryKey;autoIncrement" json:"-"`
	ModuleID      string    `gorm:"column:module_id;size:64;not null;uniqueIndex:uk_ops_module_state_module" json:"moduleId"`
	DesiredState  string    `gorm:"column:desired_state;size:16;not null;default:enabled" json:"desiredState"`
	ConfigVersion uint64    `gorm:"column:config_version;not null;default:1" json:"configVersion"`
	UpdatedBy     string    `gorm:"column:updated_by;size:64;not null;default:''" json:"updatedBy"`
	CreatedAt     time.Time `gorm:"column:created_at;not null" json:"-"`
	UpdatedAt     time.Time `gorm:"column:updated_at;not null" json:"updatedAt"`
}

// TableName returns the module desired-state table name.
func (ModuleStateRecord) TableName() string { return "biz_ops_module_state" }

// IntegrationRecord is the persisted configuration for one optional integration.
type IntegrationRecord struct {
	ID                  uint64    `gorm:"primaryKey;autoIncrement" json:"-"`
	IntegrationID       string    `gorm:"column:integration_id;size:128;not null;uniqueIndex:uk_ops_module_integration_id" json:"integrationId"`
	Enabled             bool      `gorm:"column:enabled;not null" json:"enabled"`
	Required            bool      `gorm:"column:required;not null;default:false" json:"required"`
	ConfigSchemaVersion int       `gorm:"column:config_schema_version;not null;default:1" json:"configSchemaVersion"`
	ConfigScope         string    `gorm:"column:config_scope;size:32;not null;default:instance" json:"configScope"`
	ValidationStatus    string    `gorm:"column:validation_status;size:32;not null;default:valid" json:"validationStatus"`
	LastValidationError string    `gorm:"column:last_validation_error;size:512;not null;default:''" json:"lastValidationError,omitempty"`
	ChangedBy           string    `gorm:"column:changed_by;size:64;not null;default:''" json:"changedBy,omitempty"`
	ChangedAt           time.Time `gorm:"column:changed_at" json:"changedAt,omitempty"`
	CreatedAt           time.Time `gorm:"column:created_at;not null" json:"-"`
	UpdatedAt           time.Time `gorm:"column:updated_at;not null" json:"-"`
}

// TableName returns the module integration configuration table name.
func (IntegrationRecord) TableName() string { return "biz_ops_module_integration" }

// ChangeAuditRecord stores traceable before/after intent changes, including
// failed validation attempts and the sanitized failure reason.
type ChangeAuditRecord struct {
	ID           uint64    `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID     uint64    `gorm:"column:tenant_id;not null;default:0" json:"tenantId"`
	TargetType   string    `gorm:"column:target_type;size:32;not null" json:"targetType"`
	TargetID     string    `gorm:"column:target_id;size:128;not null" json:"targetId"`
	Action       string    `gorm:"column:action;size:32;not null" json:"action"`
	BeforeState  string    `gorm:"column:before_state;size:128;not null;default:''" json:"beforeState"`
	AfterState   string    `gorm:"column:after_state;size:128;not null;default:''" json:"afterState"`
	Actor        string    `gorm:"column:actor;size:64;not null;default:''" json:"actor"`
	Result       string    `gorm:"column:result;size:16;not null" json:"result"`
	ErrorMessage string    `gorm:"column:error_message;size:512;not null;default:''" json:"errorMessage,omitempty"`
	CreatedAt    time.Time `gorm:"column:created_at;not null" json:"createdAt"`
}

// TableName returns the module governance change audit table name.
func (ChangeAuditRecord) TableName() string { return "biz_ops_module_governance_audit" }

// BackgroundTaskState is the read-only runtime view of one background task.
type BackgroundTaskState struct {
	Name      string `json:"name"`
	ModuleID  string `json:"moduleId,omitempty"`
	Running   bool   `json:"running"`
	LastError string `json:"lastError,omitempty"`
}

// DiagnosticsResponse is the read-only diagnostics payload. It never executes
// module code and never contains secret values.
type DiagnosticsResponse struct {
	Modules         []ModuleState         `json:"modules"`
	Plan            any                   `json:"plan,omitempty"`
	PlanEntries     []ModulePlanEntry     `json:"planEntries"`
	BackgroundTasks []BackgroundTaskState `json:"backgroundTasks,omitempty"`
}

// RuntimeSnapshot records what the current process actually assembled.
type RuntimeSnapshot struct {
	States      map[string]RuntimeState
	LastError   map[string]string
	ConfigVer   map[string]uint64
	LastStarted map[string]*time.Time
	Tasks       map[string][]BackgroundTaskState
}

// Service owns module governance state and integration configuration.
type Service struct {
	db      *gorm.DB
	now     func() time.Time
	mu      sync.RWMutex
	runtime RuntimeSnapshot
	plan    any
}

// NewService creates the module governance service.
func NewService(db *gorm.DB) *Service {
	return &Service{db: db, now: time.Now, runtime: RuntimeSnapshot{
		States:      map[string]RuntimeState{},
		LastError:   map[string]string{},
		ConfigVer:   map[string]uint64{},
		LastStarted: map[string]*time.Time{},
		Tasks:       map[string][]BackgroundTaskState{},
	}}
}

// SetPlanSnapshot stores the sanitized read-only startup plan for diagnostics.
func (s *Service) SetPlanSnapshot(plan any) {
	if s == nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.plan = plan
}

// SetBackgroundTasks replaces the read-only background task snapshot.
func (s *Service) SetBackgroundTasks(tasks []BackgroundTaskState) {
	if s == nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	grouped := map[string][]BackgroundTaskState{}
	for _, task := range tasks {
		task.LastError = SanitizeErrorMessage(task.LastError)
		grouped[task.ModuleID] = append(grouped[task.ModuleID], task)
	}
	s.runtime.Tasks = grouped
}

func (s *Service) tasksFor(moduleID string) []BackgroundTaskState {
	s.mu.RLock()
	defer s.mu.RUnlock()
	tasks := s.runtime.Tasks[moduleID]
	if len(tasks) == 0 {
		return nil
	}
	out := make([]BackgroundTaskState, len(tasks))
	copy(out, tasks)
	return out
}

func (s *Service) allTasks() []BackgroundTaskState {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out []BackgroundTaskState
	for _, tasks := range s.runtime.Tasks {
		out = append(out, tasks...)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

// PlanSnapshot returns the stored read-only plan snapshot.
func (s *Service) PlanSnapshot() any {
	if s == nil {
		return nil
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.plan
}

// Migrate ensures governance tables exist for tests and AutoMigrate mode;
// production schema changes also ship SQL 000061.
func (s *Service) Migrate() error {
	if s == nil || s.db == nil {
		return nil
	}
	if err := s.db.AutoMigrate(&ModuleStateRecord{}, &IntegrationRecord{}, &ChangeAuditRecord{}); err != nil {
		return err
	}
	return migrateApplicationsIdentifiers(s.db)
}

// migrateApplicationsIdentifiers performs the one-way canonicalization of
// persisted Service identifiers. It never rewrites audit rows. A conflicting
// old/new pair fails closed so an operator can resolve the state explicitly.
func migrateApplicationsIdentifiers(db *gorm.DB) error {
	return db.Transaction(func(tx *gorm.DB) error {
		var legacyModule, canonicalModule ModuleStateRecord
		legacyModuleErr := tx.Where("module_id = ?", legacyApplicationsModuleID).First(&legacyModule).Error
		canonicalModuleErr := tx.Where("module_id = ?", moduleIDApplications).First(&canonicalModule).Error
		if legacyModuleErr != nil && !errors.Is(legacyModuleErr, gorm.ErrRecordNotFound) {
			return legacyModuleErr
		}
		if canonicalModuleErr != nil && !errors.Is(canonicalModuleErr, gorm.ErrRecordNotFound) {
			return canonicalModuleErr
		}
		legacyModuleExists := legacyModuleErr == nil
		canonicalModuleExists := canonicalModuleErr == nil
		switch {
		case legacyModuleExists && canonicalModuleExists:
			if legacyModule.DesiredState != canonicalModule.DesiredState {
				return fmt.Errorf("applications module ID conflict: legacy=%s canonical=%s", legacyModule.DesiredState, canonicalModule.DesiredState)
			}
			if legacyModule.UpdatedAt.After(canonicalModule.UpdatedAt) || legacyModule.ConfigVersion > canonicalModule.ConfigVersion {
				if err := tx.Model(&ModuleStateRecord{}).Where("id = ?", canonicalModule.ID).Updates(map[string]any{
					"desired_state": legacyModule.DesiredState, "config_version": legacyModule.ConfigVersion,
					"updated_by": legacyModule.UpdatedBy, "created_at": legacyModule.CreatedAt, "updated_at": legacyModule.UpdatedAt,
				}).Error; err != nil {
					return err
				}
			}
			if err := tx.Delete(&ModuleStateRecord{}, legacyModule.ID).Error; err != nil {
				return err
			}
		case legacyModuleExists:
			if err := tx.Model(&ModuleStateRecord{}).Where("id = ?", legacyModule.ID).Update("module_id", moduleIDApplications).Error; err != nil {
				return err
			}
		}

		for legacyID, canonicalID := range legacyIntegrationIDs {
			var legacy, canonical IntegrationRecord
			legacyErr := tx.Where("integration_id = ?", legacyID).First(&legacy).Error
			canonicalErr := tx.Where("integration_id = ?", canonicalID).First(&canonical).Error
			if legacyErr != nil && !errors.Is(legacyErr, gorm.ErrRecordNotFound) {
				return legacyErr
			}
			if canonicalErr != nil && !errors.Is(canonicalErr, gorm.ErrRecordNotFound) {
				return canonicalErr
			}
			legacyExists := legacyErr == nil
			canonicalExists := canonicalErr == nil
			switch {
			case legacyExists && canonicalExists:
				if !sameIntegrationState(legacy, canonical) {
					return fmt.Errorf("applications integration ID conflict: legacy=%s canonical=%s", legacyID, canonicalID)
				}
				if legacy.UpdatedAt.After(canonical.UpdatedAt) {
					if err := tx.Model(&IntegrationRecord{}).Where("id = ?", canonical.ID).Updates(map[string]any{
						"enabled": legacy.Enabled, "required": legacy.Required, "config_schema_version": legacy.ConfigSchemaVersion,
						"config_scope": legacy.ConfigScope, "validation_status": legacy.ValidationStatus,
						"last_validation_error": legacy.LastValidationError, "changed_by": legacy.ChangedBy,
						"changed_at": legacy.ChangedAt, "created_at": legacy.CreatedAt, "updated_at": legacy.UpdatedAt,
					}).Error; err != nil {
						return err
					}
				}
				if err := tx.Delete(&IntegrationRecord{}, legacy.ID).Error; err != nil {
					return err
				}
			case legacyExists:
				if err := tx.Model(&IntegrationRecord{}).Where("id = ?", legacy.ID).Updates(map[string]any{"integration_id": canonicalID}).Error; err != nil {
					return err
				}
			}
		}
		return nil
	})
}

func sameIntegrationState(a, b IntegrationRecord) bool {
	return a.Enabled == b.Enabled && a.Required == b.Required && a.ConfigSchemaVersion == b.ConfigSchemaVersion &&
		a.ConfigScope == b.ConfigScope && a.ValidationStatus == b.ValidationStatus && a.LastValidationError == b.LastValidationError
}

// RecordChangeAudit persists one sanitized governance mutation attempt.
func (s *Service) RecordChangeAudit(ctx context.Context, entry ChangeAuditRecord) {
	if s == nil || s.db == nil {
		return
	}
	if entry.CreatedAt.IsZero() {
		entry.CreatedAt = s.now()
	}
	entry.ErrorMessage = SanitizeErrorMessage(entry.ErrorMessage)
	_ = s.db.WithContext(ctx).Create(&entry).Error
}

// SetRuntimeState records the process runtime state for one module.
func (s *Service) SetRuntimeState(moduleID string, state RuntimeState, errMsg string, configVersion uint64, startedAt *time.Time) {
	if s == nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.runtime.States == nil {
		s.runtime.States = map[string]RuntimeState{}
	}
	s.runtime.States[moduleID] = state
	if errMsg == "" {
		delete(s.runtime.LastError, moduleID)
	} else {
		s.runtime.LastError[moduleID] = SanitizeErrorMessage(errMsg)
	}
	s.runtime.ConfigVer[moduleID] = configVersion
	if startedAt != nil {
		copied := *startedAt
		s.runtime.LastStarted[moduleID] = &copied
	}
}

func (s *Service) runtimeFor(moduleID string) (RuntimeState, string, uint64, *time.Time) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	state := s.runtime.States[moduleID]
	errMsg := s.runtime.LastError[moduleID]
	ver := s.runtime.ConfigVer[moduleID]
	return state, errMsg, ver, s.runtime.LastStarted[moduleID]
}

// ListModules returns the merged catalog, desired state and runtime state.
func (s *Service) ListModules(ctx context.Context) ([]ModuleState, error) {
	if s == nil || s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var records []ModuleStateRecord
	if err := s.db.WithContext(ctx).Find(&records).Error; err != nil {
		return nil, err
	}
	byID := make(map[string]ModuleStateRecord, len(records))
	for _, r := range records {
		byID[r.ModuleID] = r
	}
	now := s.now()
	visible := VisibleCatalog()
	out := make([]ModuleState, 0, len(visible))
	for _, d := range visible {
		state := ModuleState{
			ModuleID:      d.ID,
			DesiredState:  DesiredEnabled,
			ConfigVersion: 1,
			UpdatedAt:     now,
		}
		if rec, ok := byID[d.ID]; ok {
			state.DesiredState = DesiredState(rec.DesiredState)
			state.ConfigVersion = rec.ConfigVersion
			state.UpdatedBy = rec.UpdatedBy
			state.UpdatedAt = rec.UpdatedAt
		}
		runtimeState, errMsg, runtimeVer, startedAt := s.runtimeFor(d.ID)
		state.RuntimeState = runtimeState
		if state.RuntimeState == "" {
			if state.DesiredState == DesiredDisabled {
				state.RuntimeState = RuntimeDisabled
			} else {
				state.RuntimeState = RuntimeActive
			}
		}
		state.LastErrorCode = errMsg
		state.LastErrorMessage = errMsg
		state.LastStartedAt = startedAt
		if runtimeVer > 0 && runtimeVer != state.ConfigVersion {
			state.RestartRequired = true
			state.RuntimeState = RuntimeRestartRequired
		}
		state.DependencyStatus = dependencyStatus(d, byID)
		state.BackgroundTasks = s.tasksFor(d.ID)
		out = append(out, state)
	}
	return out, nil
}

func dependencyStatus(d ModuleDescriptor, byID map[string]ModuleStateRecord) string {
	for _, req := range d.RequiredModules {
		rec, ok := byID[req]
		if ok && DesiredState(rec.DesiredState) == DesiredDisabled {
			return "missing:" + req
		}
	}
	return "ok"
}

// SetDesiredState validates and persists one module's desired state, bumping
// the configuration version. Validation runs again at startup.
func (s *Service) SetDesiredState(ctx context.Context, moduleID string, desired DesiredState, actor string) (ModuleState, error) {
	if s == nil || s.db == nil {
		return ModuleState{}, errors.New("database.not_initialized")
	}
	moduleID = CanonicalModuleID(moduleID)
	desired = DesiredState(strings.TrimSpace(string(desired)))
	desc, ok := FindModule(moduleID)
	if !ok {
		return ModuleState{}, &ValidationError{Key: ErrKeyUnknownModule, ModuleID: moduleID}
	}
	if !ValidDesiredState(desired) {
		return ModuleState{}, &ValidationError{Key: ErrKeyInvalidState, ModuleID: moduleID}
	}
	if desired == DesiredDisabled && !desc.CanDisable {
		return ModuleState{}, &ValidationError{Key: ErrKeyNotDisableable, ModuleID: moduleID}
	}
	if !desc.Visible {
		return ModuleState{}, &ValidationError{Key: ErrKeyUnknownModule, ModuleID: moduleID}
	}
	var records []ModuleStateRecord
	if err := s.db.WithContext(ctx).Find(&records).Error; err != nil {
		return ModuleState{}, err
	}
	desiredMap := make(map[string]DesiredState, len(records)+1)
	for _, r := range records {
		desiredMap[CanonicalModuleID(r.ModuleID)] = DesiredState(r.DesiredState)
	}
	desiredMap[moduleID] = desired
	if err := ValidateActivation(desiredMap); err != nil {
		return ModuleState{}, err
	}
	now := s.now()
	var record ModuleStateRecord
	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("module_id = ?", moduleID).First(&record).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				// Runtime starts at config version 1. The first saved change must
				// differ from it so ListModules keeps reporting restart_required.
				record = ModuleStateRecord{
					ModuleID:      moduleID,
					DesiredState:  string(desired),
					ConfigVersion: 2,
					UpdatedBy:     actor,
					CreatedAt:     now,
					UpdatedAt:     now,
				}
				return tx.Create(&record).Error
			}
			return err
		}
		record.DesiredState = string(desired)
		record.ConfigVersion++
		record.UpdatedBy = actor
		record.UpdatedAt = now
		return tx.Model(&ModuleStateRecord{}).Where("id = ?", record.ID).Updates(map[string]any{
			"desired_state":  record.DesiredState,
			"config_version": record.ConfigVersion,
			"updated_by":     record.UpdatedBy,
			"updated_at":     record.UpdatedAt,
		}).Error
	})
	if err != nil {
		return ModuleState{}, err
	}
	return ModuleState{
		ModuleID:         record.ModuleID,
		DesiredState:     DesiredState(record.DesiredState),
		ConfigVersion:    record.ConfigVersion,
		UpdatedBy:        record.UpdatedBy,
		UpdatedAt:        record.UpdatedAt,
		RestartRequired:  true,
		RuntimeState:     RuntimeRestartRequired,
		DependencyStatus: "ok",
	}, nil
}

// ListIntegrations returns merged compiled descriptors and persisted config.
func (s *Service) ListIntegrations(ctx context.Context) ([]IntegrationConfig, error) {
	if s == nil || s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var records []IntegrationRecord
	if err := s.db.WithContext(ctx).Find(&records).Error; err != nil {
		return nil, err
	}
	byID := make(map[string]IntegrationRecord, len(records))
	for _, r := range records {
		canonicalID := CanonicalIntegrationID(r.IntegrationID)
		if previous, exists := byID[canonicalID]; exists && !sameIntegrationState(previous, r) {
			return nil, fmt.Errorf("applications integration ID conflict: %s", canonicalID)
		}
		if previous, exists := byID[canonicalID]; !exists || r.UpdatedAt.After(previous.UpdatedAt) {
			byID[canonicalID] = r
		}
	}
	out := make([]IntegrationConfig, 0, len(integrations))
	for _, d := range integrations {
		cfg := IntegrationConfig{
			IntegrationID:       d.ID,
			SourceModule:        d.SourceModule,
			TargetModule:        d.TargetModule,
			Capability:          d.Capability,
			Enabled:             d.DefaultEnabled,
			Required:            d.Required,
			ConfigSchemaVersion: d.ConfigSchemaVersion,
			ConfigScope:         d.ConfigScope,
			ValidationStatus:    "valid",
		}
		if rec, ok := byID[d.ID]; ok {
			cfg.Enabled = rec.Enabled
			cfg.Required = rec.Required
			cfg.ConfigSchemaVersion = rec.ConfigSchemaVersion
			cfg.ConfigScope = rec.ConfigScope
			cfg.ValidationStatus = rec.ValidationStatus
			cfg.LastValidationError = rec.LastValidationError
			cfg.ChangedBy = rec.ChangedBy
			if !rec.ChangedAt.IsZero() {
				cfg.ChangedAt = rec.ChangedAt.UTC().Format(time.RFC3339)
			}
		}
		out = append(out, cfg)
	}
	return out, nil
}

// SetIntegrationEnabled validates and persists one integration switch.
func (s *Service) SetIntegrationEnabled(ctx context.Context, integrationID string, enabled bool, actor string) (IntegrationConfig, error) {
	if s == nil || s.db == nil {
		return IntegrationConfig{}, errors.New("database.not_initialized")
	}
	integrationID = CanonicalIntegrationID(integrationID)
	desc, ok := FindIntegration(integrationID)
	if !ok {
		return IntegrationConfig{}, &ValidationError{Key: ErrKeyInvalidIntegration, ModuleID: integrationID}
	}
	if desc.Required && !enabled {
		return IntegrationConfig{}, &ValidationError{Key: ErrKeyIntegrationRequired, ModuleID: desc.ID}
	}
	var states []ModuleStateRecord
	if err := s.db.WithContext(ctx).Find(&states).Error; err != nil {
		return IntegrationConfig{}, err
	}
	desired := make(map[string]DesiredState, len(states))
	for _, r := range states {
		desired[r.ModuleID] = DesiredState(r.DesiredState)
	}
	enabledModules := EnabledSet(desired)
	if enabled {
		if err := ValidateIntegration(desc, enabledModules); err != nil {
			return IntegrationConfig{}, err
		}
	}
	now := s.now()
	record := IntegrationRecord{
		IntegrationID:       desc.ID,
		Enabled:             enabled,
		Required:            desc.Required,
		ConfigSchemaVersion: desc.ConfigSchemaVersion,
		ConfigScope:         desc.ConfigScope,
		ValidationStatus:    "valid",
		ChangedBy:           actor,
		ChangedAt:           now,
		CreatedAt:           now,
		UpdatedAt:           now,
	}
	err := s.db.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "integration_id"}},
		DoUpdates: clause.AssignmentColumns([]string{"enabled", "required", "config_schema_version", "config_scope", "validation_status", "last_validation_error", "changed_by", "changed_at", "updated_at"}),
	}).Create(&record).Error
	if err != nil {
		return IntegrationConfig{}, err
	}
	return IntegrationConfig{
		IntegrationID:       desc.ID,
		SourceModule:        desc.SourceModule,
		TargetModule:        desc.TargetModule,
		Capability:          desc.Capability,
		Enabled:             enabled,
		Required:            desc.Required,
		ConfigSchemaVersion: desc.ConfigSchemaVersion,
		ConfigScope:         desc.ConfigScope,
		ValidationStatus:    "valid",
		ChangedBy:           actor,
		ChangedAt:           now.UTC().Format(time.RFC3339),
	}, nil
}

// DesiredStates returns persisted desired state and config version for every
// catalog module, defaulting missing rows to enabled/version 1.
func (s *Service) DesiredStates(ctx context.Context) (map[string]DesiredState, map[string]uint64, error) {
	out := make(map[string]DesiredState, len(catalog))
	versions := make(map[string]uint64, len(catalog))
	for _, d := range catalog {
		out[d.ID] = DesiredEnabled
		versions[d.ID] = 1
	}
	if s == nil || s.db == nil {
		return out, versions, nil
	}
	var records []ModuleStateRecord
	if err := s.db.WithContext(ctx).Find(&records).Error; err != nil {
		return nil, nil, err
	}
	for _, r := range records {
		moduleID := CanonicalModuleID(r.ModuleID)
		if _, ok := FindModule(moduleID); !ok {
			continue
		}
		out[moduleID] = DesiredState(r.DesiredState)
		if r.ConfigVersion > 0 {
			versions[moduleID] = r.ConfigVersion
		}
	}
	return out, versions, nil
}

// IntegrationSwitches returns effective switches keyed by integration ID.
func (s *Service) IntegrationSwitches(ctx context.Context) (map[string]bool, error) {
	out := make(map[string]bool, len(integrations))
	if s == nil || s.db == nil {
		for _, d := range integrations {
			out[d.ID] = d.DefaultEnabled
		}
		return out, nil
	}
	items, err := s.ListIntegrations(ctx)
	if err != nil {
		return nil, err
	}
	for _, item := range items {
		out[item.IntegrationID] = item.Enabled
	}
	return out, nil
}

// IntegrationEnabled reports the effective switch for an integration ID using
// persisted configuration with compiled defaults.
func (s *Service) IntegrationEnabled(ctx context.Context, integrationID string) (bool, error) {
	integrationID = CanonicalIntegrationID(integrationID)
	desc, ok := FindIntegration(integrationID)
	if !ok {
		return false, &ValidationError{Key: ErrKeyInvalidIntegration, ModuleID: integrationID}
	}
	if s == nil || s.db == nil {
		return desc.DefaultEnabled, nil
	}
	var record IntegrationRecord
	err := s.db.WithContext(ctx).Where("integration_id = ?", integrationID).First(&record).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return desc.DefaultEnabled, nil
	}
	if err != nil {
		return false, err
	}
	return record.Enabled, nil
}
