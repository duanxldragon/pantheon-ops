package filedist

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
	"path"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/secrets"
	"github.com/duanxldragon/pantheon-base/backend/pkg/security/ssrf"
)

const (
	storageTypeS3    = "s3"
	storageTypeMinIO = "minio"
	storageTypeOSS   = "oss"
	emptyPayloadHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
)

func isObjectStorageType(storageType string) bool {
	switch strings.ToLower(strings.TrimSpace(storageType)) {
	case storageTypeS3, storageTypeMinIO, storageTypeOSS:
		return true
	default:
		return false
	}
}

// S3ObjectClient is a pure standard-library AWS Signature V4 S3-compatible
// client supporting MinIO (path-style), Aliyun OSS (S3-compat), and AWS S3
// with mandatory SSRF validation on every request.
type S3ObjectClient struct {
	endpoint        string
	region          string
	bucket          string
	accessKeyID     string
	secretAccessKey string
	pathStyle       bool
	validator       *ssrf.Validator
	httpClient      *http.Client
	nowFunc         func() time.Time
}

// S3ObjectClientConfig configures an S3ObjectClient.
type S3ObjectClientConfig struct {
	Endpoint        string
	Region          string
	Bucket          string
	AccessKeyID     string
	SecretAccessKey string
	UseSSL          bool
	PathStyle       bool
	Validator       *ssrf.Validator
}

func defaultS3SSRFValidator() *ssrf.Validator {
	v := ssrf.DefaultValidator()
	ports := []int{80, 443, 8080, 8443, 9000, 9001}
	if extra := strings.TrimSpace(os.Getenv("PANTHEON_S3_ALLOWED_PORTS")); extra != "" {
		seen := map[int]bool{80: true, 443: true, 8080: true, 8443: true, 9000: true, 9001: true}
		for _, part := range strings.Split(extra, ",") {
			if p, err := strconv.Atoi(strings.TrimSpace(part)); err == nil && p > 0 && p <= 65535 && !seen[p] {
				seen[p] = true
				ports = append(ports, p)
			}
		}
	}
	v.AllowedPorts = ports
	return v
}

// NewS3ObjectClient validates endpoint and credentials and returns a ready client.
func NewS3ObjectClient(cfg S3ObjectClientConfig) (*S3ObjectClient, error) {
	endpoint := normalizeS3Endpoint(cfg.Endpoint, cfg.UseSSL)
	bucket := strings.TrimSpace(cfg.Bucket)
	if endpoint == "" || bucket == "" {
		return nil, errors.New("filedist.s3_config_invalid")
	}
	if strings.TrimSpace(cfg.AccessKeyID) == "" || strings.TrimSpace(cfg.SecretAccessKey) == "" {
		return nil, errors.New("filedist.s3_credentials_required")
	}
	validator := cfg.Validator
	if validator == nil {
		validator = defaultS3SSRFValidator()
	}
	if err := validator.ValidateURL(endpoint); err != nil {
		return nil, fmt.Errorf("filedist.s3_endpoint_blocked: %w", err)
	}
	region := strings.TrimSpace(cfg.Region)
	if region == "" {
		region = "us-east-1"
	}
	return &S3ObjectClient{
		endpoint:        strings.TrimRight(endpoint, "/"),
		region:          region,
		bucket:          bucket,
		accessKeyID:     strings.TrimSpace(cfg.AccessKeyID),
		secretAccessKey: strings.TrimSpace(cfg.SecretAccessKey),
		pathStyle:       cfg.PathStyle,
		validator:       validator,
		httpClient:      validator.CreateHTTPClient(60 * time.Second),
		nowFunc:         func() time.Time { return time.Now().UTC() },
	}, nil
}

func normalizeS3Endpoint(raw string, useSSL bool) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if strings.Contains(trimmed, "://") {
		return trimmed
	}
	if useSSL {
		return "https://" + trimmed
	}
	return "http://" + trimmed // NOSONAR go:S5332 - explicit plaintext endpoint when useSSL is false for internal MinIO clusters
}

