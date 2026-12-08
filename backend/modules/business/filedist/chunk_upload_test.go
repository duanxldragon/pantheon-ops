package filedist

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func TestChunkUploadLifecycleAndIsolation(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&FileStorage{}, &FileRecord{}, &DistributionTask{}, &DistributionTarget{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	storageSvc := NewStorageService(db)
	baseDir := t.TempDir()
	st, err := storageSvc.CreateStorage(StorageDTO{
		Name:      "chunk-local",
		Type:      storageTypeLocal,
		BasePath:  baseDir,
		IsDefault: true,
	}, "ops_admin")
	if err != nil {
		t.Fatalf("create storage: %v", err)
	}

	payload := bytes.Repeat([]byte("pantheon-ops-offline-pkg-"), 2048) // ~51 KB across 3 chunks
	sum := sha256.Sum256(payload)
	expectedSHA := hex.EncodeToString(sum[:])

	initResp, err := storageSvc.InitChunkUpload(ChunkUploadInitRequest{
		StorageID:   st.ID,
		FileName:    "prometheus-3.16.0.linux-amd64.tar.gz",
		TotalSize:   int64(len(payload)),
		TotalChunks: 3,
		SHA256:      expectedSHA,
	}, 2)
	if err != nil {
		t.Fatalf("init chunk upload: %v", err)
	}

	// Cross-user and cross-tenant writes must fail closed.
	if _, err := storageSvc.SaveUploadChunk(initResp.UploadID, 0, bytes.NewReader(payload[:10]), 99); err == nil {
		t.Fatal("expected other user chunk upload to be rejected")
	}
	otherTenantSvc := storageSvc.WithTenantContext(&tenant.Context{TenantID: 99, Mode: tenant.ModeMulti})
	if _, err := otherTenantSvc.SaveUploadChunk(initResp.UploadID, 0, bytes.NewReader(payload[:10]), 2); err == nil {
		t.Fatal("expected other tenant chunk upload to be rejected")
	}

	chunk1 := payload[:20000]
	chunk2 := payload[20000:40000]
	chunk3 := payload[40000:]
	for idx, part := range [][]byte{chunk1, chunk2, chunk3} {
		if _, err := storageSvc.SaveUploadChunk(initResp.UploadID, idx, bytes.NewReader(part), 2); err != nil {
			t.Fatalf("save chunk %d: %v", idx, err)
		}
	}

	rec, err := storageSvc.CompleteChunkUpload(initResp.UploadID, "ops_admin", &common.DataScopeReq{UserID: 2})
	if err != nil {
		t.Fatalf("complete chunk upload: %v", err)
	}
	if rec.Size != int64(len(payload)) {
		t.Fatalf("expected size %d, got %d", len(payload), rec.Size)
	}
	if rec.SHA256 != expectedSHA {
		t.Fatalf("expected sha256 %s, got %s", expectedSHA, rec.SHA256)
	}

	if _, err := storageSvc.InitChunkUpload(ChunkUploadInitRequest{
		StorageID:   0,
		FileName:    "zero-storage.tar.gz",
		TotalSize:   128,
		TotalChunks: 1,
	}, 2); err == nil {
		t.Fatal("expected zero storageId to be rejected")
	}

	if _, err := otherTenantSvc.InitChunkUpload(ChunkUploadInitRequest{
		StorageID:   st.ID,
		FileName:    "cross-tenant.tar.gz",
		TotalSize:   128,
		TotalChunks: 1,
	}, 2); err == nil {
		t.Fatal("expected cross-tenant storageId to be rejected")
	}
}

func TestSelectAuthorizedStorageID(t *testing.T) {
	items := []StorageResponse{
		{ID: 11, Name: "secondary", IsDefault: false},
		{ID: 22, Name: "primary", IsDefault: true},
	}

	if id, ok := selectAuthorizedStorageID(nil, 0); ok || id != 0 {
		t.Fatalf("expected empty list to fail, got (%d, %v)", id, ok)
	}
	if id, ok := selectAuthorizedStorageID(items, 0); !ok || id != 22 {
		t.Fatalf("expected default storage 22, got (%d, %v)", id, ok)
	}
	if id, ok := selectAuthorizedStorageID(items, 11); !ok || id != 11 {
		t.Fatalf("expected authorized storage 11, got (%d, %v)", id, ok)
	}
	if id, ok := selectAuthorizedStorageID(items, 999); ok || id != 0 {
		t.Fatalf("expected unauthorized storage 999 to fail, got (%d, %v)", id, ok)
	}
}
