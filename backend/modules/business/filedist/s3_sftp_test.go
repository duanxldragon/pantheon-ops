package filedist

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/security/ssrf"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func testPermissiveS3Validator() *ssrf.Validator {
	v := ssrf.DefaultValidator()
	v.BlockPrivateIPs = false
	v.DNSRebindProtection = false
	v.AllowedPorts = nil
	return v
}

type mockSigV4MinioServer struct {
	mu          sync.Mutex
	objects     map[string][]byte
	authHeaders []string
}

func newMockSigV4MinioServer() (*mockSigV4MinioServer, *httptest.Server) {
	m := &mockSigV4MinioServer{objects: make(map[string][]byte)}
	return m, httptest.NewServer(http.HandlerFunc(m.handle))
}

func (m *mockSigV4MinioServer) handle(w http.ResponseWriter, r *http.Request) {
	m.mu.Lock()
	defer m.mu.Unlock()
	auth := r.Header.Get("Authorization")
	if !strings.HasPrefix(auth, "AWS4-HMAC-SHA256 Credential=minioadmin/") || r.Header.Get("x-amz-content-sha256") == "" || r.Header.Get("x-amz-date") == "" {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	m.authHeaders = append(m.authHeaders, r.Method+" "+r.URL.Path)
	switch r.Method {
	case http.MethodPut:
		body, _ := io.ReadAll(r.Body)
		m.objects[r.URL.Path] = body
		w.WriteHeader(http.StatusOK)
	case http.MethodGet:
		data, ok := m.objects[r.URL.Path]
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(data)
	case http.MethodDelete:
		delete(m.objects, r.URL.Path)
		w.WriteHeader(http.StatusNoContent)
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}

func (m *mockSigV4MinioServer) objectCount() int {
	m.mu.Lock()
	defer m.mu.Unlock()
	return len(m.objects)
}

func assertMinioStreamAndMaterialize(t *testing.T, svc *StorageService, recordID uint64, payload []byte) {
	t.Helper()
	// Download object stream via SigV4 GET.
	stream, err := svc.OpenFileStream(context.Background(), recordID)
	if err != nil {
		t.Fatalf("OpenFileStream minio: %v", err)
	}
	gotBytes, err := io.ReadAll(stream)
	_ = stream.Close()
	if err != nil || !bytes.Equal(gotBytes, payload) {
		t.Fatalf("downloaded bytes mismatch: %q, err=%v", string(gotBytes), err)
	}

	// Materialize for transfer creates readable local copy and cleans it up.
	localPath, cleanup, err := svc.MaterializeFileForTransfer(context.Background(), recordID)
	if err != nil {
		t.Fatalf("MaterializeFileForTransfer: %v", err)
	}
	matBytes, err := os.ReadFile(localPath)
	if err != nil || !bytes.Equal(matBytes, payload) {
		t.Fatalf("materialized bytes mismatch: %q, err=%v", string(matBytes), err)
	}
	cleanup()
	if _, err := os.Stat(localPath); !os.IsNotExist(err) {
		t.Fatal("expected materialized temp file to be removed on cleanup")
	}
}

func TestS3StorageServiceUploadDownloadDeleteWithSigV4(t *testing.T) {
	t.Setenv("PANTHEON_BUSINESS_SECRET_KEY", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")

	minioState, mockMinio := newMockSigV4MinioServer()
	defer mockMinio.Close()

	db := testmysql.Open(t)
	svc := NewStorageService(db).WithTenantContext(&tenant.Context{TenantID: 9, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader})
	svc.ssrfValidator = testPermissiveS3Validator()
	if err := svc.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	st, err := svc.CreateStorage(StorageDTO{
		Name:     "minio-115",
		Type:     storageTypeMinIO,
		BasePath: "releases",
		Config: map[string]interface{}{
			"endpoint":        mockMinio.URL,
			"bucket":          "pantheon-artifacts",
			"accessKeyId":     "minioadmin",
			"secretAccessKey": "miniosecret123",
			"pathStyle":       true,
		},
	}, "admin")
	if err != nil {
		t.Fatalf("CreateStorage minio: %v", err)
	}

	// Upload object to MinIO via SigV4 PUT.
	payload := []byte("hello minio sigv4 payload")
	rec, err := svc.UploadFile(st.ID, "app.tar.gz", bytes.NewReader(payload), int64(len(payload)), "admin")
	if err != nil {
		t.Fatalf("UploadFile minio: %v", err)
	}
	if rec.Size != int64(len(payload)) || rec.SHA256 == "" {
		t.Fatalf("unexpected upload record: %+v", rec)
	}

	assertMinioStreamAndMaterialize(t, svc, rec.ID, payload)

	// Delete object via SigV4 DELETE.
	if err := svc.DeleteFile(rec.ID); err != nil {
		t.Fatalf("DeleteFile minio: %v", err)
	}
	if remaining := minioState.objectCount(); remaining != 0 {
		t.Fatalf("expected 0 objects left in bucket, got %d", remaining)
	}

	// SSRF protection blocks loopback when using default strict validator.
	if _, err := NewS3ObjectClient(S3ObjectClientConfig{
		Endpoint:        mockMinio.URL,
		Bucket:          "pantheon-artifacts",
		AccessKeyID:     "minioadmin",
		SecretAccessKey: "miniosecret123",
		PathStyle:       true,
		Validator:       defaultS3SSRFValidator(),
	}); err == nil {
		t.Fatal("expected default SSRF validator to block loopback MinIO endpoint")
	}
}

type memRemoteFileOps struct {
	mu           sync.Mutex
	files        map[string][]byte
	corruptReads bool
	removed      []string
	renamedFrom  string
	renamedTo    string
}

type memWriteCloser struct {
	ops  *memRemoteFileOps
	path string
	buf  bytes.Buffer
}

func (w *memWriteCloser) Write(p []byte) (int, error) { return w.buf.Write(p) }
func (w *memWriteCloser) Close() error {
	w.ops.mu.Lock()
	defer w.ops.mu.Unlock()
	data := append([]byte(nil), w.buf.Bytes()...)
	if w.ops.corruptReads && len(data) > 0 {
		data[0] ^= 0xff
	}
	w.ops.files[w.path] = data
	return nil
}

func (m *memRemoteFileOps) Create(p string) (io.WriteCloser, error) {
	return &memWriteCloser{ops: m, path: p}, nil
}

func (m *memRemoteFileOps) Open(p string) (io.ReadCloser, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	data, ok := m.files[p]
	if !ok {
		return nil, os.ErrNotExist
	}
	return io.NopCloser(bytes.NewReader(data)), nil
}

func (m *memRemoteFileOps) Remove(p string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.files, p)
	m.removed = append(m.removed, p)
	return nil
}

func (m *memRemoteFileOps) PosixRename(oldp, newp string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	data, ok := m.files[oldp]
	if !ok {
		return os.ErrNotExist
	}
	m.files[newp] = data
	delete(m.files, oldp)
	m.renamedFrom = oldp
	m.renamedTo = newp
	return nil
}

func (m *memRemoteFileOps) Rename(oldp, newp string) error { return m.PosixRename(oldp, newp) }

func (m *memRemoteFileOps) RemoteSHA256(_ context.Context, _ string) (string, bool) {
	return "", false
}

func TestAtomicSFTPUploadVerifiesSHA256AndCleansTempOnMismatch(t *testing.T) {
	dir := t.TempDir()
	localFile := filepath.Join(dir, "release.bin")
	content := []byte("atomic-release-binary-content")
	if err := os.WriteFile(localFile, content, 0600); err != nil {
		t.Fatalf("write local file: %v", err)
	}

	// 1. Success path: writes .pantheon-tmp-*, verifies SHA-256, atomically renames to target.
	okOps := &memRemoteFileOps{files: map[string][]byte{"/srv/app/release.bin": []byte("old-version")}}
	if err := atomicUploadToRemote(context.Background(), okOps, localFile, "/srv/app", "/srv/app/release.bin"); err != nil {
		t.Fatalf("atomic upload failed: %v", err)
	}
	if !strings.HasPrefix(filepath.Base(okOps.renamedFrom), ".pantheon-tmp-") || okOps.renamedTo != "/srv/app/release.bin" {
		t.Fatalf("expected temp file rename, got %q -> %q", okOps.renamedFrom, okOps.renamedTo)
	}
	if !bytes.Equal(okOps.files["/srv/app/release.bin"], content) {
		t.Fatalf("target content mismatch: %q", string(okOps.files["/srv/app/release.bin"]))
	}

	// 2. Hash mismatch path: fails verification, preserves old target, cleans up temp file.
	badOps := &memRemoteFileOps{
		files:        map[string][]byte{"/srv/app/release.bin": []byte("old-version")},
		corruptReads: true,
	}
	err := atomicUploadToRemote(context.Background(), badOps, localFile, "/srv/app", "/srv/app/release.bin")
	if err == nil || !strings.Contains(err.Error(), "verify_remote_hash_mismatch") {
		t.Fatalf("expected hash mismatch error, got %v", err)
	}
	if !bytes.Equal(badOps.files["/srv/app/release.bin"], []byte("old-version")) {
		t.Fatalf("target file should remain untouched on mismatch: %q", string(badOps.files["/srv/app/release.bin"]))
	}
	if len(badOps.files) != 1 || len(badOps.removed) == 0 {
		t.Fatalf("temp file not cleaned up: files=%v removed=%v", badOps.files, badOps.removed)
	}
}
