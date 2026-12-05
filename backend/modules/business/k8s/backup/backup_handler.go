package backup

import (
	"strconv"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const msgParamInvalid = "common.param_invalid"

// BackupHandler handles Velero backup HTTP requests.
//
//nolint:revive // the exported handler name keeps the backup domain prefix for API clarity.
type BackupHandler struct {
	svc *BackupService
}

// NewBackupHandler creates a new handler.
func NewBackupHandler(service *BackupService) *BackupHandler {
	return &BackupHandler{svc: service}
}

// service binds the request tenant to the backup service.
func (h *BackupHandler) service(c *gin.Context) *BackupService {
	return h.svc.WithTenantContext(tenant.FromGin(c))
}

// RegisterRoutes registers all backup routes.
func (h *BackupHandler) RegisterRoutes(r gin.IRoutes) {
	// Velero status
	r.GET("/backup/velero/status", h.GetVeleroStatus)
	// Import live Velero CRDs into the registry.
	r.POST("/backup/sync", h.SyncVeleroResources)

	// Storage locations
	r.POST("/backup/locations", h.CreateStorageLocation)
	r.GET("/backup/locations", h.ListStorageLocations)
	r.GET("/backup/locations/:id", h.GetStorageLocation)
	r.PUT("/backup/locations/:id", h.UpdateStorageLocation)
	r.DELETE("/backup/locations/:id", h.DeleteStorageLocation)

	// Backups
	r.POST("/backup/backups", h.CreateBackup)
	r.GET("/backup/backups", h.ListBackups)
	r.GET("/backup/backups/:id", h.GetBackup)
	r.DELETE("/backup/backups/:id", h.DeleteBackup)

	// Schedules
	r.POST("/backup/schedules", h.CreateSchedule)
	r.GET("/backup/schedules", h.ListSchedules)
	r.GET("/backup/schedules/:id", h.GetSchedule)
	r.PUT("/backup/schedules/:id", h.UpdateSchedule)
	r.DELETE("/backup/schedules/:id", h.DeleteSchedule)
	r.POST("/backup/schedules/:id/pause", h.PauseSchedule)
	r.POST("/backup/schedules/:id/resume", h.ResumeSchedule)

	// Restores
	r.POST("/backup/restores", h.CreateRestore)
	r.GET("/backup/restores", h.ListRestores)
	r.GET("/backup/restores/:id", h.GetRestore)
	r.DELETE("/backup/restores/:id", h.DeleteRestore)
}

// --- Velero Status ---

// GetVeleroStatus reports whether Velero answers on the cluster named by the path id.
func (h *BackupHandler) GetVeleroStatus(c *gin.Context) {
	clusterID, err := strconv.ParseUint(c.Query("clusterId"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	dataScope := common.GetDataScope(c)
	resp, err := h.service(c).GetVeleroStatus(c.Request.Context(), clusterID, dataScope)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.velero_status_failed")
		return
	}
	common.Success(c, resp)
}

// SyncVeleroResources imports backups, schedules, restores and storage
// locations from the target cluster so the workbench reflects Velero itself.
func (h *BackupHandler) SyncVeleroResources(c *gin.Context) {
	clusterID, err := strconv.ParseUint(c.Query("clusterId"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	common.SetAuditMetadata(c, "同步 Velero 集群资源", common.BusinessUpdate)
	resp, err := h.service(c).SyncCluster(c.Request.Context(), clusterID, common.GetDataScope(c), createdBy)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.sync_failed")
		return
	}
	common.Success(c, resp)
}

// --- Storage Location ---

// CreateStorageLocation registers a Velero backup storage location from the request body.
func (h *BackupHandler) CreateStorageLocation(c *gin.Context) {
	var req CreateStorageLocationRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	common.SetAuditMetadata(c, "创建 Velero 存储位置", common.BusinessInsert)

	resp, err := h.service(c).CreateStorageLocation(req, createdBy, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.location_create_failed")
		return
	}
	common.Success(c, resp)
}

// ListStorageLocations returns the registered Velero backup storage locations,
// optionally scoped to the cluster named by the clusterId query parameter.
func (h *BackupHandler) ListStorageLocations(c *gin.Context) {
	clusterID := uint64(0)
	if raw := c.Query("clusterId"); raw != "" {
		parsed, err := strconv.ParseUint(raw, 10, 64)
		if err != nil {
			common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
			return
		}
		clusterID = parsed
	}
	resp, err := h.service(c).ListStorageLocationsByCluster(clusterID, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.location_list_failed")
		return
	}
	common.Success(c, resp)
}

// GetStorageLocation returns one Velero backup storage location by id.
func (h *BackupHandler) GetStorageLocation(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).GetStorageLocation(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.location_get_failed")
		return
	}
	common.Success(c, resp)
}

// UpdateStorageLocation applies the request body to the storage location identified by the path id.
func (h *BackupHandler) UpdateStorageLocation(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req CreateStorageLocationRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	common.SetAuditMetadata(c, "更新 Velero 存储位置", common.BusinessUpdate)

	if err := h.service(c).UpdateStorageLocation(id, req, common.GetDataScope(c)); err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.location_update_failed")
		return
	}
	common.Success(c, gin.H{"updated": true})
}

// DeleteStorageLocation removes the storage location identified by the path id.
func (h *BackupHandler) DeleteStorageLocation(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	common.SetAuditMetadata(c, "删除 Velero 存储位置", common.BusinessDelete)

	if err := h.service(c).DeleteStorageLocation(id, common.GetDataScope(c)); err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.location_delete_failed")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}

// --- Backup ---

// CreateBackup starts a Velero backup from the request body.
func (h *BackupHandler) CreateBackup(c *gin.Context) {
	var req CreateBackupRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	dataScope := common.GetDataScope(c)
	common.SetAuditMetadata(c, "创建 Velero 备份", common.BusinessInsert)

	resp, err := h.service(c).CreateBackup(c.Request.Context(), req, dataScope, createdBy)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.create_failed")
		return
	}
	common.Success(c, resp)
}

// ListBackups returns Velero backups visible in the request data scope.
func (h *BackupHandler) ListBackups(c *gin.Context) {
	var query BackupListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	dataScope := common.GetDataScope(c)
	resp, err := h.service(c).ListBackups(query, dataScope)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.list_failed")
		return
	}
	common.Success(c, resp)
}

