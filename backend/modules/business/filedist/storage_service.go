package filedist

import (
	"bytes"
	"context"
	"crypto/md5" // #nosec G501 -- MD5 is a non-security integrity fingerprint here; SHA-256 is computed alongside it.
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/security/ssrf"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gorm.io/datatypes"
	"gorm.io/gorm"
)

const (
	maxFileDistPageSize = 200
	errStorageFullFmt   = "storage_full: used %d, max %d"
)

var storageSecretFields = []string{"secretAccessKey", "accessKeySecret"}

// StorageService manages file storage locations.
type StorageService struct {
	db              *gorm.DB
	defaultBasePath string
	tenantCtx       *tenant.Context
	ssrfValidator   *ssrf.Validator
}

// WithTenantContext binds the request tenant to a shallow service clone.
func (s *StorageService) WithTenantContext(ctx *tenant.Context) *StorageService {
	clone := *s
	clone.tenantCtx = ctx
	return &clone
}

func (s *StorageService) tenantScoped(db *gorm.DB) *gorm.DB {
	if s.tenantCtx == nil {
		return db
	}
	return db.Scopes(tenant.WithTenantScope(s.tenantCtx))
}

// NewStorageService creates a new StorageService.
func NewStorageService(db *gorm.DB) *StorageService {
	return &StorageService{db: db}
}

// NewStorageServiceWithBasePath creates a storage service with a configured
// local root used when the caller omits a base path.
func NewStorageServiceWithBasePath(db *gorm.DB, basePath string) *StorageService {
	return &StorageService{db: db, defaultBasePath: basePath}
}

// Migrate creates or updates database schema.
func (s *StorageService) Migrate() error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	if err := s.db.AutoMigrate(&FileStorage{}, &FileRecord{}); err != nil {
		return err
	}
	return s.encryptStoredConfigs()
}

// normalizeLocalStoragePath rejects parent-directory segments in an
// admin-supplied local storage root before filepath.Clean would silently
// resolve them, so a record path cannot escape the configured root.
func normalizeLocalStoragePath(basePath string) (string, error) {
	trimmed := strings.TrimSpace(basePath)
	if trimmed == "" {
		return "", errors.New("storage.base_path_required")
	}
	for _, segment := range strings.FieldsFunc(trimmed, func(r rune) bool { return r == '/' || r == os.PathSeparator }) {
		if segment == ".." {
			return "", errors.New("storage.base_path_invalid")
		}
	}
	return filepath.Clean(trimmed), nil
}

// CreateStorage adds a new storage location.
func (s *StorageService) CreateStorage(dto StorageDTO, createdBy string) (*StorageResponse, error) {
	if dto.Type == storageTypeLocal {
		if strings.TrimSpace(dto.BasePath) == "" {
			dto.BasePath = s.defaultBasePath
		}
		basePath, err := normalizeLocalStoragePath(dto.BasePath)
		if err != nil {
			return nil, err
		}
		dto.BasePath = basePath
	}
	// If marking as default, clear other defaults inside this tenant only.
	if dto.IsDefault {
		_ = s.tenantScoped(s.db.Model(&FileStorage{})).Where("is_default = ?", true).Update("is_default", false).Error
	}

	protectedConfig, err := secrets.EncryptConfigFields(dto.Config, storageSecretFields...)
	if err != nil {
		return nil, err
	}
	configJSON, err := json.Marshal(protectedConfig)
	if err != nil {
		return nil, err
	}

	record := &FileStorage{
		TenantID:  tenant.OwnerTenantID(s.tenantCtx),
		Name:      dto.Name,
		Type:      dto.Type,
		BasePath:  dto.BasePath,
		Config:    datatypes.JSON(configJSON),
		MaxSize:   dto.MaxSize,
		IsDefault: dto.IsDefault,
		Status:    "active",
		CreatedBy: createdBy,
	}

	if record.MaxSize == 0 {
		record.MaxSize = 10737418240 // 10GB default
	}

	// Create base directory for local storage
	if dto.Type == storageTypeLocal {
		// codeql go/path-injection: this is a false positive: the base path is
		// the configuration of a storage location, reachable only through the
		// permission-gated storage CRUD API, and normalizeLocalStoragePath
		// rejects traversal segments.
		if err := os.MkdirAll(dto.BasePath, 0750); err != nil {
			return nil, fmt.Errorf("create_directory_failed: %w", err)
		}
	}

	if err := s.db.Create(record).Error; err != nil {
		return nil, err
	}

	return s.toStorageResponse(record), nil
}

