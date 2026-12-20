package setting

import (
	"bytes"
	"context"
	"mime/multipart"
	"net/http"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	uploadpkg "github.com/duanxldragon/pantheon-base/backend/pkg/upload"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

// Real S3-compatible integration slice: upload through upload.Service and
// download through the protected platform proxy handler against an actual
// S3-compatible server (MinIO/RustFS). Skipped unless PANTHEON_TEST_S3_* is set.
func TestServeUploadedFileS3_RealStorageUploadAndDownload(t *testing.T) {
	endpoint := strings.TrimSpace(os.Getenv("PANTHEON_TEST_S3_ENDPOINT"))
	if endpoint == "" {
		t.Skip("PANTHEON_TEST_S3_ENDPOINT is not configured")
	}
	accessKey := strings.TrimSpace(os.Getenv("PANTHEON_TEST_S3_ACCESS_KEY"))
	secretKey := strings.TrimSpace(os.Getenv("PANTHEON_TEST_S3_SECRET_KEY"))
	if accessKey == "" || secretKey == "" {
		t.Fatal("PANTHEON_TEST_S3_ACCESS_KEY and PANTHEON_TEST_S3_SECRET_KEY are required")
	}
	region := strings.TrimSpace(os.Getenv("PANTHEON_TEST_S3_REGION"))
	if region == "" {
		region = "us-east-1"
	}
	bucket := "pantheon-upload-proxy-it-" + time.Now().Format("20060102150405.000000000")

	svc := uploadpkg.NewService(stubUploadConfigReader{values: map[string]string{
		"upload.storage_driver":       "s3",
		"upload.max_file_size":        "2",
		"upload.allowed_types":        `["png"]`,
		"upload.s3_endpoint":          endpoint,
		"upload.s3_bucket":            bucket,
		"upload.s3_region":            region,
		"upload.s3_access_key_id":     accessKey,
		"upload.s3_secret_access_key": secretKey,
	}})
	handler := &SettingHandler{uploadService: svc}

	payload := append([]byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}, []byte("real-rustfs-upload-download")...)
	header := buildRealS3FileHeader(t, "integration.png", "image/png", payload)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	stored, err := svc.StoreWithContext(ctx, header, "t101/general", "http://localhost:8080")
	if err != nil {
		t.Fatalf("store file in real S3-compatible service: %v", err)
	}
	t.Cleanup(func() {
		cleanupRealS3Bucket(t, endpoint, accessKey, secretKey, region, bucket, stored.ObjectKey)
	})
	wantURL := "/api/v1/system/upload/files/" + stored.ObjectKey
	if stored.URL != wantURL {
		t.Fatalf("expected protected proxy URL %q, got %q", wantURL, stored.URL)
	}

	ownTenant := serveRequest(t, handler, &tenant.Context{TenantID: 101, Mode: tenant.ModeMulti}, stored.ObjectKey)
	if ownTenant.Code != http.StatusOK {
		t.Fatalf("own-tenant proxy download must succeed, status=%d body=%s", ownTenant.Code, ownTenant.Body.String())
	}
	if !bytes.Equal(ownTenant.Body.Bytes(), payload) {
		t.Fatalf("unexpected proxy download payload: got %q", ownTenant.Body.Bytes())
	}
	if got := ownTenant.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Fatalf("expected nosniff header, got %q", got)
	}

	foreignTenant := serveRequest(t, handler, &tenant.Context{TenantID: 202, Mode: tenant.ModeMulti}, stored.ObjectKey)
	if !strings.Contains(foreignTenant.Body.String(), "upload.file.not_found") || bytes.Contains(foreignTenant.Body.Bytes(), payload) {
		t.Fatalf("foreign-tenant proxy download must be denied before storage access, status=%d body=%s", foreignTenant.Code, foreignTenant.Body.String())
	}
}

func buildRealS3FileHeader(t *testing.T, filename, contentType string, content []byte) *multipart.FileHeader {
	t.Helper()
	const boundary = "pantheon-real-s3-boundary"
	body := "--" + boundary + "\r\n" +
		"Content-Disposition: form-data; name=\"file\"; filename=\"" + filename + "\"\r\n" +
		"Content-Type: " + contentType + "\r\n\r\n" +
		string(content) + "\r\n--" + boundary + "--\r\n"
	form, err := multipart.NewReader(strings.NewReader(body), boundary).ReadForm(int64(len(body)))
	if err != nil {
		t.Fatalf("read multipart form: %v", err)
	}
	files := form.File["file"]
	if len(files) == 0 {
		t.Fatal("missing multipart file header")
	}
	return files[0]
}

func cleanupRealS3Bucket(t *testing.T, endpoint, accessKey, secretKey, region, bucket, objectKey string) {
	t.Helper()
	parsed, err := url.Parse(endpoint)
	if err != nil || parsed.Host == "" {
		t.Errorf("parse real S3 endpoint: %v", err)
		return
	}
	client, err := minio.New(parsed.Host, &minio.Options{
		Creds:  credentials.NewStaticV4(accessKey, secretKey, ""),
		Secure: parsed.Scheme == "https",
		Region: region,
	})
	if err != nil {
		t.Errorf("create cleanup S3 client: %v", err)
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := client.RemoveObject(ctx, bucket, objectKey, minio.RemoveObjectOptions{}); err != nil {
		t.Errorf("remove real S3 integration object: %v", err)
	}
	if err := client.RemoveBucket(ctx, bucket); err != nil {
		t.Errorf("remove real S3 integration bucket: %v", err)
	}
}
