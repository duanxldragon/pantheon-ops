package label

import (
	"encoding/json"
	"errors"
	"strings"
	"time"

	cmdbgroup "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/group"
	cmdbhost "github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/datatypes"
	"gorm.io/gorm"
)

var (
	// ErrLabelSchemaKeyExists is returned when a label key already exists.
	ErrLabelSchemaKeyExists = errors.New("business.cmdb.label.keyExists")
	// ErrLabelSchemaNotFound is returned when a label schema cannot be found.
	ErrLabelSchemaNotFound = errors.New("business.cmdb.label.notFound")
	// ErrLabelSchemaInvalid is returned when a label schema configuration is invalid.
	ErrLabelSchemaInvalid = errors.New("business.cmdb.label.invalid")
	// ErrLabelSchemaInUse is returned when a label schema is still referenced.
	ErrLabelSchemaInUse = errors.New("business.cmdb.label.inUse")
)

type LabelService struct {
	tenant.Scoper
	db *gorm.DB
}

func NewLabelService(db *gorm.DB) *LabelService {
	return &LabelService{db: db}
}

// WithTenantContext binds the request tenant to a shallow clone. The receiver
// is shared by every request, so the context is never set on it directly.
func (s *LabelService) WithTenantContext(ctx *tenant.Context) *LabelService {
	clone := *s
	clone.Scoper = tenant.Scoper{TenantCtx: ctx}
	return &clone
}

func (s *LabelService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	if err := s.db.AutoMigrate(&LabelSchema{}); err != nil {
		return err
	}
	return s.db.Model(&LabelSchema{}).
		Where("category IS NULL OR TRIM(category) = ''").
		Update("category", "base").Error
}

func (s *LabelService) List(query LabelSchemaQuery) (*LabelSchemaListResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	db := s.Scoped(s.db.Model(&LabelSchema{}))
	if strings.TrimSpace(query.Keyword) != "" {
		like := "%" + strings.TrimSpace(query.Keyword) + "%"
		db = db.Where(
			"`key` LIKE ? OR name LIKE ? OR category LIKE ? OR description LIKE ?",
			like,
			like,
			like,
			like,
		)
	}
	if strings.TrimSpace(query.Status) != "" {
		db = db.Where("status = ?", strings.TrimSpace(query.Status))
	}
	if strings.TrimSpace(query.Category) != "" {
		db = db.Where("category = ?", strings.TrimSpace(query.Category))
	}
	page := query.Page
	if page <= 0 {
		page = 1
	}
	pageSize := query.PageSize
	if pageSize <= 0 {
		pageSize = 10
	}
	if pageSize > 100 {
		pageSize = 100
	}
	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}
	var rows []LabelSchema
	if err := db.Order("category ASC, id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&rows).Error; err != nil {
		return nil, err
	}
	resp := make([]LabelSchemaResponse, len(rows))
	for i := range rows {
		resp[i] = toResponse(&rows[i])
	}
	return &LabelSchemaListResponse{
		Items:    resp,
		Total:    total,
		Page:     page,
		PageSize: pageSize,
	}, nil
}

func (s *LabelService) ListOptions(query LabelSchemaQuery) ([]LabelSchemaResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	db := s.Scoped(s.db.Model(&LabelSchema{}))
	if strings.TrimSpace(query.Status) != "" {
		db = db.Where("status = ?", strings.TrimSpace(query.Status))
	}
	if strings.TrimSpace(query.Category) != "" {
		db = db.Where("category = ?", strings.TrimSpace(query.Category))
	}
	var rows []LabelSchema
	if err := db.Order("category ASC, id DESC").Find(&rows).Error; err != nil {
		return nil, err
	}
	resp := make([]LabelSchemaResponse, len(rows))
	for i := range rows {
		resp[i] = toResponse(&rows[i])
	}
	return resp, nil
}

func (s *LabelService) Create(req CreateLabelSchemaRequest) (*LabelSchemaResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	key := strings.TrimSpace(req.Key)
	if key == "" {
		return nil, ErrLabelSchemaInvalid
	}
	if err := validateValueMode(req.ValueMode, req.DictCode); err != nil {
		return nil, err
	}
	var count int64
	if err := s.Scoped(s.db.Model(&LabelSchema{})).Where("`key` = ?", key).Count(&count).Error; err != nil {
		return nil, err
	}
	if count > 0 {
		return nil, ErrLabelSchemaKeyExists
	}
	status := normalizeStatus(req.Status)
	row := LabelSchema{
		TenantID:    s.TenantOwnerID(),
		Key:         key,
		Name:        strings.TrimSpace(req.Name),
		Category:    normalizeCategory(req.Category),
		ValueMode:   normalizeValueMode(req.ValueMode),
		DictCode:    strings.TrimSpace(req.DictCode),
		Options:     marshalOptions(normalizeOptions(req.Options)),
		Required:    req.Required,
		Status:      status,
		Description: strings.TrimSpace(req.Description),
	}
	if row.Name == "" {
		row.Name = key
	}
	if err := s.db.Create(&row).Error; err != nil {
		return nil, err
	}
	resp := toResponse(&row)
	return &resp, nil
}

