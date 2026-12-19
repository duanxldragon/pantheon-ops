package host

import (
	"errors"
	"strconv"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/impexp"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const (
	msgParamInvalid = "common.param_invalid"
	hostIDRoute     = "/hosts/:id"
)

type HostHandler struct {
	service *HostService
}

// NewHostHandler builds the host HTTP handler over the given service.
func NewHostHandler(service *HostService) *HostHandler {
	return &HostHandler{service: service}
}

// svc binds the request tenant to the service. Every handler goes through it so
// a request can never reach the unfiltered receiver by calling it directly.
func (h *HostHandler) svc(c *gin.Context) *HostService {
	return h.service.WithTenantContext(tenant.FromGin(c))
}

func (h *HostHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/hosts", h.List)
	r.GET("/hosts/export", h.Export)
	r.GET("/hosts/import-template", h.DownloadImportTemplate)
	r.GET(hostIDRoute, h.GetByID)
	r.POST("/hosts", h.Create)
	r.POST("/hosts/import/preview", h.PreviewImport)
	r.POST("/hosts/import", h.Import)
	r.PUT(hostIDRoute, h.Update)
	r.DELETE(hostIDRoute, h.Delete)
	r.POST("/hosts/:id/collect", h.Collect)
	r.PATCH("/hosts/:id/status", h.UpdateStatus)
	r.PATCH("/hosts/:id/state", h.TransitionState)
}

func (h *HostHandler) List(c *gin.Context) {
	var query HostListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).List(query, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "cmdbhost.list_failed")
		return
	}
	common.Success(c, resp)
}

// Export writes visible CMDB hosts as CSV.
func (h *HostHandler) Export(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.export.title", common.BusinessExport)

	var query HostListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	file, err := h.svc(c).Export(query, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "cmdbhost.export_failed")
		return
	}
	_ = impexp.WriteCSV(c, *file)
}

// DownloadImportTemplate writes the CMDB host import template.
func (h *HostHandler) DownloadImportTemplate(c *gin.Context) {
	file := h.svc(c).BuildImportTemplate()
	_ = impexp.WriteCSV(c, *file)
}

// PreviewImport validates an uploaded host CSV and returns create/update counts
// plus row errors without writing any data.
func (h *HostHandler) PreviewImport(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.import.preview.title", common.BusinessOther)

	records, ok := readHostImportCSV(c)
	if !ok {
		return
	}
	preview, err := h.svc(c).Preview(records, common.GetDataScope(c))
	if err != nil {
		common.Fail(c, common.CodeError, "cmdbhost.import_failed")
		return
	}
	common.Success(c, preview)
}

// Import creates or updates CMDB hosts from an uploaded CSV.
func (h *HostHandler) Import(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.import.title", common.BusinessImport)

	records, ok := readHostImportCSV(c)
	if !ok {
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	result, err := h.svc(c).Import(records, common.GetDataScope(c), createdBy)
	if err != nil {
		common.Fail(c, common.CodeError, "cmdbhost.import_failed")
		return
	}
	common.Success(c, result)
}

func readHostImportCSV(c *gin.Context) ([][]string, bool) {
	fileHeader, err := c.FormFile("file")
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, "import.file.required")
		return nil, false
	}
	file, err := fileHeader.Open()
	if err != nil {
		common.Fail(c, common.CodeError, "import.file.read.error")
		return nil, false
	}
	defer func() { _ = file.Close() }()
	records, err := impexp.ReadCSV(file)
	if err != nil {
		if errors.Is(err, impexp.ErrTooManyRows) {
			common.Fail(c, common.CodeParamInvalid, "import.error.too_many_rows")
			return nil, false
		}
		common.Fail(c, common.CodeParamInvalid, "import.file.invalid_csv")
		return nil, false
	}
	return records, true
}

func (h *HostHandler) GetByID(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).GetByID(id, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "cmdbhost.not_found")
		return
	}
	common.Success(c, resp)
}

func (h *HostHandler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "新建主机资产", common.BusinessInsert)

	var req CreateHostRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	dataScope := common.GetDataScope(c)
	if req.DeptID == 0 && dataScope != nil && dataScope.DeptID > 0 {
		req.DeptID = dataScope.DeptID
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	resp, err := h.svc(c).Create(req, createdBy, dataScope)
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "cmdbhost.create_failed")
		return
	}
	common.Success(c, resp)
}

func (h *HostHandler) Update(c *gin.Context) {
	common.SetAuditMetadata(c, "编辑主机资产", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req UpdateHostRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	updatedBy := strconv.FormatUint(common.GetUserID(c), 10)
	resp, err := h.svc(c).Update(id, req, updatedBy, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "cmdbhost.update_failed")
		return
	}
	common.Success(c, resp)
}

func (h *HostHandler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "删除主机资产", common.BusinessDelete)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if err := h.svc(c).Delete(id, common.GetDataScope(c)); err != nil {
		common.FailWithError(c, common.CodeError, err, "cmdbhost.delete_failed")
		return
	}
	common.Success(c, nil)
}

func (h *HostHandler) Collect(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.collect.title", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req CollectRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).Collect(id, req, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "cmdbhost.collect_failed")
		return
	}
	common.Success(c, resp)
}

func (h *HostHandler) UpdateStatus(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.status.update.title", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req UpdateStatusRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if err := h.svc(c).UpdateStatus(id, req.Status, common.GetDataScope(c)); err != nil {
		common.FailWithError(c, common.CodeError, err, "cmdbhost.status_failed")
		return
	}
	common.Success(c, nil)
}

// TransitionState applies a host lifecycle or connectivity transition.
func (h *HostHandler) TransitionState(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.state.update.title", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req HostStateTransitionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	actor := strconv.FormatUint(common.GetUserID(c), 10)
	resp, err := h.svc(c).TransitionState(id, req, actor, common.GetDataScope(c))
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "cmdbhost.state.update_failed")
		return
	}
	common.Success(c, resp)
}
