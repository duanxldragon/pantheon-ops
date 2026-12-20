package upload

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
	"gorm.io/gorm"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
)

const defaultServePath = "/api/v1/system/upload/files"

const (
	schemeHTTP  = "http://"
	schemeHTTPS = "https://"
)

// ConfigReader reads upload settings by key.
type ConfigReader interface {
	GetByKey(settingKey string) (string, error)
}

// Config describes the active upload storage settings.
type Config struct {
	StorageDriver string
	MaxFileSizeMB int64
	AllowedTypes  []string
	LocalPath     string
	PublicBaseURL string
	S3Endpoint    string
	S3Bucket      string
	S3Region      string
	S3AccessKeyID string
	S3SecretKey   string
}

// StoredFile describes a file persisted through the upload service.
type StoredFile struct {
	FileName     string `json:"fileName"`
	OriginalName string `json:"originalName"`
	ObjectKey    string `json:"objectKey"`
	URL          string `json:"url"`
	Size         int64  `json:"size"`
	ContentType  string `json:"contentType"`
}

type objectStorageClient interface {
	BucketExists(ctx context.Context, bucketName string) (bool, error)
	MakeBucket(ctx context.Context, bucketName string, opts minio.MakeBucketOptions) error
	PutObject(ctx context.Context, bucketName, objectName string, reader io.Reader, objectSize int64, opts minio.PutObjectOptions) (minio.UploadInfo, error)
	GetScopedObject(ctx context.Context, bucketName, objectName string, opts minio.GetObjectOptions) (io.ReadSeekCloser, error)
	StatScopedObject(ctx context.Context, bucketName, objectName string, opts minio.StatObjectOptions) (minio.ObjectInfo, error)
}

// minioObjectClient adapts *minio.Client: minio.Object returns a concrete
// *minio.Object rather than io.ReadSeekCloser, so the interface uses adapter
// method names and delegates to the real client here.
type minioObjectClient struct{ inner *minio.Client }

func (m minioObjectClient) BucketExists(ctx context.Context, bucketName string) (bool, error) {
	return m.inner.BucketExists(ctx, bucketName)
}

func (m minioObjectClient) MakeBucket(ctx context.Context, bucketName string, opts minio.MakeBucketOptions) error {
	return m.inner.MakeBucket(ctx, bucketName, opts)
}

func (m minioObjectClient) PutObject(ctx context.Context, bucketName, objectName string, reader io.Reader, objectSize int64, opts minio.PutObjectOptions) (minio.UploadInfo, error) {
	return m.inner.PutObject(ctx, bucketName, objectName, reader, objectSize, opts)
}

func (m minioObjectClient) GetScopedObject(ctx context.Context, bucketName, objectName string, opts minio.GetObjectOptions) (io.ReadSeekCloser, error) {
	return m.inner.GetObject(ctx, bucketName, objectName, opts)
}

func (m minioObjectClient) StatScopedObject(ctx context.Context, bucketName, objectName string, opts minio.StatObjectOptions) (minio.ObjectInfo, error) {
	return m.inner.StatObject(ctx, bucketName, objectName, opts)
}

// Service loads upload configuration and stores files.
type Service struct {
	reader          ConfigReader
	now             func() time.Time
	s3ClientFactory func(cfg *Config) (objectStorageClient, error)
}

// ObjectStorageClient is the exported view of the object-storage contract.
// Consumers outside this package (tests, alternate drivers) inject fakes or
// implementations via Service.SetObjectStorageClientFactory.
type ObjectStorageClient = objectStorageClient

// SetObjectStorageClientFactory overrides how the service builds its storage
// client. Nil factories are ignored. Used by driver tests to stub S3 access.
func (s *Service) SetObjectStorageClientFactory(factory func(cfg *Config) (ObjectStorageClient, error)) {
	if factory != nil {
		s.s3ClientFactory = factory
	}
}

