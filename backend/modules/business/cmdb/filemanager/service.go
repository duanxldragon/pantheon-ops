package filemanager

import (
	"context"
	"errors"
	"io"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

const (
	kindList     = "files.list"
	kindDownload = "files.download"
	kindUpload   = "files.upload"
	kindMkdir    = "files.mkdir"
	kindRename   = "files.rename"
	kindDelete   = "files.delete"
)

// HostResolver authorizes a host inside the caller's tenant and DataScope.
type HostResolver interface {
	ResolveRemoteTarget(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*host.RemoteTarget, error)
}

// Service authorizes host access and delegates streaming file operations to
// the shared RemoteFileProvider while recording failed authorization events.
type Service struct {
	hosts  HostResolver
	files  remoteaccess.RemoteFileProvider
	events remoteaccess.EventSink
	limits remoteaccess.Limits
}

// NewService builds the file manager business service.
func NewService(hosts HostResolver, files remoteaccess.RemoteFileProvider, events remoteaccess.EventSink, limits remoteaccess.Limits) *Service {
	if events == nil {
		events = remoteaccess.NoopEventSink{}
	}
	return &Service{hosts: hosts, files: files, events: events, limits: limits.WithDefaults()}
}

// Limits returns the normalized limits used by this service.
func (s *Service) Limits() remoteaccess.Limits {
	if s == nil {
		return remoteaccess.DefaultLimits()
	}
	return s.limits
}

func safeEventPath(raw string) string {
	var b strings.Builder
	for _, r := range raw {
		if r < 0x20 || r == 0x7f {
			b.WriteByte('?')
			continue
		}
		b.WriteRune(r)
	}
	value := b.String()
	if len(value) > 512 {
		value = value[:512]
	}
	return value
}

type fileCall struct {
	ctx       context.Context
	tenantID  uint64
	userID    uint64
	hostID    uint64
	dataScope *common.DataScopeReq
}

type eventContext struct {
	kind       string
	rawPath    string
	targetPath string
}

func (s *Service) recordAuthFailure(call fileCall, event eventContext, err error) {
	key := errorKey(err)
	result := remoteaccess.ResultFailed
	switch key {
	case remoteaccess.KeyTimeout:
		result = remoteaccess.ResultTimeout
	case remoteaccess.KeyCancelled:
		result = remoteaccess.ResultCancelled
	case "business.cmdb.host.notFound", "permission.denied":
		result = remoteaccess.ResultRejected
	}
	ctx := call.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	writeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	s.events.Record(writeCtx, remoteaccess.Event{
		TenantID:   call.tenantID,
		HostID:     call.hostID,
		Actor:      strconv.FormatUint(call.userID, 10),
		Kind:       event.kind,
		Operation:  event.kind,
		Path:       safeEventPath(event.rawPath),
		TargetPath: safeEventPath(event.targetPath),
		Result:     result,
		ErrorKey:   key,
	})
}

func (s *Service) target(call fileCall, event eventContext) (remoteaccess.Target, error) {
	if s == nil || s.files == nil || s.hosts == nil {
		return remoteaccess.Target{}, remoteaccess.ErrFileOperationFailed
	}
	resolved, err := s.hosts.ResolveRemoteTarget(call.ctx, call.hostID, call.dataScope)
	if err != nil {
		s.recordAuthFailure(call, event, err)
		return remoteaccess.Target{}, err
	}
	evTenant := resolved.TenantID
	if evTenant == 0 {
		evTenant = call.tenantID
	}
	if resolved.HostID == 0 {
		err = errors.New("business.cmdb.host.notFound")
		s.recordAuthFailure(call, event, err)
		return remoteaccess.Target{}, err
	}
	return remoteaccess.Target{
		TenantID:           evTenant,
		HostID:             resolved.HostID,
		Hostname:           resolved.Hostname,
		Address:            resolved.Address,
		HostKeyFingerprint: resolved.HostKeyFingerprint,
		BusinessScopeID:    resolved.BusinessScopeID,
		CredentialRefID:    resolved.CredentialRefID,
		DataScope:          call.dataScope,
	}, nil
}

// List returns one directory listing for an authorized host.
func (s *Service) List(ctx context.Context, tenantID, userID, hostID uint64, rawPath string, dataScope *common.DataScopeReq) (remoteaccess.FileList, error) {
	call := fileCall{ctx: ctx, tenantID: tenantID, userID: userID, hostID: hostID, dataScope: dataScope}
	target, err := s.target(call, eventContext{kind: kindList, rawPath: rawPath})
	if err != nil {
		return remoteaccess.FileList{}, err
	}
	return s.files.List(ctx, target, strconv.FormatUint(userID, 10), rawPath)
}

// Download opens a streaming file download for an authorized host.
func (s *Service) Download(ctx context.Context, tenantID, userID, hostID uint64, rawPath string, dataScope *common.DataScopeReq) (*remoteaccess.FileDownload, error) {
	call := fileCall{ctx: ctx, tenantID: tenantID, userID: userID, hostID: hostID, dataScope: dataScope}
	target, err := s.target(call, eventContext{kind: kindDownload, rawPath: rawPath})
	if err != nil {
		return nil, err
	}
	return s.files.Download(ctx, target, strconv.FormatUint(userID, 10), rawPath)
}

// UploadRequest describes one raw stream upload to an authorized host.
type UploadRequest struct {
	TenantID  uint64
	UserID    uint64
	HostID    uint64
	RawPath   string
	Body      io.Reader
	SizeHint  int64
	Overwrite bool
	DataScope *common.DataScopeReq
	Context   context.Context
}

// Upload streams one raw body to an authorized host with bounded size and
// optional explicit overwrite.
func (s *Service) Upload(req UploadRequest) (remoteaccess.FileInfo, error) {
	call := fileCall{ctx: req.Context, tenantID: req.TenantID, userID: req.UserID, hostID: req.HostID, dataScope: req.DataScope}
	target, err := s.target(call, eventContext{kind: kindUpload, rawPath: req.RawPath})
	if err != nil {
		return remoteaccess.FileInfo{}, err
	}
	return s.files.Upload(req.Context, target, strconv.FormatUint(req.UserID, 10), req.RawPath, req.Body, req.SizeHint, req.Overwrite)
}

// Mkdir creates one directory on an authorized host.
func (s *Service) Mkdir(ctx context.Context, tenantID, userID, hostID uint64, rawPath string, dataScope *common.DataScopeReq) error {
	call := fileCall{ctx: ctx, tenantID: tenantID, userID: userID, hostID: hostID, dataScope: dataScope}
	target, err := s.target(call, eventContext{kind: kindMkdir, rawPath: rawPath})
	if err != nil {
		return err
	}
	return s.files.Mkdir(ctx, target, strconv.FormatUint(userID, 10), rawPath)
}

// Rename moves one path on an authorized host without overwriting a target.
func (s *Service) Rename(ctx context.Context, tenantID, userID, hostID uint64, fromPath, toPath string, dataScope *common.DataScopeReq) error {
	call := fileCall{ctx: ctx, tenantID: tenantID, userID: userID, hostID: hostID, dataScope: dataScope}
	target, err := s.target(call, eventContext{kind: kindRename, rawPath: fromPath, targetPath: toPath})
	if err != nil {
		return err
	}
	return s.files.Rename(ctx, target, strconv.FormatUint(userID, 10), fromPath, toPath)
}

// Delete deletes one regular file or empty directory on an authorized host.
func (s *Service) Delete(ctx context.Context, tenantID, userID, hostID uint64, rawPath string, dataScope *common.DataScopeReq) error {
	call := fileCall{ctx: ctx, tenantID: tenantID, userID: userID, hostID: hostID, dataScope: dataScope}
	target, err := s.target(call, eventContext{kind: kindDelete, rawPath: rawPath})
	if err != nil {
		return err
	}
	return s.files.Delete(ctx, target, strconv.FormatUint(userID, 10), rawPath)
}

func errorKey(err error) string {
	if err == nil {
		return ""
	}
	if key := remoteaccess.KeyOf(err); key != "" {
		return key
	}
	message := strings.TrimSpace(common.ErrMessage(err))
	if strings.HasPrefix(message, "business.") || strings.HasPrefix(message, "common.") || strings.HasPrefix(message, "permission.") {
		return message
	}
	return ""
}
