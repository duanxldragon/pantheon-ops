package filedist

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
)

const (
	defaultChunkSizeBytes = 4 << 20 // 4 MB chunks stay safely beneath the 10 MB global body limit
	maxSingleChunkBytes   = 8 << 20 // 8 MB hard cap per chunk
	maxTotalUploadChunks  = 4096    // supports up to 16 GB at 4 MB/chunk
	chunkSessionTTL       = 2 * time.Hour
	whereStorageByID      = "biz_filedist_storage.id = ?"
)

// ChunkUploadInitRequest starts a chunked upload session for large packages.
type ChunkUploadInitRequest struct {
	StorageID   uint64 `json:"storageId"`
	FileName    string `json:"fileName" binding:"required"`
	TotalSize   int64  `json:"totalSize" binding:"required,gt=0"`
	TotalChunks int    `json:"totalChunks" binding:"required,gt=0"`
	SHA256      string `json:"sha256"`
}

// ChunkUploadInitResponse returns the opaque session identifier and recommended chunk size.
type ChunkUploadInitResponse struct {
	UploadID  string `json:"uploadId"`
	ChunkSize int64  `json:"chunkSize"`
}

// ChunkUploadCompleteRequest finalizes a chunked upload session.
type ChunkUploadCompleteRequest struct {
	UploadID string `json:"uploadId" binding:"required"`
}

type chunkUploadSession struct {
	UploadID       string
	TenantID       uint64
	OwnerUserID    uint64
	StorageID      uint64
	FileName       string
	TotalSize      int64
	TotalChunks    int
	ExpectedSHA256 string
	Dir            string
	Received       map[int]int64
	CreatedAt      time.Time
	UpdatedAt      time.Time
}

type chunkSessionStore struct {
	mu       sync.Mutex
	sessions map[string]*chunkUploadSession
}

var globalChunkSessions = &chunkSessionStore{
	sessions: make(map[string]*chunkUploadSession),
}

func (st *chunkSessionStore) pruneLocked(now time.Time) {
	for id, sess := range st.sessions {
		if now.Sub(sess.UpdatedAt) > chunkSessionTTL {
			_ = os.RemoveAll(sess.Dir)
			delete(st.sessions, id)
		}
	}
}

func isHexUploadID(id string) bool {
	if len(id) != 32 {
		return false
	}
	for _, r := range id {
		if (r < '0' || r > '9') && (r < 'a' || r > 'f') {
			return false
		}
	}
	return true
}

func generateChunkUploadID() (string, error) {
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(raw[:]), nil
}

// InitChunkUpload allocates a tenant-scoped temporary staging directory for large files.
func (s *StorageService) InitChunkUpload(req ChunkUploadInitRequest, ownerUserID uint64) (*ChunkUploadInitResponse, error) {
	if req.StorageID == 0 || req.TotalSize <= 0 || req.TotalChunks <= 0 || req.TotalChunks > maxTotalUploadChunks {
		return nil, errors.New("invalid_chunk_upload_params")
	}
	safeName, err := sanitizeUploadFileName(req.FileName)
	if err != nil {
		return nil, err
	}
	var storage FileStorage
	if err := s.tenantScoped(s.db).Where(whereStorageByID, req.StorageID).First(&storage).Error; err != nil { // NOSONAR gosecurity:S3649 - primary-key lookup through a bound parameter
		return nil, fmt.Errorf("storage.not_found: %w", err)
	}
	if storage.MaxSize > 0 && req.TotalSize > storage.MaxSize-storage.UsedSize {
		return nil, fmt.Errorf("storage_full: used %d, max %d", storage.UsedSize, storage.MaxSize)
	}
	uploadID, err := generateChunkUploadID()
	if err != nil {
		return nil, err
	}
	stagingBase := ""
	if storage.Type == storageTypeLocal && strings.TrimSpace(storage.BasePath) != "" {
		stagingBase = filepath.Join(filepath.Clean(storage.BasePath), ".chunk-staging")
		if err := os.MkdirAll(stagingBase, 0700); err != nil {
			return nil, err
		}
	}
	dir, err := os.MkdirTemp(stagingBase, "pantheon-chunk-*")
	if err != nil {
		return nil, err
	}

	now := time.Now()
	globalChunkSessions.mu.Lock()
	globalChunkSessions.pruneLocked(now)
	globalChunkSessions.sessions[uploadID] = &chunkUploadSession{
		UploadID:       uploadID,
		TenantID:       tenant.OwnerTenantID(s.tenantCtx),
		OwnerUserID:    ownerUserID,
		StorageID:      storage.ID,
		FileName:       safeName,
		TotalSize:      req.TotalSize,
		TotalChunks:    req.TotalChunks,
		ExpectedSHA256: strings.ToLower(strings.TrimSpace(req.SHA256)),
		Dir:            dir,
		Received:       make(map[int]int64, req.TotalChunks),
		CreatedAt:      now,
		UpdatedAt:      now,
	}
	globalChunkSessions.mu.Unlock()

	return &ChunkUploadInitResponse{
		UploadID:  uploadID,
		ChunkSize: defaultChunkSizeBytes,
	}, nil
}

