package filemanager

import (
	"context"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/auditpolicy"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

const (
	msgParamInvalid     = "common.param_invalid"
	permissionDeny      = "permission.denied"
	defaultDownloadName = "download"
)

// Handler exposes the CMDB host file manager REST API. Every route runs behind
// Base authentication, tenant resolution, RBAC permission and DataScope
// middleware; handlers additionally fail closed when identity is missing.
type Handler struct {
	service *Service
}

// NewHandler creates the file manager handler over the service.
func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// RegisterRoutes mounts file manager routes on the CMDB business router group.
func (h *Handler) RegisterRoutes(r gin.IRoutes) {
	r.GET("/hosts/:id/files", h.List)
	r.GET("/hosts/:id/files/download", h.Download)
	r.POST("/hosts/:id/files/upload", h.Upload)
	r.POST("/hosts/:id/files/directories", h.Mkdir)
	r.POST("/hosts/:id/files/rename", h.Rename)
	r.DELETE("/hosts/:id/files", h.Delete)
}

func parseID(value string) (uint64, bool) {
	id, err := strconv.ParseUint(strings.TrimSpace(value), 10, 64)
	if err != nil || id == 0 {
		return 0, false
	}
	return id, true
}

func requestIdentity(c *gin.Context) (tenantID, userID uint64, ctx context.Context, ok bool) {
	tenantCtx := tenant.FromGin(c)
	userID = common.GetUserID(c)
	if tenantCtx == nil || userID == 0 {
		return 0, 0, nil, false
	}
	return tenantCtx.TenantID, userID, tenantcontext.With(c.Request.Context(), tenantCtx), true
}

func fileErrorCode(key string) int {
	switch key {
	case remoteaccess.KeyFilePathEscape, remoteaccess.KeyFileSymlinkForbidden,
		remoteaccess.KeyFilePermissionDenied, remoteaccess.KeyFileBusy, permissionDeny:
		return common.CodeForbidden
	case remoteaccess.KeyFileInvalidPath:
		return common.CodeParamInvalid
	case remoteaccess.KeyFileNotFound, "business.cmdb.host.notFound":
		return common.CodeNotFound
	default:
		return common.CodeError
	}
}

func failFileError(c *gin.Context, err error) {
	key := errorKey(err)
	if key == "" {
		key = "request.failed"
	}
	common.Fail(c, fileErrorCode(key), key)
}

func (h *Handler) identity(c *gin.Context) (tenantID, userID uint64, ctx context.Context, hostID uint64, ok bool) {
	if h == nil || h.service == nil {
		common.Fail(c, common.CodeError, "request.failed")
		return 0, 0, nil, 0, false
	}
	hostID, hostOK := parseID(c.Param("id"))
	if !hostOK {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return 0, 0, nil, 0, false
	}
	tenantID, userID, ctx, ok = requestIdentity(c)
	if !ok {
		common.Fail(c, common.CodeForbidden, permissionDeny)
		return 0, 0, nil, 0, false
	}
	return tenantID, userID, ctx, hostID, true
}

// List returns a directory listing for the authorized host.
func (h *Handler) List(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.file.list.title", common.BusinessOther)
	tenantID, userID, ctx, hostID, ok := h.identity(c)
	if !ok {
		return
	}
	remote.SetSafeAuditIdentity(c, tenantID, userID)
	rawPath, present := c.GetQuery("path")
	if !present {
		rawPath = "/"
	}
	list, err := h.service.List(ctx, tenantID, userID, hostID, rawPath, common.GetDataScope(c))
	if err != nil {
		failFileError(c, err)
		return
	}
	common.Success(c, list)
}

// Download streams a remote file with attachment headers and no buffering of
// the whole file in memory.
func (h *Handler) Download(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.file.download.title", common.BusinessOther)
	tenantID, userID, ctx, hostID, ok := h.identity(c)
	if !ok {
		return
	}
	remote.SetSafeAuditIdentity(c, tenantID, userID)
	rawPath, present := c.GetQuery("path")
	if !present || rawPath == "" {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	download, err := h.service.Download(ctx, tenantID, userID, hostID, rawPath, common.GetDataScope(c))
	if err != nil {
		failFileError(c, err)
		return
	}
	defer func() { _ = download.Close() }()
	c.Header("Content-Type", "application/octet-stream")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Content-Disposition", contentDisposition(download.Info.Name))
	if download.Info.Size >= 0 {
		c.Header("Content-Length", strconv.FormatInt(download.Info.Size, 10))
	}
	c.Status(http.StatusOK)
	buffer := make([]byte, 32*1024)
	if _, copyErr := io.CopyBuffer(c.Writer, download.Reader, buffer); copyErr != nil {
		remote.SetSafeAuditOutcome(c, auditpolicy.OutcomeUpstream)
		return
	}
	remote.SetSafeAuditOutcome(c, auditpolicy.OutcomeSuccess)
}

// Upload streams a raw request body to the remote host using a temporary file
// plus atomic rename in the shared provider.
func (h *Handler) Upload(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.file.upload.title", common.BusinessOther)
	tenantID, userID, ctx, hostID, ok := h.identity(c)
	if !ok {
		return
	}
	remote.SetSafeAuditIdentity(c, tenantID, userID)
	rawPath, present := c.GetQuery("path")
	if !present || rawPath == "" {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	overwrite := false
	if raw, exists := c.GetQuery("overwrite"); exists {
		parsed, err := strconv.ParseBool(raw)
		if err != nil {
			common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
			return
		}
		overwrite = parsed
	}
	info, err := h.service.Upload(UploadRequest{
		Context: ctx, TenantID: tenantID, UserID: userID, HostID: hostID, RawPath: rawPath,
		Body: c.Request.Body, SizeHint: c.Request.ContentLength, Overwrite: overwrite,
		DataScope: common.GetDataScope(c),
	})
	if err != nil {
		failFileError(c, err)
		return
	}
	common.Success(c, info)
}

// Mkdir creates one directory at an absolute virtual path.
func (h *Handler) Mkdir(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.file.mkdir.title", common.BusinessOther)
	tenantID, userID, ctx, hostID, ok := h.identity(c)
	if !ok {
		return
	}
	remote.SetSafeAuditIdentity(c, tenantID, userID)
	var req MkdirRequest
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.Path) == "" {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if err := h.service.Mkdir(ctx, tenantID, userID, hostID, req.Path, common.GetDataScope(c)); err != nil {
		failFileError(c, err)
		return
	}
	common.Success(c, nil)
}

// Rename moves a path without overwriting an existing destination.
func (h *Handler) Rename(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.file.rename.title", common.BusinessOther)
	tenantID, userID, ctx, hostID, ok := h.identity(c)
	if !ok {
		return
	}
	remote.SetSafeAuditIdentity(c, tenantID, userID)
	var req RenameRequest
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.From) == "" || strings.TrimSpace(req.To) == "" {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if err := h.service.Rename(ctx, tenantID, userID, hostID, req.From, req.To, common.GetDataScope(c)); err != nil {
		failFileError(c, err)
		return
	}
	common.Success(c, nil)
}

// Delete removes one regular file or one empty directory.
func (h *Handler) Delete(c *gin.Context) {
	common.SetAuditMetadata(c, "cmdb.host.file.delete.title", common.BusinessOther)
	tenantID, userID, ctx, hostID, ok := h.identity(c)
	if !ok {
		return
	}
	remote.SetSafeAuditIdentity(c, tenantID, userID)
	rawPath, present := c.GetQuery("path")
	if !present || rawPath == "" {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if err := h.service.Delete(ctx, tenantID, userID, hostID, rawPath, common.GetDataScope(c)); err != nil {
		failFileError(c, err)
		return
	}
	common.Success(c, nil)
}

func contentDisposition(name string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		name = defaultDownloadName
	}
	var fallback strings.Builder
	for _, r := range name {
		if r < 0x20 || r == 0x7f || r == '"' || r == '\\' || r == '/' || r == ';' || r > 0x7e {
			fallback.WriteByte('_')
			continue
		}
		fallback.WriteRune(r)
	}
	plain := fallback.String()
	if strings.Trim(plain, "_ ") == "" {
		plain = defaultDownloadName
	}
	if len(plain) > 120 {
		plain = plain[:120]
	}
	return `attachment; filename="` + plain + `"; filename*=UTF-8''` + encodeFilenameParam(name)
}

func encodeFilenameParam(value string) string {
	const hexDigits = "0123456789ABCDEF"
	var out strings.Builder
	for i := 0; i < len(value); i++ {
		b := value[i]
		if (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z') || (b >= '0' && b <= '9') ||
			strings.ContainsRune("!#$&+-.^_`|~", rune(b)) {
			out.WriteByte(b)
			continue
		}
		out.WriteByte('%')
		out.WriteByte(hexDigits[b>>4])
		out.WriteByte(hexDigits[b&0x0f])
	}
	if out.Len() == 0 {
		return defaultDownloadName
	}
	return out.String()
}