// GetBackup returns one Velero backup by id.
func (h *BackupHandler) GetBackup(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).GetBackup(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.get_failed")
		return
	}
	common.Success(c, resp)
}

// DeleteBackup removes the Velero backup identified by the path id.
func (h *BackupHandler) DeleteBackup(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	common.SetAuditMetadata(c, "删除 Velero 备份", common.BusinessDelete)

	if err := h.service(c).DeleteBackup(id, common.GetDataScope(c)); err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.delete_failed")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}

// --- Schedule ---

// CreateSchedule registers a recurring Velero backup from the request body.
func (h *BackupHandler) CreateSchedule(c *gin.Context) {
	var req CreateScheduleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	dataScope := common.GetDataScope(c)
	common.SetAuditMetadata(c, "创建定时备份", common.BusinessInsert)

	resp, err := h.service(c).CreateSchedule(c.Request.Context(), req, dataScope, createdBy)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.schedule_create_failed")
		return
	}
	common.Success(c, resp)
}

// ListSchedules returns the Velero backup schedules visible in the request data scope.
func (h *BackupHandler) ListSchedules(c *gin.Context) {
	var query ScheduleListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	dataScope := common.GetDataScope(c)
	resp, err := h.service(c).ListSchedules(query, dataScope)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.schedule_list_failed")
		return
	}
	common.Success(c, resp)
}

// GetSchedule returns one Velero schedule by id.
func (h *BackupHandler) GetSchedule(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).GetSchedule(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.schedule_get_failed")
		return
	}
	common.Success(c, resp)
}

// UpdateSchedule applies the request body to the Velero schedule identified by the path id.
func (h *BackupHandler) UpdateSchedule(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req CreateScheduleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	common.SetAuditMetadata(c, "更新定时备份", common.BusinessUpdate)

	if err := h.service(c).UpdateSchedule(id, req); err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.schedule_update_failed")
		return
	}
	common.Success(c, gin.H{"updated": true})
}

// DeleteSchedule removes the Velero schedule identified by the path id.
func (h *BackupHandler) DeleteSchedule(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	common.SetAuditMetadata(c, "删除定时备份", common.BusinessDelete)

	if err := h.service(c).DeleteSchedule(id, common.GetDataScope(c)); err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.schedule_delete_failed")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}

// PauseSchedule suspends the Velero schedule identified by the path id.
func (h *BackupHandler) PauseSchedule(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	common.SetAuditMetadata(c, "暂停定时备份", common.BusinessUpdate)

	if err := h.service(c).PauseSchedule(id); err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.schedule_pause_failed")
		return
	}
	common.Success(c, gin.H{"paused": true})
}

// ResumeSchedule re-activates the Velero schedule identified by the path id.
func (h *BackupHandler) ResumeSchedule(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	common.SetAuditMetadata(c, "恢复定时备份", common.BusinessUpdate)

	if err := h.service(c).ResumeSchedule(id); err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.schedule_resume_failed")
		return
	}
	common.Success(c, gin.H{"resumed": true})
}

// --- Restore ---

// CreateRestore starts a Velero restore of a recorded backup.
func (h *BackupHandler) CreateRestore(c *gin.Context) {
	var req CreateRestoreRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	dataScope := common.GetDataScope(c)
	common.SetAuditMetadata(c, "创建 Velero 恢复", common.BusinessInsert)

	resp, err := h.service(c).CreateRestore(c.Request.Context(), req, dataScope, createdBy)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.restore_create_failed")
		return
	}
	common.Success(c, resp)
}

// ListRestores returns the Velero restores visible in the request data scope.
func (h *BackupHandler) ListRestores(c *gin.Context) {
	var query RestoreListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	dataScope := common.GetDataScope(c)
	resp, err := h.service(c).ListRestores(query, dataScope)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.restore_list_failed")
		return
	}
	common.Success(c, resp)
}

// GetRestore returns one Velero restore by id.
func (h *BackupHandler) GetRestore(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service(c).GetRestore(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.restore_get_failed")
		return
	}
	common.Success(c, resp)
}

// DeleteRestore removes the Velero restore identified by the path id.
func (h *BackupHandler) DeleteRestore(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	common.SetAuditMetadata(c, "删除恢复记录", common.BusinessDelete)

	if err := h.service(c).DeleteRestore(id, common.GetDataScope(c)); err != nil {
		common.FailWithError(c, common.CodeError, err, "k8s.backup.restore_delete_failed")
		return
	}
	common.Success(c, gin.H{"deleted": true})
}