func (s *LabelService) Update(id uint64, req UpdateLabelSchemaRequest) (*LabelSchemaResponse, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var row LabelSchema
	if err := s.Scoped(s.db).First(&row, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrLabelSchemaNotFound
		}
		return nil, err
	}
	nextMode := row.ValueMode
	nextDictCode := row.DictCode
	if req.ValueMode != nil {
		nextMode = *req.ValueMode
	}
	if req.DictCode != nil {
		nextDictCode = *req.DictCode
	}
	if err := validateValueMode(nextMode, nextDictCode); err != nil {
		return nil, err
	}
	updates := map[string]any{"updated_at": time.Now()}
	if req.Name != nil {
		updates["name"] = strings.TrimSpace(*req.Name)
	}
	if req.Category != nil {
		updates["category"] = normalizeCategory(*req.Category)
	}
	if req.ValueMode != nil {
		updates["value_mode"] = normalizeValueMode(*req.ValueMode)
	}
	if req.DictCode != nil {
		updates["dict_code"] = strings.TrimSpace(*req.DictCode)
	}
	if req.Options != nil {
		updates["options"] = marshalOptions(normalizeOptions(*req.Options))
	}
	if req.Required != nil {
		updates["required"] = *req.Required
	}
	if req.Status != nil {
		updates["status"] = normalizeStatus(*req.Status)
	}
	if req.Description != nil {
		updates["description"] = strings.TrimSpace(*req.Description)
	}
	if err := s.Scoped(s.db.Model(&row)).Updates(updates).Error; err != nil { // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
		return nil, err
	}
	if err := s.Scoped(s.db).First(&row, id).Error; err != nil {
		return nil, err
	}
	resp := toResponse(&row)
	return &resp, nil
}

func (s *LabelService) Delete(id uint64) error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	var row LabelSchema
	if err := s.Scoped(s.db).First(&row, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrLabelSchemaNotFound
		}
		return err
	}
	inUse, err := s.isLabelKeyInUse(row.Key)
	if err != nil {
		return err
	}
	if inUse {
		return ErrLabelSchemaInUse
	}
	return s.Scoped(s.db).Delete(&row).Error
}

func (s *LabelService) isLabelKeyInUse(key string) (bool, error) {
	hosts, err := s.loadHostsForLabelCheck()
	if err != nil {
		return false, err
	}
	if hostLabelsUseKey(hosts, key) {
		return true, nil
	}
	groups, err := s.loadGroupsForLabelCheck()
	if err != nil {
		return false, err
	}
	return groupConditionsUseKey(groups, key), nil
}

func (s *LabelService) loadHostsForLabelCheck() ([]cmdbhost.Host, error) {
	var hosts []cmdbhost.Host
	if err := s.Scoped(s.db.Model(&cmdbhost.Host{})).Find(&hosts).Error; err != nil {
		return nil, err
	}
	return hosts, nil
}

func (s *LabelService) loadGroupsForLabelCheck() ([]cmdbgroup.Group, error) {
	var groups []cmdbgroup.Group
	if err := s.Scoped(s.db.Model(&cmdbgroup.Group{})).Find(&groups).Error; err != nil {
		return nil, err
	}
	return groups, nil
}

func hostLabelsUseKey(hosts []cmdbhost.Host, key string) bool {
	for _, h := range hosts {
		var labels []struct {
			Key string `json:"key"`
			Val string `json:"val"`
		}
		if len(h.LabelValues) > 0 && json.Unmarshal(h.LabelValues, &labels) == nil {
			for _, label := range labels {
				if label.Key == key {
					return true
				}
			}
		}
	}
	return false
}

func groupConditionsUseKey(groups []cmdbgroup.Group, key string) bool {
	for _, g := range groups {
		var expr struct {
			Rules []struct {
				Key string `json:"key"`
			} `json:"rules"`
		}
		if len(g.Conditions) > 0 && json.Unmarshal(g.Conditions, &expr) == nil {
			for _, rule := range expr.Rules {
				if rule.Key == key {
					return true
				}
			}
		}
	}
	return false
}

func validateValueMode(mode, dictCode string) error {
	normalized := normalizeValueMode(mode)
	switch normalized {
	case "free", "enum", "dict":
	default:
		return ErrLabelSchemaInvalid
	}
	if normalized == "dict" && strings.TrimSpace(dictCode) == "" {
		return ErrLabelSchemaInvalid
	}
	return nil
}

func normalizeValueMode(mode string) string {
	normalized := strings.TrimSpace(mode)
	if normalized == "" {
		return "free"
	}
	return normalized
}

func normalizeCategory(category string) string {
	normalized := strings.TrimSpace(category)
	if normalized == "" {
		return "base"
	}
	return normalized
}

func normalizeStatus(status string) string {
	normalized := strings.TrimSpace(status)
	if normalized == "" {
		return "enabled"
	}
	return normalized
}

func normalizeOptions(options []string) []string {
	result := make([]string, 0, len(options))
	seen := make(map[string]struct{}, len(options))
	for _, option := range options {
		normalized := strings.TrimSpace(option)
		if normalized == "" {
			continue
		}
		if _, ok := seen[normalized]; ok {
			continue
		}
		seen[normalized] = struct{}{}
		result = append(result, normalized)
	}
	return result
}

func marshalOptions(options []string) datatypes.JSON {
	if len(options) == 0 {
		return datatypes.JSON([]byte("[]"))
	}
	payload, _ := json.Marshal(options)
	return datatypes.JSON(payload)
}

func unmarshalOptions(payload datatypes.JSON) []string {
	if len(payload) == 0 {
		return []string{}
	}
	var options []string
	if err := json.Unmarshal(payload, &options); err != nil {
		return []string{}
	}
	return normalizeOptions(options)
}

func toResponse(row *LabelSchema) LabelSchemaResponse {
	return LabelSchemaResponse{
		ID:          row.ID,
		Key:         row.Key,
		Name:        row.Name,
		Category:    normalizeCategory(row.Category),
		ValueMode:   row.ValueMode,
		DictCode:    row.DictCode,
		Options:     unmarshalOptions(row.Options),
		Required:    row.Required,
		Status:      row.Status,
		Description: row.Description,
		CreatedAt:   row.CreatedAt.Format(time.RFC3339),
		UpdatedAt:   row.UpdatedAt.Format(time.RFC3339),
	}
}