// EnsureDefaultStorage creates a local default storage for a fresh database.
// Existing deployments are left untouched.
func (s *StorageService) EnsureDefaultStorage(createdBy string) error {
	if s.db == nil {
		return errors.New("database.not_initialized")
	}
	var count int64
	if err := s.db.Model(&FileStorage{}).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	basePath := s.defaultBasePath
	if strings.TrimSpace(basePath) == "" {
		basePath = "./uploads"
	}
	_, err := s.CreateStorage(StorageDTO{
		Name:      "local-default",
		Type:      storageTypeLocal,
		BasePath:  basePath,
		IsDefault: true,
	}, createdBy)
	return err
}

// ListStorages returns all storage locations.
func (s *StorageService) ListStorages() (*StorageListResponse, error) {
	var records []FileStorage
	if err := s.tenantScoped(s.db).Order("is_default DESC, created_at DESC").Find(&records).Error; err != nil {
		return nil, err
	}

	items := make([]StorageResponse, len(records))
	for i, r := range records {
		items[i] = *s.toStorageResponse(&r)
	}

	return &StorageListResponse{
		Items: items,
		Total: int64(len(items)),
	}, nil
}

// GetStorageByID retrieves a storage by ID.
func (s *StorageService) GetStorageByID(id uint64) (*StorageResponse, error) {
	var record FileStorage
	if err := s.tenantScoped(s.db).First(&record, id).Error; err != nil {
		return nil, err
	}
	return s.toStorageResponse(&record), nil
}

// UpdateStorage modifies an existing storage.
func (s *StorageService) UpdateStorage(id uint64, dto StorageDTO) error {
	var record FileStorage
	if err := s.tenantScoped(s.db).First(&record, id).Error; err != nil {
		return err
	}
	var existingConfig map[string]interface{}
	if err := json.Unmarshal(record.Config, &existingConfig); err != nil {
		return err
	}
	config := secrets.PreserveStoredFields(dto.Config, existingConfig, storageSecretFields...)
	protectedConfig, err := secrets.EncryptConfigFields(config, storageSecretFields...)
	if err != nil {
		return err
	}
	configJSON, err := json.Marshal(protectedConfig)
	if err != nil {
		return err
	}

	if dto.Type == storageTypeLocal {
		basePath, err := normalizeLocalStoragePath(dto.BasePath)
		if err != nil {
			return err
		}
		dto.BasePath = basePath
	}

	updates := map[string]interface{}{
		"name":      dto.Name,
		"type":      dto.Type,
		"base_path": dto.BasePath,
		"config":    configJSON,
		"max_size":  dto.MaxSize,
	}

	if dto.IsDefault {
		_ = s.tenantScoped(s.db.Model(&FileStorage{})).Where("is_default = ? AND id != ?", true, id).Update("is_default", false).Error
		updates["is_default"] = true
	}

	return s.tenantScoped(s.db.Model(&FileStorage{})).Where("id = ?", id).Updates(updates).Error // NOSONAR gosecurity:S3649 - map keys are literals and every value is a bound parameter
}

// DeleteStorage removes a storage location.
func (s *StorageService) DeleteStorage(id uint64) error {
	// Check if there are files in this storage
	var count int64
	if err := s.tenantScoped(s.db.Model(&FileRecord{})).Where("storage_id = ?", id).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return fmt.Errorf("storage_has_files: %d files exist", count)
	}

	var storage FileStorage
	if err := s.tenantScoped(s.db).First(&storage, id).Error; err != nil {
		return err
	}
	return s.db.Delete(&FileStorage{}, id).Error
}