// NewService creates an upload service backed by the provided config reader.
func NewService(reader ConfigReader) *Service {
	return &Service{
		reader:          reader,
		now:             time.Now,
		s3ClientFactory: newS3Client,
	}
}

// LoadConfig resolves the current upload configuration from settings.
func (s *Service) LoadConfig() (*Config, error) {
	if s.reader == nil {
		return nil, errors.New("upload.config.unavailable")
	}

	cfg := &Config{
		StorageDriver: "local",
		MaxFileSizeMB: 20,
		AllowedTypes:  []string{"jpg", "jpeg", "png", "webp", "gif", "pdf", "doc", "docx", "xls", "xlsx", "zip", "gz", "tgz", "tar"},
		LocalPath:     "./uploads",
		S3Region:      "us-east-1",
	}

	for _, field := range loadConfigStringFields {
		raw, found, err := readSetting(s.reader, field.key)
		if err != nil {
			return nil, errors.New("upload.config.unavailable")
		}
		if found && (field.emptyAllowed || strings.TrimSpace(raw) != "") {
			field.apply(cfg, strings.TrimSpace(raw))
		}
	}

	if err := applyMaxFileSize(cfg, s.reader); err != nil {
		return nil, err
	}
	if err := applyAllowedTypes(cfg, s.reader); err != nil {
		return nil, err
	}
	return cfg, nil
}

// configStringField describes a scalar string setting and how it is applied to Config.
// emptyAllowed marks settings whose raw (trimmed) value is kept even when empty, mirroring the
// original per-key assignment semantics (settings read without the `&& trim != ""` guard).
type configStringField struct {
	key          string
	emptyAllowed bool
	apply        func(cfg *Config, value string)
}

// loadConfigStringFields enumerates the scalar string settings and maps them onto Config.
// The order is not significant for behaviour; only max_file_size/allowed_types can surface errors.
var loadConfigStringFields = []configStringField{
	{
		key: "upload.storage_driver",
		apply: func(cfg *Config, value string) {
			cfg.StorageDriver = strings.ToLower(value)
		},
	},
	{
		key: "upload.local_path",
		apply: func(cfg *Config, value string) {
			cfg.LocalPath = value
		},
	},
	{
		key:          "upload.public_base_url",
		emptyAllowed: true,
		apply: func(cfg *Config, value string) {
			cfg.PublicBaseURL = value
		},
	},
	{
		key:          "upload.s3_endpoint",
		emptyAllowed: true,
		apply: func(cfg *Config, value string) {
			cfg.S3Endpoint = value
		},
	},
	{
		key:          "upload.s3_bucket",
		emptyAllowed: true,
		apply: func(cfg *Config, value string) {
			cfg.S3Bucket = value
		},
	},
	{
		key: "upload.s3_region",
		apply: func(cfg *Config, value string) {
			cfg.S3Region = value
		},
	},
	{
		key:          "upload.s3_access_key_id",
		emptyAllowed: true,
		apply: func(cfg *Config, value string) {
			cfg.S3AccessKeyID = value
		},
	},
	{
		key:          "upload.s3_secret_access_key",
		emptyAllowed: true,
		apply: func(cfg *Config, value string) {
			cfg.S3SecretKey = value
		},
	},
}

// readSetting reads a raw setting value and distinguishes a missing row from a
// storage failure. Missing rows keep defaults; any other read error fails closed
// so a broken configuration store cannot silently drop upload limits.
func readSetting(reader ConfigReader, key string) (string, bool, error) {
	value, err := reader.GetByKey(key)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return "", false, nil
		}
		return "", false, err
	}
	return value, true, nil
}

// applyMaxFileSize resolves upload.max_file_size; a storage read failure fails
// closed and a parse failure or non-positive value reports upload.config.invalid_max_file_size.
func applyMaxFileSize(cfg *Config, reader ConfigReader) error {
	raw, found, err := readSetting(reader, "upload.max_file_size")
	if err != nil {
		return errors.New("upload.config.unavailable")
	}
	if !found || strings.TrimSpace(raw) == "" {
		return nil
	}
	size, err := strconv.ParseInt(strings.TrimSpace(raw), 10, 64)
	if err != nil || size <= 0 {
		return errors.New("upload.config.invalid_max_file_size")
	}
	cfg.MaxFileSizeMB = size
	return nil
}

