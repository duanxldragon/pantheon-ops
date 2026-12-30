package bizscope

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/impexp"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	msgParamInvalid        = "param.invalid"
	bizScopeAuditUpdateKey = "business.bizscope.audit.update"
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// svc binds the request tenant to the service. Every handler goes through it so
// a request can never reach the unfiltered receiver by calling it directly.
func (h *Handler) svc(c *gin.Context) *Service {
	return h.service.WithTenantContext(tenant.FromGin(c))
}

func (h *Handler) List(c *gin.Context) {
	var query BizScopeListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	items, err := h.svc(c).List(&query, common.GetDataScope(c))
	if err != nil {
		failBizScopeError(c, err)
		return
	}
	common.Success(c, items)
}

func (h *Handler) Options(c *gin.Context) {
	items, err := h.svc(c).ListOptions(common.GetDataScope(c))
	if err != nil {
		failBizScopeError(c, err)
		return
	}
	common.Success(c, items)
}

func (h *Handler) Detail(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	item, serviceErr := h.svc(c).Get(id, common.GetDataScope(c))
	if serviceErr != nil {
		failBizScopeError(c, serviceErr)
		return
	}
	common.Success(c, item)
}

func (h *Handler) Hosts(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	items, serviceErr := h.svc(c).ListBoundHosts(id, common.GetDataScope(c))
	if serviceErr != nil {
		failBizScopeError(c, serviceErr)
		return
	}
	common.Success(c, items)
}

func (h *Handler) AvailableHosts(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	items, serviceErr := h.svc(c).ListAvailableHosts(id, common.GetDataScope(c))
	if serviceErr != nil {
		failBizScopeError(c, serviceErr)
		return
	}
	common.Success(c, items)
}

func (h *Handler) BindHosts(c *gin.Context) {
	common.SetAuditMetadata(c, bizScopeAuditUpdateKey, common.BusinessUpdate)
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	var req BindBizScopeHostsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if serviceErr := h.svc(c).BindHosts(id, req.HostIDs, common.GetDataScope(c)); serviceErr != nil {
		failBizScopeError(c, serviceErr)
		return
	}
	common.Success(c, gin.H{"bound": true})
}

func (h *Handler) UnbindHost(c *gin.Context) {
	common.SetAuditMetadata(c, bizScopeAuditUpdateKey, common.BusinessUpdate)
	scopeID, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	hostID, err := strconv.ParseUint(c.Param("hostId"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if serviceErr := h.svc(c).UnbindHost(scopeID, hostID, common.GetDataScope(c)); serviceErr != nil {
		failBizScopeError(c, serviceErr)
		return
	}
	common.Success(c, gin.H{"unbound": true})
}

func (h *Handler) Create(c *gin.Context) {
	common.SetAuditMetadata(c, "business.bizscope.audit.create", common.BusinessInsert)
	var req CreateBizScopeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	item, serviceErr := h.svc(c).Create(&req, common.GetDataScope(c))
	if serviceErr != nil {
		failBizScopeError(c, serviceErr)
		return
	}
	common.Success(c, item)
}

func (h *Handler) Update(c *gin.Context) {
	common.SetAuditMetadata(c, bizScopeAuditUpdateKey, common.BusinessUpdate)
	var req UpdateBizScopeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	item, serviceErr := h.svc(c).Update(id, &req, common.GetDataScope(c))
	if serviceErr != nil {
		failBizScopeError(c, serviceErr)
		return
	}
	common.Success(c, item)
}

func (h *Handler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "business.bizscope.audit.delete", common.BusinessDelete)
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if serviceErr := h.svc(c).Delete(id, common.GetDataScope(c)); serviceErr != nil {
		failBizScopeError(c, serviceErr)
		return
	}
	common.Success(c, gin.H{"deleted": true})
}

// Export writes visible business scopes as CSV.
func (h *Handler) Export(c *gin.Context) {
	common.SetAuditMetadata(c, "bizscope.export.title", common.BusinessExport)

	var query BizScopeListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	file, err := h.svc(c).Export(query, common.GetDataScope(c))
	if err != nil {
		common.Fail(c, common.CodeError, "bizscope.export_failed")
		return
	}
	_ = impexp.WriteCSV(c, *file)
}

// DownloadImportTemplate writes the business-scope import template.
func (h *Handler) DownloadImportTemplate(c *gin.Context) {
	file := h.svc(c).BuildImportTemplate()
	_ = impexp.WriteCSV(c, *file)
}

// Import creates or updates business scopes from an uploaded CSV.
func (h *Handler) Import(c *gin.Context) {
	common.SetAuditMetadata(c, "bizscope.import.title", common.BusinessImport)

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
	defer func() { _ = file.Close() }()
	records, err := impexp.ReadCSV(file)
	if err != nil {
		common.Fail(c, common.CodeParamInvalid, "import.file.invalid_csv")
		return
	}
	createdBy := strconv.FormatUint(common.GetUserID(c), 10)
	result, err := h.svc(c).Import(records, createdBy, common.GetDataScope(c))
	if err != nil {
		common.Fail(c, common.CodeError, "bizscope.import_failed")
		return
	}
	common.Success(c, result)
}

func failBizScopeError(c *gin.Context, err error) {
	common.Fail(c, bizScopeErrorCode(err), resolveBizScopeErrorKey(err))
}

func bizScopeErrorCode(err error) int {
	if err == nil {
		return common.CodeError
	}
	if code := common.CodeForError(err); code != common.CodeError {
		return code
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return common.CodeNotFound
	}
	switch common.ErrMessage(err) {
	case msgParamInvalid, envStatusInvalid, envCodeInvalid, envNameRequired, envStatusRequired, envTypeInvalid, envTypeRequired:
		return common.CodeParamInvalid
	case "permission.denied":
		return common.CodeForbidden
	case bizScopeNotFoundKey, envNotFoundKey:
		return common.CodeNotFound
	case bizScopeCodeExistsKey, bizScopeInUseKey, envCodeExistsKey, envAmbiguousKey:
		return http.StatusConflict
	default:
		return common.CodeError
	}
}

func resolveBizScopeErrorKey(err error) string {
	switch message := common.ErrMessage(err); message {
	case bizScopeCodeExistsKey, bizScopeInUseKey, bizScopeNotFoundKey, msgParamInvalid,
		"permission.denied",
		envCodeExistsKey, envNotFoundKey, envAmbiguousKey, envStatusInvalid, envCodeInvalid, envNameRequired, envStatusRequired, envTypeInvalid, envTypeRequired:
		return message
	default:
		return "request.failed"
	}
}