// resolveWithinRoot joins rel to a storage root and proves the result stays inside that root.
// Every filesystem operation in this module goes through it, so a stored record path or a
// caller-supplied name cannot reach a file outside the configured storage location.
func resolveWithinRoot(root, rel string) (string, error) {
	base, err := normalizeLocalStoragePath(root)
	if err != nil {
		return "", err
	}
	target := filepath.Clean(filepath.Join(base, filepath.FromSlash(rel)))
	if target != base && !strings.HasPrefix(target, base+string(filepath.Separator)) {
		return "", errors.New("storage.path_escapes_base_path")
	}
	return target, nil
}

// sanitizeUploadFileName reduces an uploaded name to a single safe path element. Multipart
// file names are attacker-controlled, so directory parts, traversal segments, empty results and
// control characters are rejected instead of being joined into a stored path.
func sanitizeUploadFileName(name string) (string, error) {
	cleaned := strings.TrimSpace(name)
	if cleaned == "" {
		return "", errors.New("file.name_required")
	}
	// Multipart file names are attacker-controlled, and browser-supplied Windows paths arrive with
	// backslashes even when this process runs on Linux. Treat both separators as directory parts
	// before taking the final element, otherwise a stored name could keep path structure on Linux.
	cleaned = filepath.Base(filepath.FromSlash(strings.ReplaceAll(cleaned, `\`, "/")))
	if cleaned == "." || cleaned == ".." || cleaned == string(filepath.Separator) || strings.Contains(cleaned, "..") {
		return "", errors.New("file.name_invalid")
	}
	if strings.ContainsAny(cleaned, "\r\n\x00") || filepath.Base(cleaned) != cleaned {
		return "", errors.New("file.name_invalid")
	}
	return cleaned, nil
}

// sanitizeDiskFileName turns a logical upload filename into a cross-platform
// safe filename component for local disk storage (Windows forbids `"`, `:`,
// `*`, `?`, `<`, `>`, `|`, control chars, and trailing dots/spaces). The
// original sanitized name is preserved in DB metadata for Content-Disposition.
func sanitizeDiskFileName(name string) string {
	var b strings.Builder
	b.Grow(len(name))
	for _, r := range name {
		switch {
		case r < 0x20 || r == 0x7f:
			b.WriteByte('_')
		case strings.ContainsRune(`"*:<>?\/|;`, r):
			b.WriteByte('_')
		default:
			b.WriteRune(r)
		}
	}
	diskName := strings.TrimRight(strings.TrimSpace(b.String()), ". ")
	if diskName == "" || diskName == "." || diskName == ".." {
		return "file"
	}
	return diskName
}

type uploadedPayload struct {
	relativePath string
	written      int64
	md5sum       string
	sha256sum    string
	cleanupFn    func()
}

func checkStorageCapacity(storage *FileStorage, size int64) (int64, error) {
	if storage.MaxSize <= 0 {
		return 0, nil
	}
	remaining := storage.MaxSize - storage.UsedSize
	if remaining <= 0 || (size > 0 && size > remaining) {
		return 0, fmt.Errorf(errStorageFullFmt, storage.UsedSize, storage.MaxSize)
	}
	return remaining, nil
}

func generateUploadRelativePath(safeName string, now time.Time) string {
	randSuffix := make([]byte, 8)
	var suffix string
	if _, err := rand.Read(randSuffix); err == nil {
		suffix = hex.EncodeToString(randSuffix)
	} else {
		suffix = fmt.Sprintf("%d", now.UnixNano())
	}
	diskName := sanitizeDiskFileName(safeName)
	return filepath.Join(
		now.Format("2006/01/02"),
		fmt.Sprintf("%d-%s-%s", now.Unix(), suffix, diskName),
	)
}

func (s *StorageService) storeObjectPayload(storage *FileStorage, relativePath string, reader io.Reader, remaining int64) (*uploadedPayload, error) {
	slashPath := filepath.ToSlash(relativePath)
	client, clientErr := buildObjectStorageClient(storage, s.ssrfValidator)
	if clientErr != nil {
		return nil, clientErr
	}
	var buf bytes.Buffer
	md5Hash := md5.New() // #nosec G401 -- MD5 is kept as a non-security integrity fingerprint; SHA-256 accompanies it.
	sha256Hash := sha256.New()
	src := reader
	if storage.MaxSize > 0 {
		src = io.LimitReader(reader, remaining+1)
	}
	n, copyErr := io.Copy(io.MultiWriter(&buf, md5Hash, sha256Hash), src)
	if copyErr != nil {
		return nil, fmt.Errorf("write_file_failed: %w", copyErr)
	}
	if storage.MaxSize > 0 && n > remaining {
		return nil, fmt.Errorf(errStorageFullFmt, storage.UsedSize, storage.MaxSize)
	}
	objKey := objectStorageKey(storage.BasePath, slashPath)
	putCtx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	if putErr := client.PutObject(putCtx, objKey, buf.Bytes(), "application/octet-stream"); putErr != nil {
		return nil, putErr
	}
	return &uploadedPayload{
		relativePath: slashPath,
		written:      n,
		md5sum:       hex.EncodeToString(md5Hash.Sum(nil)),
		sha256sum:    hex.EncodeToString(sha256Hash.Sum(nil)),
		cleanupFn: func() {
			delCtx, delCancel := context.WithTimeout(context.Background(), 15*time.Second)
			defer delCancel()
			_ = client.DeleteObject(delCtx, objKey)
		},
	}, nil
}

func storeLocalPayload(storage *FileStorage, relativePath string, reader io.Reader, remaining int64) (*uploadedPayload, error) {
	fullPath, pathErr := resolveWithinRoot(storage.BasePath, relativePath)
	if pathErr != nil {
		return nil, pathErr
	}
	if mkErr := os.MkdirAll(filepath.Dir(fullPath), 0750); mkErr != nil {
		return nil, fmt.Errorf("create_directory_failed: %w", mkErr)
	}
	file, createErr := os.Create(fullPath) // #nosec G304 -- fullPath is resolveWithinRoot(output of sanitizeUploadFileName), proven to stay inside the storage root.
	if createErr != nil {
		return nil, fmt.Errorf("create_file_failed: %w", createErr)
	}
	md5Hash := md5.New() // #nosec G401 -- MD5 is kept as a non-security integrity fingerprint; SHA-256 accompanies it.
	sha256Hash := sha256.New()
	src := reader
	if storage.MaxSize > 0 {
		src = io.LimitReader(reader, remaining+1)
	}
	n, copyErr := io.Copy(io.MultiWriter(file, md5Hash, sha256Hash), src)
	if copyErr != nil {
		_ = file.Close()
		_ = os.Remove(fullPath)
		return nil, fmt.Errorf("write_file_failed: %w", copyErr)
	}
	if storage.MaxSize > 0 && n > remaining {
		_ = file.Close()
		_ = os.Remove(fullPath)
		return nil, fmt.Errorf(errStorageFullFmt, storage.UsedSize, storage.MaxSize)
	}
	if closeErr := file.Close(); closeErr != nil {
		_ = os.Remove(fullPath)
		return nil, fmt.Errorf("close_file_failed: %w", closeErr)
	}
	return &uploadedPayload{
		relativePath: relativePath,
		written:      n,
		md5sum:       hex.EncodeToString(md5Hash.Sum(nil)),
		sha256sum:    hex.EncodeToString(sha256Hash.Sum(nil)),
		cleanupFn:    func() { _ = os.Remove(fullPath) },
	}, nil
}

// UploadFile stores a file and creates a record.
func (s *StorageService) UploadFile(storageID uint64, fileName string, reader io.Reader, size int64, uploadedBy string, owners ...*common.DataScopeReq) (*FileRecordResponse, error) {
	// Get storage
	var storage FileStorage
	if err := s.tenantScoped(s.db).First(&storage, storageID).Error; err != nil {
		return nil, fmt.Errorf("storage.not_found: %w", err)
	}

	// Check storage capacity
	remaining, err := checkStorageCapacity(&storage, size)
	if err != nil {
		return nil, err
	}

	// Generate unique path. The caller-supplied name is reduced to a single safe path
	// element and the joined result is proven to stay inside the storage root.
	safeName, err := sanitizeUploadFileName(fileName)
	if err != nil {
		return nil, err
	}
	relativePath := generateUploadRelativePath(safeName, time.Now())

	var payload *uploadedPayload
	if isObjectStorageType(storage.Type) {
		payload, err = s.storeObjectPayload(&storage, relativePath, reader, remaining)
	} else {
		payload, err = storeLocalPayload(&storage, relativePath, reader, remaining)
	}
	if err != nil {
		return nil, err
	}

	// Create file record
	record := &FileRecord{
		TenantID:   tenant.OwnerTenantID(s.tenantCtx),
		StorageID:  storageID,
		Name:       safeName,
		Path:       payload.relativePath,
		Size:       payload.written,
		MD5:        payload.md5sum,
		SHA256:     payload.sha256sum,
		UploadedBy: uploadedBy,
		UploadedAt: time.Now(),
	}
	if len(owners) == 1 && owners[0] != nil {
		record.OwnerID, record.DeptID = owners[0].UserID, owners[0].DeptID
	}

	if err := s.db.Create(record).Error; err != nil {
		payload.cleanupFn()
		return nil, err
	}

	// Update storage statistics
	_ = s.db.Model(&storage).Updates(map[string]interface{}{
		"used_size":  gorm.Expr("used_size + ?", payload.written),
		"file_count": gorm.Expr("file_count + 1"),
	}).Error

	return s.toFileRecordResponse(record, &storage), nil
}

// ListFiles returns files with filtering.
func (s *StorageService) ListFiles(query FileRecordListQuery, scopes ...*common.DataScopeReq) (*FileRecordListResponse, error) {
	db := scopedQuery(s.tenantScoped(s.db.Model(&FileRecord{})), scopesOf(scopes), applyFileScope)

	if query.StorageID > 0 {
		db = db.Where("storage_id = ?", query.StorageID)
	}
	if query.Keyword != "" {
		db = db.Where("name LIKE ?", "%"+query.Keyword+"%")
	}
	if query.Tag != "" {
		encodedTag, err := json.Marshal(query.Tag)
		if err != nil {
			return nil, err
		}
		db = db.Where("JSON_CONTAINS(tags, ?)", string(encodedTag))
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, err
	}

	if query.Page <= 0 {
		query.Page = 1
	}
	if query.PageSize <= 0 {
		query.PageSize = 20
	}
	if query.PageSize > maxFileDistPageSize {
		query.PageSize = maxFileDistPageSize
	}

	var records []FileRecord
	offset := (query.Page - 1) * query.PageSize
	if err := db.Order("uploaded_at DESC").Offset(offset).Limit(query.PageSize).Find(&records).Error; err != nil {
		return nil, err
	}

	// Load storage names
	storageMap := make(map[uint64]*FileStorage)
	for _, r := range records {
		if _, exists := storageMap[r.StorageID]; !exists {
			var storage FileStorage
			if err := s.tenantScoped(s.db).First(&storage, r.StorageID).Error; err == nil {
				storageMap[r.StorageID] = &storage
			}
		}
	}

	items := make([]FileRecordResponse, len(records))
	for i, r := range records {
		items[i] = *s.toFileRecordResponse(&r, storageMap[r.StorageID])
	}

	return &FileRecordListResponse{
		Items:    items,
		Total:    total,
		Page:     query.Page,
		PageSize: query.PageSize,
	}, nil
}

// GetFileByID retrieves a file record by ID.
func (s *StorageService) GetFileByID(id uint64, scopes ...*common.DataScopeReq) (*FileRecordResponse, error) {
	var record FileRecord
	if err := scopedQuery(s.tenantScoped(s.db), scopesOf(scopes), applyFileScope).First(&record, id).Error; err != nil { // NOSONAR gosecurity:S3649 - primary-key lookup through a bound parameter
		return nil, err
	}

	var storage FileStorage
	_ = s.tenantScoped(s.db).First(&storage, record.StorageID).Error

	return s.toFileRecordResponse(&record, &storage), nil
}

// DeleteFile removes a file record and physical file.
func (s *StorageService) DeleteFile(id uint64, scopes ...*common.DataScopeReq) error {
	var record FileRecord
	if err := scopedQuery(s.tenantScoped(s.db), scopesOf(scopes), applyFileScope).First(&record, id).Error; err != nil {
		return err
	}

	var storage FileStorage
	if err := s.tenantScoped(s.db).First(&storage, record.StorageID).Error; err != nil {
		return err
	}

	// Delete physical object/file.
	if isObjectStorageType(storage.Type) {
		client, clientErr := buildObjectStorageClient(&storage, s.ssrfValidator)
		if clientErr != nil {
			return clientErr
		}
		delCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		if err := client.DeleteObject(delCtx, objectStorageKey(storage.BasePath, record.Path)); err != nil {
			return err
		}
	} else {
		// A stored path that no longer resolves inside its storage root is
		// refused instead of being removed, so a tampered or migrated record cannot delete files
		// outside the storage location.
		fullPath, err := resolveWithinRoot(storage.BasePath, record.Path)
		if err != nil {
			return err
		}
		_ = os.Remove(fullPath)
	}

	// Delete record
	if err := s.db.Delete(&record).Error; err != nil {
		return err
	}

	// Update storage statistics
	_ = s.db.Model(&storage).Updates(map[string]interface{}{
		"used_size":  gorm.Expr("used_size - ?", record.Size),
		"file_count": gorm.Expr("file_count - 1"),
	}).Error

	return nil
}

// GetFilePath returns the full path to a file.
func (s *StorageService) GetFilePath(id uint64, scopes ...*common.DataScopeReq) (string, error) {
	return s.getFilePathContext(context.Background(), id, scopes...)
}

func (s *StorageService) getFilePathContext(ctx context.Context, id uint64, scopes ...*common.DataScopeReq) (string, error) {
	recordDB := scopedQuery(s.tenantScoped(s.db.WithContext(ctx)), scopesOf(scopes), applyFileScope)
	var record FileRecord
	if err := recordDB.First(&record, id).Error; err != nil {
		return "", err
	}

	var storage FileStorage
	if err := s.tenantScoped(s.db.WithContext(ctx)).First(&storage, record.StorageID).Error; err != nil {
		return "", err
	}

	return resolveWithinRoot(storage.BasePath, record.Path)
}

// OpenFileStream opens a stored file for streaming downloads from either local disk or S3/MinIO/OSS.
func (s *StorageService) OpenFileStream(ctx context.Context, id uint64, scopes ...*common.DataScopeReq) (io.ReadCloser, error) {
	recordDB := scopedQuery(s.tenantScoped(s.db.WithContext(ctx)), scopesOf(scopes), applyFileScope)
	var record FileRecord
	if err := recordDB.First(&record, id).Error; err != nil {
		return nil, err
	}
	var storage FileStorage
	if err := s.tenantScoped(s.db.WithContext(ctx)).First(&storage, record.StorageID).Error; err != nil {
		return nil, err
	}
	if isObjectStorageType(storage.Type) {
		client, err := buildObjectStorageClient(&storage, s.ssrfValidator)
		if err != nil {
			return nil, err
		}
		return client.GetObject(ctx, objectStorageKey(storage.BasePath, record.Path))
	}
	fullPath, err := resolveWithinRoot(storage.BasePath, record.Path)
	if err != nil {
		return nil, err
	}
	return os.Open(fullPath) // #nosec G304 -- fullPath is proven inside storage root by resolveWithinRoot.
}

func noopTransferCleanup() {
	// Intentionally no-op when no temporary local transfer file was created.
}

// MaterializeFileForTransfer returns a readable local file path for SFTP transfer,
// downloading object-storage files into a temporary file cleaned up by cleanup().
func (s *StorageService) MaterializeFileForTransfer(ctx context.Context, id uint64, scopes ...*common.DataScopeReq) (string, func(), error) {
	recordDB := scopedQuery(s.tenantScoped(s.db.WithContext(ctx)), scopesOf(scopes), applyFileScope)
	var record FileRecord
	if err := recordDB.First(&record, id).Error; err != nil {
		return "", noopTransferCleanup, err
	}
	var storage FileStorage
	if err := s.tenantScoped(s.db.WithContext(ctx)).First(&storage, record.StorageID).Error; err != nil {
		return "", noopTransferCleanup, err
	}
	if !isObjectStorageType(storage.Type) {
		p, err := resolveWithinRoot(storage.BasePath, record.Path)
		return p, noopTransferCleanup, err
	}
	client, err := buildObjectStorageClient(&storage, s.ssrfValidator)
	if err != nil {
		return "", noopTransferCleanup, err
	}
	stream, err := client.GetObject(ctx, objectStorageKey(storage.BasePath, record.Path))
	if err != nil {
		return "", noopTransferCleanup, err
	}
	defer func() { _ = stream.Close() }()
	tmp, err := os.CreateTemp("", "pantheon-s3-transfer-*")
	if err != nil {
		return "", noopTransferCleanup, err
	}
	tmpPath := tmp.Name()
	if _, err := io.Copy(tmp, stream); err != nil {
		_ = tmp.Close()
		_ = os.Remove(tmpPath)
		return "", noopTransferCleanup, err
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return "", noopTransferCleanup, err
	}
	return tmpPath, func() { _ = os.Remove(tmpPath) }, nil
}

func (s *StorageService) toStorageResponse(r *FileStorage) *StorageResponse {
	var config map[string]interface{}
	_ = json.Unmarshal(r.Config, &config)
	config = secrets.RedactConfigFields(config, storageSecretFields...)

	return &StorageResponse{
		ID:        r.ID,
		Name:      r.Name,
		Type:      r.Type,
		BasePath:  r.BasePath,
		Config:    config,
		MaxSize:   r.MaxSize,
		UsedSize:  r.UsedSize,
		FileCount: r.FileCount,
		IsDefault: r.IsDefault,
		Status:    r.Status,
		CreatedAt: r.CreatedAt,
		CreatedBy: r.CreatedBy,
	}
}

func (s *StorageService) encryptStoredConfigs() error {
	var records []FileStorage
	if err := s.db.Find(&records).Error; err != nil {
		return err
	}
	for i := range records {
		var config map[string]interface{}
		if err := json.Unmarshal(records[i].Config, &config); err != nil {
			return err
		}
		protected, err := secrets.EncryptConfigFields(config, storageSecretFields...)
		if err != nil {
			return err
		}
		encoded, err := json.Marshal(protected)
		if err != nil {
			return err
		}
		if err := s.db.Model(&FileStorage{}).Where("id = ?", records[i].ID).Update("config", encoded).Error; err != nil {
			return err
		}
	}
	return nil
}

func (s *StorageService) toFileRecordResponse(r *FileRecord, storage *FileStorage) *FileRecordResponse {
	var tags []string
	_ = json.Unmarshal(r.Tags, &tags)

	resp := &FileRecordResponse{
		ID:          r.ID,
		StorageID:   r.StorageID,
		Name:        r.Name,
		Path:        r.Path,
		Size:        r.Size,
		MD5:         r.MD5,
		SHA256:      r.SHA256,
		ContentType: r.ContentType,
		Tags:        tags,
		Description: r.Description,
		UploadedBy:  r.UploadedBy,
		UploadedAt:  r.UploadedAt,
		FileName:    r.Name,
		DisplayName: r.Name,
		FilePath:    r.Path,
		FileSize:    r.Size,
		Status:      "active",
		CreatedBy:   r.UploadedBy,
	}

	if storage != nil {
		resp.StorageName = storage.Name
		resp.StorageType = storage.Type
	}

	return resp
}