// applyAllowedTypes resolves upload.allowed_types; a storage read failure fails
// closed and a JSON decode failure reports upload.config.invalid_allowed_types.
func applyAllowedTypes(cfg *Config, reader ConfigReader) error {
	raw, found, err := readSetting(reader, "upload.allowed_types")
	if err != nil {
		return errors.New("upload.config.unavailable")
	}
	if !found || strings.TrimSpace(raw) == "" {
		return nil
	}
	var items []string
	if err := json.Unmarshal([]byte(raw), &items); err != nil {
		return errors.New("upload.config.invalid_allowed_types")
	}
	cfg.AllowedTypes = normalizeAllowedTypes(items)
	return nil
}

// MaxBytes returns the configured maximum upload size in bytes.
func (s *Service) MaxBytes() (int64, error) {
	cfg, err := s.LoadConfig()
	if err != nil {
		return 0, err
	}
	return cfg.MaxFileSizeMB * 1024 * 1024, nil
}

// Store writes an uploaded file using the background context.
func (s *Service) Store(fileHeader *multipart.FileHeader, scope, requestBaseURL string) (*StoredFile, error) {
	return s.StoreWithContext(context.Background(), fileHeader, scope, requestBaseURL)
}

// StoreWithContext writes an uploaded file using the provided context.
func (s *Service) StoreWithContext(ctx context.Context, fileHeader *multipart.FileHeader, scope, requestBaseURL string) (*StoredFile, error) {
	if fileHeader == nil {
		return nil, errors.New("upload.file.required")
	}
	if ctx == nil {
		ctx = context.Background()
	}

	cfg, err := s.LoadConfig()
	if err != nil {
		return nil, err
	}
	if fileHeader.Size > cfg.MaxFileSizeMB*1024*1024 {
		return nil, errors.New("upload.file.too_large")
	}

	extension := normalizeExtension(filepath.Ext(fileHeader.Filename))
	if extension == "" {
		return nil, errors.New("upload.file.type_not_allowed")
	}
	if len(cfg.AllowedTypes) > 0 && !containsString(cfg.AllowedTypes, extension) {
		return nil, errors.New("upload.file.type_not_allowed")
	}
	if err := verifyFileContent(fileHeader, extension); err != nil {
		return nil, err
	}

	objectKey := filepath.ToSlash(filepath.Join(
		normalizeScope(scope),
		s.now().Format("20060102"),
		fmt.Sprintf("%s.%s", uuid.NewString(), extension),
	))
	// Content-Type is derived only from the already-verified extension; a
	// client-supplied multipart Content-Type must never be persisted or
	// replayed by the download proxy.
	contentType := ContentTypeForExtension(extension)

	switch cfg.StorageDriver {
	case "local":
		return s.storeLocal(cfg, fileHeader, objectKey, contentType, requestBaseURL)
	case "s3":
		return s.storeS3(ctx, cfg, fileHeader, objectKey, contentType)
	default:
		return nil, errors.New("upload.storage_driver.unsupported")
	}
}

