package filedist

import (
	"errors"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func parseUintIDParam(c *gin.Context, name string) (uint64, bool) {
	id, err := strconv.ParseUint(strings.TrimSpace(c.Param(name)), 10, 64)
	if err != nil || id == 0 {
		common.FailWithCode(c, http.StatusBadRequest, "invalid_request")
		return 0, false
	}
	return id, true
}

// FileDistHandler handles file distribution API endpoints.
//
//nolint:revive // the exported handler name keeps the file-distribution domain prefix for API clarity.
type FileDistHandler struct {
	storageService      *StorageService
	distributionService *DistributionService
}

// NewFileDistHandler creates a new FileDistHandler.
func NewFileDistHandler(storageService *StorageService, distributionService *DistributionService) *FileDistHandler {
	return &FileDistHandler{
		storageService:      storageService,
		distributionService: distributionService,
	}
}

// storageServiceFor binds the request tenant to the storage service.
func (h *FileDistHandler) storageServiceFor(c *gin.Context) *StorageService {
	return h.storageService.WithTenantContext(tenant.FromGin(c))
}

// distributionServiceFor binds the request tenant to the distribution service.
func (h *FileDistHandler) distributionServiceFor(c *gin.Context) *DistributionService {
	return h.distributionService.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes registers all file distribution routes on a protected group.
func (h *FileDistHandler) RegisterRoutes(filedist gin.IRoutes) {
	filedist.Use(requireFileDistScope)
	{
		// Storage
		filedist.POST("/storages", requireFileDistStorageAccess, h.CreateStorage)
		filedist.GET("/storages", requireFileDistStorageAccess, h.ListStorages)
		filedist.GET("/storages/:id", requireFileDistStorageAccess, h.GetStorage)
		filedist.PUT("/storages/:id", requireFileDistStorageAccess, h.UpdateStorage)
		filedist.DELETE("/storages/:id", requireFileDistStorageAccess, h.DeleteStorage)

		// Files
		filedist.POST("/files/upload", h.UploadFile)
		filedist.GET("/files", h.ListFiles)
		filedist.GET("/files/:id", h.GetFile)
		filedist.GET("/files/:id/download", h.DownloadFile)
		filedist.DELETE("/files/:id", h.DeleteFile)

		// Distribution Tasks
		filedist.POST("/tasks", h.CreateTask)
		filedist.GET("/tasks", h.ListTasks)
		filedist.GET("/tasks/:id", h.GetTask)
		filedist.POST("/tasks/:id/start", h.StartTask)
		filedist.GET("/tasks/:id/targets", h.GetTaskTargets)
		filedist.GET("/tasks/:id/hosts", h.GetTaskTargets)
		filedist.GET("/tasks/:id/events", h.GetTaskEvents)
		filedist.GET("/tasks/:id/progress", h.GetTaskProgress)
		filedist.DELETE("/tasks/:id", h.DeleteTask)
		filedist.POST("/tasks/:id/cancel", h.CancelTask)
		filedist.POST("/tasks/:id/retry", h.RetryTask)
	}
}

// FileDist has username-only ownership and address-only targets. Until a
// reviewed ownership/target contract exists, restricted scopes cannot safely
// access this module. Only trust the IAM-resolved context, never request input.
// The supplied group already enforces authentication, Casbin and DataScope.
func requireFileDistUnrestrictedScope(c *gin.Context) {
	scope := common.GetDataScope(c)
	if scope == nil || (!scope.IsAdmin && strings.TrimSpace(scope.Mode) != common.DataScopeModeAll) {
		common.FailWithCode(c, http.StatusForbidden, "permission.denied")
		c.Abort()
		return
	}
	c.Next()
}

// Storage handlers

// CreateStorage registers a file storage location from the request body.
func (h *FileDistHandler) CreateStorage(c *gin.Context) {
	var dto StorageDTO
	if err := c.ShouldBindJSON(&dto); err != nil {
		common.FailWithCode(c, http.StatusBadRequest, "invalid_request")
		return
	}

	createdBy := c.GetString("username")
	resp, err := h.storageServiceFor(c).CreateStorage(dto, createdBy)
	if err != nil {
		common.FailWithCode(c, http.StatusInternalServerError, "create_failed")
		return
	}

	common.Success(c, resp)
}

// ListStorages returns the configured file storage locations.
func (h *FileDistHandler) ListStorages(c *gin.Context) {
	resp, err := h.storageServiceFor(c).ListStorages()
	if err != nil {
		common.FailWithCode(c, http.StatusInternalServerError, "list_failed")
		return
	}

	common.Success(c, resp)
}

// GetStorage returns one file storage location by id.
func (h *FileDistHandler) GetStorage(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}

	resp, err := h.storageServiceFor(c).GetStorageByID(id)
	if err != nil {
		common.FailWithCode(c, http.StatusNotFound, "not_found")
		return
	}

	common.Success(c, resp)
}

// UpdateStorage applies the request body to the file storage location identified by the path id.
func (h *FileDistHandler) UpdateStorage(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}

	var dto StorageDTO
	if err := c.ShouldBindJSON(&dto); err != nil {
		common.FailWithCode(c, http.StatusBadRequest, "invalid_request")
		return
	}

	if err := h.storageServiceFor(c).UpdateStorage(id, dto); err != nil {
		common.FailWithCode(c, http.StatusInternalServerError, "update_failed")
		return
	}

	common.Success(c, gin.H{"message": "updated"})
}