// PutObject uploads object bytes to bucket/key using AWS SigV4 authentication.
func (c *S3ObjectClient) PutObject(ctx context.Context, objectKey string, data []byte, contentType string) error {
	targetURL, err := c.objectURL(objectKey)
	if err != nil {
		return err
	}
	if err := c.validator.ValidateURL(targetURL); err != nil {
		return fmt.Errorf("filedist.s3_endpoint_blocked: %w", err)
	}
	sum := sha256.Sum256(data)
	payloadHash := hex.EncodeToString(sum[:])

	req, err := http.NewRequestWithContext(ctx, http.MethodPut, targetURL, bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.ContentLength = int64(len(data))
	if strings.TrimSpace(contentType) == "" {
		contentType = "application/octet-stream"
	}
	req.Header.Set("Content-Type", contentType)
	c.signRequestV4(req, payloadHash)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("s3_put_failed: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < http.StatusOK || resp.StatusCode >= http.StatusMultipleChoices {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("s3_put_status_%d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

// GetObject downloads bucket/key using AWS SigV4 authentication.
func (c *S3ObjectClient) GetObject(ctx context.Context, objectKey string) (io.ReadCloser, error) {
	targetURL, err := c.objectURL(objectKey)
	if err != nil {
		return nil, err
	}
	if err := c.validator.ValidateURL(targetURL); err != nil {
		return nil, fmt.Errorf("filedist.s3_endpoint_blocked: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, err
	}
	c.signRequestV4(req, emptyPayloadHash)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("s3_get_failed: %w", err)
	}
	if resp.StatusCode < http.StatusOK || resp.StatusCode >= http.StatusMultipleChoices {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		_ = resp.Body.Close()
		return nil, fmt.Errorf("s3_get_status_%d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return resp.Body, nil
}

// DeleteObject removes bucket/key using AWS SigV4 authentication.
func (c *S3ObjectClient) DeleteObject(ctx context.Context, objectKey string) error {
	targetURL, err := c.objectURL(objectKey)
	if err != nil {
		return err
	}
	if err := c.validator.ValidateURL(targetURL); err != nil {
		return fmt.Errorf("filedist.s3_endpoint_blocked: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, targetURL, nil)
	if err != nil {
		return err
	}
	c.signRequestV4(req, emptyPayloadHash)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("s3_delete_failed: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusNotFound {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("s3_delete_status_%d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

func (c *S3ObjectClient) objectURL(objectKey string) (string, error) {
	cleanedKey := strings.TrimLeft(path.Clean("/"+strings.ReplaceAll(objectKey, `\`, "/")), "/")
	if cleanedKey == "" || cleanedKey == "." {
		return "", errors.New("filedist.s3_object_key_invalid")
	}
	parsed, err := url.Parse(c.endpoint)
	if err != nil {
		return "", err
	}
	encodedKey := encodeS3Path(cleanedKey)
	if c.pathStyle {
		basePath := strings.TrimRight(parsed.Path, "/")
		parsed.RawPath = basePath + "/" + url.PathEscape(c.bucket) + "/" + encodedKey
		parsed.Path = basePath + "/" + c.bucket + "/" + cleanedKey
	} else {
		parsed.Host = c.bucket + "." + parsed.Host
		parsed.RawPath = "/" + encodedKey
		parsed.Path = "/" + cleanedKey
	}
	return parsed.String(), nil
}

func (c *S3ObjectClient) signRequestV4(req *http.Request, payloadHash string) {
	now := c.nowFunc().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")

	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("x-amz-content-sha256", payloadHash)
	req.Host = req.URL.Host

	canonicalURI := req.URL.EscapedPath()
	if canonicalURI == "" {
		canonicalURI = "/"
	}
	canonicalQuery := canonicalQueryString(req.URL.Query())
	canonicalHeaders := fmt.Sprintf("host:%s\nx-amz-content-sha256:%s\nx-amz-date:%s\n",
		strings.ToLower(req.Host), payloadHash, amzDate)
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"

	canonicalRequest := strings.Join([]string{
		req.Method,
		canonicalURI,
		canonicalQuery,
		canonicalHeaders,
		signedHeaders,
		payloadHash,
	}, "\n")
	crHash := sha256.Sum256([]byte(canonicalRequest))

	credentialScope := fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, c.region)
	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		credentialScope,
		hex.EncodeToString(crHash[:]),
	}, "\n")

	kDate := hmacSHA256([]byte("AWS4"+c.secretAccessKey), dateStamp)
	kRegion := hmacSHA256(kDate, c.region)
	kService := hmacSHA256(kRegion, "s3")
	kSigning := hmacSHA256(kService, "aws4_request")
	signature := hex.EncodeToString(hmacSHA256(kSigning, stringToSign))

	authHeader := fmt.Sprintf("AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s",
		c.accessKeyID, credentialScope, signedHeaders, signature)
	req.Header.Set("Authorization", authHeader)
}

func hmacSHA256(key []byte, data string) []byte {
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(data))
	return mac.Sum(nil)
}

func encodeS3Path(key string) string {
	parts := strings.Split(key, "/")
	for i, part := range parts {
		parts[i] = awsURIEncode(part)
	}
	return strings.Join(parts, "/")
}

func canonicalQueryString(q url.Values) string {
	if len(q) == 0 {
		return ""
	}
	keys := make([]string, 0, len(q))
	for k := range q {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		vals := append([]string(nil), q[k]...)
		sort.Strings(vals)
		for _, v := range vals {
			parts = append(parts, awsURIEncode(k)+"="+awsURIEncode(v))
		}
	}
	return strings.Join(parts, "&")
}

func awsURIEncode(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		ch := s[i]
		if (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') ||
			ch == '-' || ch == '_' || ch == '.' || ch == '~' {
			b.WriteByte(ch)
		} else {
			_, _ = fmt.Fprintf(&b, "%%%02X", ch)
		}
	}
	return b.String()
}

func buildObjectStorageClient(storage *FileStorage, validator *ssrf.Validator) (*S3ObjectClient, error) {
	if storage == nil {
		return nil, errors.New("storage.not_found")
	}
	var rawCfg map[string]interface{}
	if len(storage.Config) > 0 {
		if err := json.Unmarshal(storage.Config, &rawCfg); err != nil {
			return nil, err
		}
	}
	if rawCfg == nil {
		return nil, errors.New("filedist.s3_config_invalid")
	}

	strField := func(keys ...string) string {
		for _, k := range keys {
			if v, ok := rawCfg[k].(string); ok && strings.TrimSpace(v) != "" {
				return strings.TrimSpace(v)
			}
		}
		return ""
	}
	boolField := func(key string, fallback bool) bool {
		if v, ok := rawCfg[key].(bool); ok {
			return v
		}
		return fallback
	}

	rawSecret := strField("secretAccessKey", "accessKeySecret")
	secretKey, err := secrets.Decrypt(rawSecret)
	if err != nil {
		return nil, fmt.Errorf("filedist.s3_secret_decrypt_failed: %w", err)
	}
	storageType := strings.ToLower(strings.TrimSpace(storage.Type))
	defaultPathStyle := storageType == storageTypeMinIO || !strings.Contains(strings.ToLower(strField("endpoint")), "amazonaws.com")
	return NewS3ObjectClient(S3ObjectClientConfig{
		Endpoint:        strField("endpoint"),
		Region:          strField("region"),
		Bucket:          strField("bucket"),
		AccessKeyID:     strField("accessKeyId"),
		SecretAccessKey: secretKey,
		UseSSL:          boolField("useSSL", strings.HasPrefix(strings.ToLower(strField("endpoint")), "https://")),
		PathStyle:       boolField("pathStyle", defaultPathStyle),
		Validator:       validator,
	})
}

func objectStorageKey(basePath, relPath string) string {
	prefix := strings.Trim(strings.ReplaceAll(strings.TrimSpace(basePath), `\`, "/"), "/")
	rel := strings.TrimLeft(strings.ReplaceAll(strings.TrimSpace(relPath), `\`, "/"), "/")
	if prefix == "" || prefix == "." {
		return rel
	}
	return path.Join(prefix, rel)
}