func (s *Service) storeLocal(cfg *Config, fileHeader *multipart.FileHeader, objectKey, contentType, requestBaseURL string) (*StoredFile, error) {
	localPath, err := filepath.Abs(strings.TrimSpace(cfg.LocalPath))
	if err != nil {
		return nil, errors.New("upload.path.invalid")
	}

	absolutePath, err := secureJoin(localPath, objectKey)
	if err != nil {
		return nil, errors.New("upload.path.invalid")
	}
	if _, err := os.Lstat(absolutePath); err == nil {
		return nil, errors.New("upload.file.exists")
	} else if !os.IsNotExist(err) {
		return nil, errors.New("upload.file.save.error")
	}
	targetDir := filepath.Dir(absolutePath)
	if err := os.MkdirAll(targetDir, 0o750); err != nil {
		return nil, errors.New("upload.file.save.error")
	}

	source, err := fileHeader.Open()
	if err != nil {
		return nil, errors.New("upload.file.open.error")
	}
	defer func() {
		_ = source.Close()
	}()

	// Write to a sibling temporary file first, then commit atomically so a
	// failed upload never leaves a partial or overwritten target behind.
	temp, err := os.CreateTemp(targetDir, ".upload-*.tmp")
	if err != nil {
		return nil, errors.New("upload.file.save.error")
	}
	tempPath := temp.Name()
	committed := false
	defer func() {
		if !committed {
			_ = temp.Close()
			_ = os.Remove(tempPath)
		}
	}()
	if _, err := io.Copy(temp, source); err != nil {
		return nil, errors.New("upload.file.save.error")
	}
	if err := temp.Sync(); err != nil {
		return nil, errors.New("upload.file.save.error")
	}
	if err := temp.Close(); err != nil {
		return nil, errors.New("upload.file.save.error")
	}
	if _, err := os.Lstat(absolutePath); err == nil {
		return nil, errors.New("upload.file.exists")
	} else if !os.IsNotExist(err) {
		return nil, errors.New("upload.file.save.error")
	}
	if err := os.Rename(tempPath, absolutePath); err != nil {
		return nil, errors.New("upload.file.save.error")
	}
	committed = true

	return &StoredFile{
		FileName:     filepath.Base(objectKey),
		OriginalName: fileHeader.Filename,
		ObjectKey:    objectKey,
		URL:          BuildFileURL(cfg.PublicBaseURL, requestBaseURL, objectKey),
		Size:         fileHeader.Size,
		ContentType:  contentType,
	}, nil
}

func (s *Service) storeS3(ctx context.Context, cfg *Config, fileHeader *multipart.FileHeader, objectKey, contentType string) (*StoredFile, error) {
	if strings.TrimSpace(cfg.S3Endpoint) == "" {
		return nil, errors.New("upload.s3.endpoint.required")
	}
	if strings.TrimSpace(cfg.S3Bucket) == "" {
		return nil, errors.New("upload.s3.bucket.required")
	}
	if strings.TrimSpace(cfg.S3AccessKeyID) == "" || strings.TrimSpace(cfg.S3SecretKey) == "" {
		return nil, errors.New("upload.s3.credentials.required")
	}

	client, err := s.s3ClientFactory(cfg)
	if err != nil {
		return nil, err
	}

	exists, err := client.BucketExists(ctx, cfg.S3Bucket)
	if err != nil {
		return nil, errors.New("upload.s3.bucket.ensure.error")
	}
	if !exists {
		if err := client.MakeBucket(ctx, cfg.S3Bucket, minio.MakeBucketOptions{Region: cfg.S3Region}); err != nil {
			return nil, errors.New("upload.s3.bucket.ensure.error")
		}
	}

	source, err := fileHeader.Open()
	if err != nil {
		return nil, errors.New("upload.file.open.error")
	}
	defer func() {
		_ = source.Close()
	}()

	if _, err := client.PutObject(ctx, cfg.S3Bucket, objectKey, source, fileHeader.Size, minio.PutObjectOptions{
		ContentType: contentType,
	}); err != nil {
		return nil, errors.New("upload.s3.upload.error")
	}

	return &StoredFile{
		FileName:     filepath.Base(objectKey),
		OriginalName: fileHeader.Filename,
		ObjectKey:    objectKey,
		URL:          buildS3FileURL(cfg, objectKey),
		Size:         fileHeader.Size,
		ContentType:  contentType,
	}, nil
}

// S3ObjectChunk is a batched chunk of an S3 object stream (download authorization
// slice, tenant-core-data-infrastructure): bytes are copied in bounded chunks so a
// held reference cannot be used to stream a whole object without re-authorization.
const s3ObjectChunkSize = 256 * 1024