// DeleteStorage removes a file storage location that still holds no files.
func (h *FileDistHandler) DeleteStorage(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}

	if err := h.storageServiceFor(c).DeleteStorage(id); err != nil {
		common.FailWithCode(c, http.StatusInternalServerError, "delete_failed")
		return
	}

	common.Success(c, gin.H{"message": "deleted"})
}

// File handlers

// UploadFile stores the multipart file in the selected storage and records its metadata.
func (h *FileDistHandler) UploadFile(c *gin.Context) {
	var storageID uint64
	if rawStorageID := strings.TrimSpace(c.PostForm("storageId")); rawStorageID != "" {
		parsed, err := strconv.ParseUint(rawStorageID, 10, 64)
		if err != nil || parsed == 0 {
			common.FailWithCode(c, http.StatusBadRequest, "invalid_request")
			return
		}
		storageID = parsed
	}
	if storageID == 0 {
		// The default local storage is used when the UI does not expose storage
		// selection. This keeps the upload workflow one step while preserving the
		// explicit storageId contract for API clients.
		storages, err := h.storageServiceFor(c).ListStorages()
		if err != nil || len(storages.Items) == 0 {
			common.FailWithCode(c, http.StatusBadRequest, "invalid_request")
			return
		}
		for _, storage := range storages.Items {
			if storage.IsDefault {
				storageID = storage.ID
				break
			}
		}
		if storageID == 0 {
			storageID = storages.Items[0].ID
		}
	}

	file, header, err := c.Request.FormFile("file")
	if err != nil {
		common.FailWithCode(c, http.StatusBadRequest, "invalid_file")
		return
	}
	defer func() { _ = file.Close() }()

	uploadedBy := c.GetString("username")
	owner := &common.DataScopeReq{UserID: common.GetUserID(c)}
	if scope := common.GetDataScope(c); scope != nil && scope.UserID == owner.UserID {
		owner.DeptID = scope.DeptID
	}
	resp, err := h.storageServiceFor(c).UploadFile(storageID, header.Filename, file, header.Size, uploadedBy, owner)
	if err != nil {
		common.FailWithCode(c, http.StatusInternalServerError, "upload_failed")
		return
	}

	common.Success(c, resp)
}

// ListFiles returns stored files matching the query.
func (h *FileDistHandler) ListFiles(c *gin.Context) {
	var query FileRecordListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.FailWithCode(c, http.StatusBadRequest, "invalid_request")
		return
	}

	resp, err := h.storageServiceFor(c).ListFiles(query, common.GetDataScope(c))
	if err != nil {
		common.FailWithCode(c, http.StatusInternalServerError, "list_failed")
		return
	}

	common.Success(c, resp)
}