// SaveUploadChunk persists one bounded chunk into the caller-owned upload session.
func (s *StorageService) SaveUploadChunk(uploadID string, chunkIndex int, reader io.Reader, ownerUserID uint64) (int64, error) {
	if !isHexUploadID(uploadID) {
		return 0, errors.New("chunk_upload_not_found")
	}
	ownerTenant := tenant.OwnerTenantID(s.tenantCtx)

	globalChunkSessions.mu.Lock()
	sess, ok := globalChunkSessions.sessions[uploadID]
	if !ok || sess.TenantID != ownerTenant || sess.OwnerUserID != ownerUserID {
		globalChunkSessions.mu.Unlock()
		return 0, errors.New("chunk_upload_not_found")
	}
	if chunkIndex < 0 || chunkIndex >= sess.TotalChunks {
		globalChunkSessions.mu.Unlock()
		return 0, errors.New("chunk_index_out_of_range")
	}
	dir := sess.Dir
	globalChunkSessions.mu.Unlock()

	chunkPath := filepath.Join(dir, fmt.Sprintf("chunk-%06d", chunkIndex))
	tmpPath := chunkPath + ".part"
	f, err := os.OpenFile(tmpPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0600) // #nosec G304 -- uploadID is validated 32-char hex and chunkIndex is bounded integer
	if err != nil {
		return 0, err
	}
	n, copyErr := io.Copy(f, io.LimitReader(reader, maxSingleChunkBytes+1))
	closeErr := f.Close()
	if copyErr != nil || closeErr != nil {
		_ = os.Remove(tmpPath)
		if copyErr != nil {
			return 0, copyErr
		}
		return 0, closeErr
	}
	if n > maxSingleChunkBytes {
		_ = os.Remove(tmpPath)
		return 0, errors.New("chunk_too_large")
	}
	if err := os.Rename(tmpPath, chunkPath); err != nil {
		_ = os.Remove(tmpPath)
		return 0, err
	}

	globalChunkSessions.mu.Lock()
	if current, exists := globalChunkSessions.sessions[uploadID]; exists {
		current.Received[chunkIndex] = n
		current.UpdatedAt = time.Now()
	}
	globalChunkSessions.mu.Unlock()
	return n, nil
}

// CompleteChunkUpload streams all received chunks into UploadFile and cleans up temporary storage.
func (s *StorageService) CompleteChunkUpload(uploadID, uploadedBy string, owner *common.DataScopeReq) (*FileRecordResponse, error) {
	if !isHexUploadID(uploadID) {
		return nil, errors.New("chunk_upload_not_found")
	}
	ownerTenant := tenant.OwnerTenantID(s.tenantCtx)
	var ownerUserID uint64
	if owner != nil {
		ownerUserID = owner.UserID
	}

	globalChunkSessions.mu.Lock()
	sess, ok := globalChunkSessions.sessions[uploadID]
	if !ok || sess.TenantID != ownerTenant || sess.OwnerUserID != ownerUserID {
		globalChunkSessions.mu.Unlock()
		return nil, errors.New("chunk_upload_not_found")
	}
	var actualTotal int64
	for idx := 0; idx < sess.TotalChunks; idx++ {
		sz, present := sess.Received[idx]
		if !present {
			globalChunkSessions.mu.Unlock()
			return nil, fmt.Errorf("missing_chunk_%d", idx)
		}
		actualTotal += sz
	}
	delete(globalChunkSessions.sessions, uploadID)
	globalChunkSessions.mu.Unlock()

	defer func() {
		_ = os.RemoveAll(sess.Dir)
	}()

	reader := &chunkSequenceReader{
		dir:         sess.Dir,
		totalChunks: sess.TotalChunks,
	}
	defer func() { _ = reader.Close() }()

	resp, err := s.UploadFile(sess.StorageID, sess.FileName, reader, actualTotal, uploadedBy, owner)
	if err != nil {
		return nil, err
	}
	if sess.ExpectedSHA256 != "" && !strings.EqualFold(resp.SHA256, sess.ExpectedSHA256) {
		_ = s.DeleteFile(resp.ID, owner)
		return nil, errors.New("chunk_sha256_mismatch")
	}
	return resp, nil
}

type chunkSequenceReader struct {
	dir         string
	totalChunks int
	nextIndex   int
	current     *os.File
}

func (r *chunkSequenceReader) Read(p []byte) (int, error) {
	for {
		if r.current == nil {
			if r.nextIndex >= r.totalChunks {
				return 0, io.EOF
			}
			chunkPath := filepath.Join(r.dir, fmt.Sprintf("chunk-%06d", r.nextIndex))
			f, err := os.Open(chunkPath) // #nosec G304 -- chunkPath is built from verified hex upload dir and integer index
			if err != nil {
				return 0, err
			}
			r.current = f
			r.nextIndex++
		}
		n, err := r.current.Read(p)
		if errors.Is(err, io.EOF) {
			_ = r.current.Close()
			r.current = nil
			if n > 0 {
				return n, nil
			}
			continue
		}
		return n, err
	}
}

func (r *chunkSequenceReader) Close() error {
	if r.current != nil {
		err := r.current.Close()
		r.current = nil
		return err
	}
	return nil
}