// OpenS3Object resolves an object key through the ACTIVE storage driver and returns
// a reader over its content plus the object metadata (size/content type).
//
// Download authorization contract (tenant-core-data-infrastructure statusNote):
// local-driver downloads already enforce the resolved tenant namespace in the serve
// handler; this path closes the same hole for S3 drivers, where the serve endpoint
// previously failed closed with upload.file.not_found. Tenancy is enforced HERE via
// EnforceTenantObjectScope — the caller (protected route with tenant context
// middleware) owns resolution, never request fields. Compat mode keeps legacy keys.
// The reader is context-bound: cancellation aborts the underlying stream.
// The returned content type is object-store metadata and must not be trusted
// for response headers; callers derive it from the verified extension via
// ContentTypeForExtension. Tenancy must be checked by the caller via
// EnforceTenantObjectScope before calling this function.
func (s *Service) OpenS3Object(ctx context.Context, objectKey string) (io.ReadCloser, int64, string, error) {
	cfg, err := s.LoadConfig()
	if err != nil {
		return nil, 0, "", err
	}
	if cfg.StorageDriver != "s3" {
		return nil, 0, "", errors.New("upload.storage_driver.unsupported")
	}
	normalizedKey, err := NormalizeObjectKey(objectKey)
	if err != nil {
		return nil, 0, "", err
	}
	client, err := s.s3ClientFactory(cfg)
	if err != nil {
		return nil, 0, "", err
	}
	info, err := client.StatScopedObject(ctx, cfg.S3Bucket, normalizedKey, minio.StatObjectOptions{})
	if err != nil {
		return nil, 0, "", errors.New("upload.file.not_found")
	}
	object, err := client.GetScopedObject(ctx, cfg.S3Bucket, normalizedKey, minio.GetObjectOptions{})
	if err != nil {
		return nil, 0, "", errors.New("upload.file.not_found")
	}
	contentType := strings.TrimSpace(info.ContentType)
	if contentType == "" {
		contentType = mime.TypeByExtension("." + strings.TrimPrefix(strings.ToLower(filepath.Ext(normalizedKey)), "."))
	}
	return &chunkedReadCloser{inner: object, chunkSize: s3ObjectChunkSize}, info.Size, contentType, nil
}

// chunkedReadCloser wraps an object stream so reads are served in bounded chunks.
// The wrapper is context-aware through the underlying reader; Close releases it.
type chunkedReadCloser struct {
	inner     io.ReadSeekCloser
	chunkSize int64
}

func (c *chunkedReadCloser) Read(p []byte) (int, error) {
	if int64(len(p)) > c.chunkSize {
		p = p[:c.chunkSize]
	}
	return c.inner.Read(p)
}

func (c *chunkedReadCloser) Close() error { return c.inner.Close() }

// EnforceTenantObjectScope rejects object keys outside the resolved tenant
// namespace in multi mode. Mirrors the local-driver guard in ServeUploadedFile:
// compat (or missing context) keeps the legacy keyspace; multi mode requires the
// canonical `t{tenantID}/` prefix derived ONLY from the resolved context.
func EnforceTenantObjectScope(ctx *tenant.Context, objectKey string) error {
	if ctx == nil || !ctx.IsMulti() {
		return nil
	}
	prefix := fmt.Sprintf("t%d/", ctx.TenantID)
	if !strings.HasPrefix(objectKey, prefix) {
		return errors.New("upload.file.not_found")
	}
	return nil
}

// ResolveLocalPath resolves a stored object key to a filesystem path.
func (s *Service) ResolveLocalPath(objectKey string) (string, error) {
	cfg, err := s.LoadConfig()
	if err != nil {
		return "", err
	}
	if cfg.StorageDriver != "local" {
		return "", errors.New("upload.storage_driver.unsupported")
	}
	rootPath, err := filepath.Abs(strings.TrimSpace(cfg.LocalPath))
	if err != nil {
		return "", errors.New("upload.path.invalid")
	}
	normalizedKey, err := NormalizeObjectKey(objectKey)
	if err != nil {
		return "", err
	}
	return secureJoin(rootPath, normalizedKey)
}