// GetFile returns the metadata of the stored file identified by the path id.
func (h *FileDistHandler) GetFile(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}

	resp, err := h.storageServiceFor(c).GetFileByID(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithCode(c, http.StatusNotFound, "not_found")
		return
	}

	common.Success(c, resp)
}

// DownloadFile streams the stored file identified by the path id to the client.
func (h *FileDistHandler) DownloadFile(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}

	// Get file info
	fileInfo, err := h.storageServiceFor(c).GetFileByID(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithCode(c, http.StatusNotFound, "not_found")
		return
	}

	// Get file path
	filePath, err := h.storageServiceFor(c).GetFilePath(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithCode(c, http.StatusInternalServerError, "get_path_failed")
		return
	}

	// Open file
	file, err := os.Open(filePath) // #nosec G304 -- filePath is built by StorageService.GetFilePath from the stored record path, which is server-generated under the storage root.
	if err != nil {
		common.FailWithCode(c, http.StatusInternalServerError, "open_file_failed")
		return
	}
	defer func() { _ = file.Close() }()

	safeName := filepath.Base(strings.NewReplacer("\r", "", "\n", "", "\x00", "").Replace(fileInfo.Name))
	if safeName == "" || safeName == "." || safeName == ".." {
		safeName = "download"
	}
	disposition := mime.FormatMediaType("attachment", map[string]string{"filename": safeName})
	if disposition == "" {
		disposition = "attachment"
	}
	contentType := strings.TrimSpace(fileInfo.ContentType)
	if contentType == "" || strings.ContainsAny(contentType, "\r\n") {
		contentType = "application/octet-stream"
	}

	// Set headers
	c.Header("Content-Description", "File Transfer")
	c.Header("Content-Transfer-Encoding", "binary")
	c.Header("Content-Disposition", disposition)
	c.Header("Content-Type", contentType)

	// Stream file
	_, _ = io.Copy(c.Writer, file)
}

// DeleteFile removes the stored file identified by the path id and its record.
func (h *FileDistHandler) DeleteFile(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}

	if err := h.storageServiceFor(c).DeleteFile(id, common.GetDataScope(c)); err != nil {
		common.FailWithCode(c, http.StatusInternalServerError, "delete_failed")
		return
	}

	common.Success(c, gin.H{"message": "deleted"})
}

// Distribution Task handlers

// CreateTask registers a distribution task from the request body.
func (h *FileDistHandler) CreateTask(c *gin.Context) {
	var dto DistributionTaskDTO
	if err := c.ShouldBindJSON(&dto); err != nil {
		common.FailWithCode(c, http.StatusBadRequest, "invalid_request")
		return
	}

	createdBy := c.GetString("username")
	var resp *DistributionTaskResponse
	var err error
	if dto.Selection != nil {
		resp, err = h.distributionServiceFor(c).CreateAuthorizedTask(c.Request.Context(), dto, common.GetUserID(c), createdBy)
	} else if !fileDistScopeUnrestricted(common.GetDataScope(c)) {
		// Restricted roles must authorise targets through the CMDB selection
		// contract; the legacy path has no ownership or scope checks.
		common.FailWithCode(c, http.StatusForbidden, "permission.denied")
		return
	} else {
		resp, err = h.distributionServiceFor(c).CreateTask(dto, createdBy)
	}
	if err != nil {
		failFileDistTaskError(c, err, http.StatusInternalServerError, "create_failed")
		return
	}

	common.Success(c, resp)
}

// ListTasks returns distribution tasks matching the query.
func (h *FileDistHandler) ListTasks(c *gin.Context) {
	var query TaskListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.FailWithCode(c, http.StatusBadRequest, "invalid_request")
		return
	}

	resp, err := h.distributionServiceFor(c).ListTasks(query, common.GetDataScope(c))
	if err != nil {
		common.FailWithCode(c, http.StatusInternalServerError, "list_failed")
		return
	}

	common.Success(c, resp)
}

// GetTask returns one distribution task by id.
func (h *FileDistHandler) GetTask(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}

	resp, err := h.distributionServiceFor(c).GetTaskByID(id, common.GetDataScope(c))
	if err != nil {
		failFileDistTaskRead(c, err, "get_task_failed")
		return
	}

	common.Success(c, resp)
}

