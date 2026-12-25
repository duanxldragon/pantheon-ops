package label

import (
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
)

type LabelHandler struct {
	service *LabelService
}

func failLabelError(c *gin.Context, err error, fallback string) {
	key := strings.TrimSpace(common.ErrMessage(err))
	if strings.HasPrefix(key, "business.cmdb.") {
		common.Fail(c, common.CodeError, key)
		return
	}
	common.FailWithError(c, common.CodeError, err, fallback)
}

// NewLabelHandler builds the label HTTP handler over the given service.
func NewLabelHandler(service *LabelService) *LabelHandler {
	return &LabelHandler{service: service}
}

// svc binds the request tenant to the service. Every handler goes through it so
// a request can never reach the unfiltered receiver by calling it directly.
func (h *LabelHandler) svc(c *gin.Context) *LabelService {
	return h.service.WithTenantContext(tenant.FromGin(c))
}

func (h *LabelHandler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/labels", h.List)
	r.GET("/labels/options", h.ListOptions)
	r.GET("/labels/export", h.Export)
	r.GET("/labels/import-template", h.DownloadImportTemplate)
	r.POST("/labels/import", h.Import)
	r.POST("/labels", h.Create)
	r.PUT("/labels/:id", h.Update)
	r.DELETE("/labels/:id", h.Delete)
}

func (h *LabelHandler) List(c *gin.Context) {
	var query LabelSchemaQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	items, err := h.svc(c).List(query)
	if err != nil {
		failLabelError(c, err, msgRequestFailed)
		return
	}
	common.Success(c, items)
}

func (h *LabelHandler) ListOptions(c *gin.Context) {
	var query LabelSchemaQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	items, err := h.svc(c).ListOptions(query)
	if err != nil {
		failLabelError(c, err, msgRequestFailed)
		return
	}
	common.Success(c, items)
}

func (h *LabelHandler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "新建主机标签", common.BusinessInsert)

	var req CreateLabelSchemaRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.svc(c).Create(req)
	if err != nil {
		failLabelError(c, err, msgRequestFailed)
		return
	}
	common.Success(c, resp)
}

func (h *LabelHandler) Update(c *gin.Context) {
	common.SetAuditMetadata(c, "编辑主机标签", common.BusinessUpdate)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req UpdateLabelSchemaRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	// gorm-sql-literal:allow h.svc(c).Update 是业务 service 方法（标签更新），不是 GORM 链式调用；id 来自路径参数且经 ParseUint 校验
	resp, err := h.svc(c).Update(id, req)
	if err != nil {
		failLabelError(c, err, msgRequestFailed)
		return
	}
	common.Success(c, resp)
}

func (h *LabelHandler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "删除主机标签", common.BusinessDelete)

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if err := h.svc(c).Delete(id); err != nil {
		failLabelError(c, err, msgRequestFailed)
		return
	}
	common.Success(c, nil)
}

// Export writes visible CMDB label schemas as CSV.
func (h *LabelHandler) Export(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.label.export.title", common.BusinessExport)

	var query LabelSchemaQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}

	file, err := h.svc(c).Export(query, common.GetDataScope(c))
	if err != nil {
		common.Fail(c, common.CodeError, msgRequestFailed)
		return
	}
	_ = impexp.WriteCSV(c, *file)
}

// DownloadImportTemplate writes the CMDB label import template.
func (h *LabelHandler) DownloadImportTemplate(c *gin.Context) {
	file := h.svc(c).BuildImportTemplate()
	_ = impexp.WriteCSV(c, *file)
}

// Import creates or updates CMDB label schemas from an uploaded CSV.
func (h *LabelHandler) Import(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.label.import.title", common.BusinessImport)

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
	result, err := h.svc(c).Import(records, createdBy)
	if err != nil {
		common.Fail(c, common.CodeError, msgRequestFailed)
		return
	}
	common.Success(c, result)
}