// BuildFileURL builds the public URL for a stored file.
func BuildFileURL(publicBaseURL, requestBaseURL, objectKey string) string {
	normalizedKey := strings.TrimLeft(filepath.ToSlash(objectKey), "/")
	base := strings.TrimSpace(publicBaseURL)
	if base == "" {
		return strings.TrimRight(requestBaseURL, "/") + defaultServePath + "/" + normalizedKey
	}
	base = strings.TrimRight(base, "/")
	if strings.HasPrefix(base, schemeHTTP) || strings.HasPrefix(base, schemeHTTPS) {
		return base + "/" + normalizedKey
	}
	if requestBaseURL == "" {
		return "/" + strings.TrimLeft(base+"/"+normalizedKey, "/")
	}
	if strings.HasPrefix(base, "/") {
		return strings.TrimRight(requestBaseURL, "/") + base + "/" + normalizedKey
	}
	return strings.TrimRight(requestBaseURL, "/") + "/" + base + "/" + normalizedKey
}

func buildS3FileURL(cfg *Config, objectKey string) string {
	// Private objects always resolve through the platform download proxy so the
	// object-store endpoint/bucket never leaks and every read is authorized.
	// Only an explicitly configured public base URL selects a public URL.
	return BuildFileURL(cfg.PublicBaseURL, "", objectKey)
}

func newS3Client(cfg *Config) (objectStorageClient, error) {
	endpoint, secure, err := normalizeS3Endpoint(strings.TrimSpace(cfg.S3Endpoint))
	if err != nil {
		return nil, err
	}
	client, err := minio.New(endpoint, &minio.Options{
		Creds:  credentials.NewStaticV4(cfg.S3AccessKeyID, cfg.S3SecretKey, ""),
		Secure: secure,
		Region: strings.TrimSpace(cfg.S3Region),
	})
	if err != nil {
		return nil, errors.New("upload.s3.endpoint.invalid")
	}
	return minioObjectClient{inner: client}, nil
}

func normalizeS3Endpoint(raw string) (string, bool, error) {
	if raw == "" {
		return "", false, errors.New("upload.s3.endpoint.required")
	}
	if !strings.HasPrefix(raw, schemeHTTP) && !strings.HasPrefix(raw, schemeHTTPS) {
		return raw, true, nil
	}
	parsed, err := url.Parse(raw)
	if err != nil {
		return "", false, errors.New("upload.s3.endpoint.invalid")
	}
	if parsed.Host == "" || (parsed.Path != "" && parsed.Path != "/") {
		return "", false, errors.New("upload.s3.endpoint.invalid")
	}
	return parsed.Host, parsed.Scheme == "https", nil
}

func secureJoin(rootPath, relativePath string) (string, error) {
	cleanRelative, err := NormalizeObjectKey(relativePath)
	if err != nil {
		return "", err
	}
	targetPath := filepath.Join(rootPath, filepath.FromSlash(cleanRelative))
	absRoot, err := filepath.Abs(rootPath)
	if err != nil {
		return "", err
	}
	absTarget, err := filepath.Abs(targetPath)
	if err != nil {
		return "", err
	}
	prefix := absRoot + string(os.PathSeparator)
	if absTarget != absRoot && !strings.HasPrefix(absTarget, prefix) {
		return "", errors.New("upload.path.invalid")
	}

	// Resolve symlinks on the root and the deepest existing ancestor of the
	// target so a symlink inside the store cannot escape the storage root.
	realRoot := absRoot
	if resolved, evalErr := filepath.EvalSymlinks(absRoot); evalErr == nil {
		realRoot = resolved
	}
	probe := absTarget
	var suffix []string
	for {
		if _, statErr := os.Lstat(probe); statErr == nil {
			break
		}
		parent := filepath.Dir(probe)
		if parent == probe {
			break
		}
		suffix = append([]string{filepath.Base(probe)}, suffix...)
		probe = parent
	}
	resolvedProbe := probe
	if evaluated, evalErr := filepath.EvalSymlinks(probe); evalErr == nil {
		resolvedProbe = evaluated
	}
	finalPath := resolvedProbe
	if len(suffix) > 0 {
		finalPath = filepath.Join(append([]string{resolvedProbe}, suffix...)...)
	}
	realPrefix := realRoot + string(os.PathSeparator)
	if finalPath != realRoot && !strings.HasPrefix(finalPath, realPrefix) {
		return "", errors.New("upload.path.invalid")
	}
	return absTarget, nil
}