// StartTask begins distributing the file of the task identified by the path id.
func (h *FileDistHandler) StartTask(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}
	if err := h.distributionServiceFor(c).StartTask(id, common.GetDataScope(c)); err != nil {
		failFileDistTaskError(c, err, http.StatusConflict, "start_failed")
		return
	}
	common.Success(c, gin.H{"started": true})
}

// GetTaskTargets returns the per-target state of a distribution task.
func (h *FileDistHandler) GetTaskTargets(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}

	targets, err := h.distributionServiceFor(c).GetTaskTargets(id, common.GetDataScope(c))
	if err != nil {
		failFileDistTaskRead(c, err, "get_targets_failed")
		return
	}

	common.Success(c, gin.H{"items": targets})
}

// GetTaskEvents returns the recorded events of a distribution task.
func (h *FileDistHandler) GetTaskEvents(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}
	events, err := h.distributionServiceFor(c).GetTaskEvents(id, common.GetDataScope(c))
	if err != nil {
		failFileDistTaskRead(c, err, "get_events_failed")
		return
	}
	common.Success(c, events)
}

func failFileDistTaskRead(c *gin.Context, err error, fallback string) {
	if errors.Is(err, gorm.ErrRecordNotFound) {
		common.FailWithCode(c, http.StatusNotFound, "not_found")
		return
	}
	common.FailWithCode(c, http.StatusInternalServerError, fallback)
}

// GetTaskProgress streams task progress updates to the caller.
func (h *FileDistHandler) GetTaskProgress(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}
	resp, err := h.distributionServiceFor(c).GetTaskProgress(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithCode(c, http.StatusNotFound, "not_found")
		return
	}
	common.Success(c, resp)
}

// DeleteTask removes a distribution task and its target records after it has
// reached a terminal state. Active transfers must be cancelled first.
func (h *FileDistHandler) DeleteTask(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}
	if err := h.distributionServiceFor(c).DeleteTask(id, common.GetDataScope(c)); err != nil {
		common.FailWithCode(c, http.StatusConflict, "delete_failed")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}

// CancelTask stops the running task identified by the path id.
func (h *FileDistHandler) CancelTask(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}

	if err := h.distributionServiceFor(c).CancelTask(id, common.GetDataScope(c)); err != nil {
		failFileDistTaskError(c, err, http.StatusInternalServerError, "cancel_failed")
		return
	}

	common.Success(c, gin.H{"message": "cancelled"})
}

// RetryTask re-runs the targets that failed in the task identified by the path id.
func (h *FileDistHandler) RetryTask(c *gin.Context) {
	id, ok := parseUintIDParam(c, "id")
	if !ok {
		return
	}

	if err := h.distributionServiceFor(c).RetryTask(id, common.GetDataScope(c)); err != nil {
		failFileDistTaskError(c, err, http.StatusInternalServerError, "retry_failed")
		return
	}

	common.Success(c, gin.H{"message": "retrying"})
}

// The locked common resolver excludes camel-case segments. Preserve only
// declared lifecycle keys explicitly and keep typed error classes authoritative.
func failFileDistTaskError(c *gin.Context, err error, status int, fallback string) {
	message := common.ResolveErrorMessageKey(err, fallback)
	switch key := common.ErrMessage(err); key {
	case executionInterruptedKey, "business.filedist.task.transferFailed":
		message = key
	case "business.filedist.task.executionBusy", "business.filedist.task.notDue", "business.filedist.task.notCancellable":
		message, status = key, http.StatusConflict
	case "business.filedist.task.invalidContext":
		message, status = key, http.StatusBadRequest
	}
	switch {
	case errors.Is(err, common.ErrForbidden):
		status = http.StatusForbidden
	case errors.Is(err, common.ErrUnauthorized):
		status = http.StatusUnauthorized
	case errors.Is(err, common.ErrBadRequest):
		status = http.StatusBadRequest
	case errors.Is(err, common.ErrNotFound):
		status = http.StatusNotFound
	case errors.Is(err, common.ErrConflict):
		status = http.StatusConflict
	}
	common.FailWithCode(c, status, message)
}
