package group

import (
	"encoding/json"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/impexp"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const (
	msgParamInvalid  = "common.param_invalid"
	msgRequestFailed = "request.failed"
	groupIDRoute     = "/groups/:id"
)

type GroupHandler struct {
	svc *GroupService
}

func failGroupError(c *gin.Context, err error, fallback string) {
	key := strings.TrimSpace(common.ErrMessage(err))
	if strings.HasPrefix(key, "business.cmdb.") {
		common.Fail(c, common.CodeError, key)
		return
	}
	common.FailWithError(c, common.CodeError, err, fallback)
}

func NewGroupHandler(svc *GroupService) *GroupHandler {
	return &GroupHandler{svc: svc}
}

func (h *GroupHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/groups", h.List)
	r.GET("/groups/export", h.Export)
	r.POST("/groups/import", h.Import)
	r.GET("/groups/import-template", h.DownloadImportTemplate)
	r.GET(groupIDRoute, h.GetByID)
	r.GET("/groups/:id/members", h.GetMembers)
	r.POST("/groups", h.Create)
	r.PUT(groupIDRoute, h.Update)
	r.DELETE(groupIDRoute, h.Delete)
}

func (h *GroupHandler) List(c *gin.Context) {
	items, err := h.svc.WithTenantContext(tenant.FromGin(c)).List(common.GetDataScope(c))
	if err != nil {
		failGroupError(c, err, msgRequestFailed)
		return
	}
	common.Success(c, items)
}

func (h *GroupHandler) GetByID(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc.WithTenantContext(tenant.FromGin(c)).GetByID(id, common.GetDataScope(c))
	if err != nil {
		failGroupError(c, err, "business.cmdb.group.notFound")
		return
	}
	common.Success(c, resp)
}

func (h *GroupHandler) GetMembers(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	members, group, err := h.svc.WithTenantContext(tenant.FromGin(c)).GetMembers(id, common.GetDataScope(c))
	if err != nil {
		failGroupError(c, err, "business.cmdb.group.notFound")
		return
	}
	memberMaps := make([]HostResponse, len(members))
	for i, m := range members {
		memberMaps[i] = hostToResponse(&m)
	}
	common.Success(c, GroupMemberListResponse{GroupID: group.ID, GroupName: group.Name, Members: memberMaps})
}

func (h *GroupHandler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "新建主机分组", common.BusinessInsert)

	var req CreateGroupRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc.WithTenantContext(tenant.FromGin(c)).Create(req, common.GetDataScope(c))
	if err != nil {
		failGroupError(c, err, msgRequestFailed)
		return
	}
	common.Success(c, resp)
}

func (h *GroupHandler) Update(c *gin.Context) {
	common.SetAuditMetadata(c, "编辑主机分组", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req UpdateGroupRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc.WithTenantContext(tenant.FromGin(c)).Update(id, req, common.GetDataScope(c))
	if err != nil {
		failGroupError(c, err, msgRequestFailed)
		return
	}
	common.Success(c, resp)
}

func (h *GroupHandler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "删除主机分组", common.BusinessDelete)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if err := h.svc.WithTenantContext(tenant.FromGin(c)).Delete(id); err != nil {
		failGroupError(c, err, msgRequestFailed)
		return
	}
	common.Success(c, nil)
}

// Export writes the visible CMDB groups as CSV.
func (h *GroupHandler) Export(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.group.export.title", common.BusinessExport)

	file, err := h.svc.WithTenantContext(tenant.FromGin(c)).Export(common.GetDataScope(c))
	if err != nil {
		common.Fail(c, common.CodeError, msgRequestFailed)
		return
	}
	_ = impexp.WriteCSV(c, *file)
}

// Import creates or updates CMDB groups from an uploaded CSV.
func (h *GroupHandler) Import(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.group.import.title", common.BusinessImport)

	fileHeader, err := c.FormFile("file")
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, "import.file.required")
		return
	}
	file, err := fileHeader.Open()
	if err != nil {
		common.Fail(c, common.CodeError, "import.file.read.error")
		return
	}
	records, err := impexp.ReadCSV(file)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, "import.file.invalid_csv")
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	result, err := h.svc.WithTenantContext(tenant.FromGin(c)).Import(records, createdBy)
	if err != nil {
		common.Fail(c, common.CodeError, msgRequestFailed)
		return
	}
	common.Success(c, result)
}

// DownloadImportTemplate writes the CMDB group import template.
func (h *GroupHandler) DownloadImportTemplate(c *gin.Context) {
	file := h.svc.BuildImportTemplate()
	_ = impexp.WriteCSV(c, *file)
}

func hostToResponse(h *Host) HostResponse {
	var labels []LabelEntry
	if len(h.LabelValues) > 0 {
		_ = json.Unmarshal(h.LabelValues, &labels)
	}
	if labels == nil {
		labels = []LabelEntry{}
	}
	return HostResponse{
		ID:          h.ID,
		Hostname:    h.Hostname,
		IP:          h.IP,
		Status:      h.Status,
		OS:          h.OS,
		OSVersion:   h.OSVersion,
		CPUCores:    h.CPUCores,
		MemoryGB:    h.MemoryGB,
		DiskGB:      h.DiskGB,
		DeptID:      h.DeptID,
		LabelValues: labels,
	}
}