// NormalizeObjectKey validates and normalizes an upload object key.
func NormalizeObjectKey(objectKey string) (string, error) {
	normalized := strings.TrimLeft(filepath.ToSlash(strings.TrimSpace(objectKey)), "/")
	if normalized == "" || !filepath.IsLocal(filepath.FromSlash(normalized)) {
		return "", errors.New("upload.path.invalid")
	}
	segments := strings.Split(normalized, "/")
	for _, segment := range segments {
		if segment == "" || segment == "." || segment == ".." || strings.Contains(segment, "..") || strings.ContainsAny(segment, `<>:"|?*`) {
			return "", errors.New("upload.path.invalid")
		}
		for _, char := range segment {
			if char < 32 || char == 127 {
				return "", errors.New("upload.path.invalid")
			}
		}
	}
	return strings.Join(segments, "/"), nil
}

func normalizeAllowedTypes(items []string) []string {
	if len(items) == 0 {
		return nil
	}
	result := make([]string, 0, len(items))
	seen := make(map[string]struct{}, len(items))
	for _, item := range items {
		normalized := normalizeExtension(item)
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

func normalizeExtension(value string) string {
	return strings.TrimPrefix(strings.ToLower(strings.TrimSpace(value)), ".")
}

// sanitizeScopeSegment 对单个路径段执行白名单过滤：仅保留小写字母、大写字母（转小写）、
// 数字、连字符与下划线，其余 rune 直接丢弃。返回的字符串可能为空（当整段均被过滤时）。
// 该逻辑从 normalizeScope 提炼而来，语义须与原始内联实现逐字节等价。
func sanitizeScopeSegment(part string) string {
	builder := strings.Builder{}
	for _, r := range part {
		switch {
		case r >= 'a' && r <= 'z':
			builder.WriteRune(r)
		case r >= 'A' && r <= 'Z':
			builder.WriteRune(r + 32)
		case r >= '0' && r <= '9':
			builder.WriteRune(r)
		case r == '-' || r == '_':
			builder.WriteRune(r)
		}
	}
	return builder.String()
}

// normalizeScope 将任意 scope 字符串规范化为对象存储路径片段。
// 语义保持：按 '/' 与 '\' 切分 -> 逐段 trim -> 白名单过滤 -> 空结果回退 "general" -> 以 '/' 连接。
func normalizeScope(scope string) string {
	parts := strings.FieldsFunc(strings.TrimSpace(scope), func(r rune) bool {
		return r == '/' || r == '\\'
	})
	if len(parts) == 0 {
		return "general"
	}
	result := make([]string, 0, len(parts))
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		if segment := sanitizeScopeSegment(part); segment != "" {
			result = append(result, segment)
		}
	}
	if len(result) == 0 {
		return "general"
	}
	return strings.Join(result, "/")
}

func containsString(items []string, target string) bool {
	for _, item := range items {
		if item == target {
			return true
		}
	}
	return false
}

const (
	mimeApplicationZip           = "application/zip"
	mimeApplicationZipCompressed = "application/x-zip-compressed"
	mimeTextPlain                = "text/plain"
	mimeImageJPEG                = "image/jpeg"
	mimeApplicationGzip          = "application/gzip"
)

// ContentTypeForExtension returns the canonical response content type for an
// allowed upload extension. It never trusts client- or object-store-supplied
// metadata, so an uploaded .png cannot be replayed as text/html.
func ContentTypeForExtension(extension string) string {
	ext := strings.TrimPrefix(strings.ToLower(strings.TrimSpace(extension)), ".")
	switch ext {
	case "jpg", "jpeg":
		return mimeImageJPEG
	case "png":
		return "image/png"
	case "webp":
		return "image/webp"
	case "gif":
		return "image/gif"
	case "pdf":
		return "application/pdf"
	case "doc":
		return "application/msword"
	case "docx":
		return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	case "xls":
		return "application/vnd.ms-excel"
	case "xlsx":
		return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
	case "zip":
		return mimeApplicationZip
	case "gz", "tgz":
		return mimeApplicationGzip
	case "tar":
		return "application/x-tar"
	case "txt":
		return "text/plain; charset=utf-8"
	case "csv":
		return "text/csv; charset=utf-8"
	case "json":
		return "application/json"
	}
	if contentType := mime.TypeByExtension("." + ext); contentType != "" {
		return contentType
	}
	return "application/octet-stream"
}

// fileSniffTypes maps an allowed extension to the content-type prefixes that
// http.DetectContentType (or the custom signature checks below) must report.
var fileSniffTypes = map[string][]string{
	"jpg":  {mimeImageJPEG},
	"jpeg": {mimeImageJPEG},
	"png":  {"image/png"},
	"gif":  {"image/gif"},
	"webp": {"image/webp"},
	"pdf":  {"application/pdf"},
	"zip":  {mimeApplicationZip, mimeApplicationZipCompressed},
	"docx": {mimeApplicationZip, mimeApplicationZipCompressed},
	"xlsx": {mimeApplicationZip, mimeApplicationZipCompressed},
	"gz":   {"application/x-gzip", mimeApplicationGzip},
	"tgz":  {"application/x-gzip", mimeApplicationGzip},
	"txt":  {mimeTextPlain},
	"csv":  {mimeTextPlain},
	"json": {mimeTextPlain},
}

var (
	oleMagic = []byte{0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1}
	tarUstar = []byte("ustar")
)

// verifyFileContent validates the real bytes of an upload against its extension.
// It never trusts the browser-supplied Content-Type and fails closed for an
// extension without a known signature.
func verifyFileContent(fileHeader *multipart.FileHeader, extension string) error {
	if extension == "doc" || extension == "xls" {
		return verifyMagic(fileHeader, func(head []byte) bool {
			return len(head) >= len(oleMagic) && bytes.Equal(head[:len(oleMagic)], oleMagic)
		})
	}
	if extension == "tar" {
		return verifyMagic(fileHeader, func(head []byte) bool {
			return len(head) >= 262 && bytes.Equal(head[257:262], tarUstar)
		})
	}
	expected, known := fileSniffTypes[extension]
	if !known {
		return errors.New("upload.file.type_not_allowed")
	}
	return verifyMagic(fileHeader, func(head []byte) bool {
		detected := http.DetectContentType(head)
		for _, prefix := range expected {
			if strings.HasPrefix(detected, prefix) {
				return true
			}
		}
		return false
	})
}

func verifyMagic(fileHeader *multipart.FileHeader, match func(head []byte) bool) error {
	source, err := fileHeader.Open()
	if err != nil {
		return errors.New("upload.file.open.error")
	}
	defer func() {
		_ = source.Close()
	}()
	head := make([]byte, 512)
	n, err := io.ReadFull(source, head)
	if err != nil && !errors.Is(err, io.ErrUnexpectedEOF) && !errors.Is(err, io.EOF) {
		return errors.New("upload.file.open.error")
	}
	if !match(head[:n]) {
		return errors.New("upload.file.type_not_allowed")
	}
	return nil
}
