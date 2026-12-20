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

func (s *Service) recordAuthFailure(ctx context.Context, tenantID, userID, hostID uint64, kind, rawPath, targetPath string, err error) {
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
	if ctx == nil {
		ctx = context.Background()
	}
	writeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	s.events.Record(writeCtx, remoteaccess.Event{
		TenantID:   tenantID,
		HostID:     hostID,
		Actor:      strconv.FormatUint(userID, 10),
		Kind:       kind,
		Operation:  kind,
		Path:       safeEventPath(rawPath),
		TargetPath: safeEventPath(targetPath),
		Result:     result,
		ErrorKey:   key,
	})
}

func (s *Service) target(ctx context.Context, tenantID, userID, hostID uint64, kind, rawPath, targetPath string, dataScope *common.DataScopeReq) (remoteaccess.Target, error) {
	if s == nil || s.files == nil || s.hosts == nil {
		return remoteaccess.Target{}, remoteaccess.ErrFileOperationFailed
	}
	resolved, err := s.hosts.ResolveRemoteTarget(ctx, hostID, dataScope)
	if err != nil {
		s.recordAuthFailure(ctx, tenantID, userID, hostID, kind, rawPath, targetPath, err)
		return remoteaccess.Target{}, err
	}
	evTenant := resolved.TenantID
	if evTenant == 0 {
		evTenant = tenantID
	}
	if resolved.HostID == 0 {
		err = errors.New("business.cmdb.host.notFound")
		s.recordAuthFailure(ctx, tenantID, userID, hostID, kind, rawPath, targetPath, err)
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
		DataScope:          dataScope,
	}, nil
}

// List returns one directory listing for an authorized host.
func (s *Service) List(ctx context.Context, tenantID, userID, hostID uint64, rawPath string, dataScope *common.DataScopeReq) (remoteaccess.FileList, error) {
	target, err := s.target(ctx, tenantID, userID, hostID, kindList, rawPath, "", dataScope)
	if err != nil {
		return remoteaccess.FileList{}, err
	}
	return s.files.List(ctx, target, strconv.FormatUint(userID, 10), rawPath)
}

// Download opens a streaming file download for an authorized host.
func (s *Service) Download(ctx context.Context, tenantID, userID, hostID uint64, rawPath string, dataScope *common.DataScopeReq) (*remoteaccess.FileDownload, error) {
	target, err := s.target(ctx, tenantID, userID, hostID, kindDownload, rawPath, "", dataScope)
	if err != nil {
		return nil, err
	}
	return s.files.Download(ctx, target, strconv.FormatUint(userID, 10), rawPath)
}

// Upload streams one raw body to an authorized host with bounded size and
// optional explicit overwrite.
func (s *Service) Upload(ctx context.Context, tenantID, userID, hostID uint64, rawPath string, body io.Reader, sizeHint int64, overwrite bool, dataScope *common.DataScopeReq) (remoteaccess.FileInfo, error) {
	target, err := s.target(ctx, tenantID, userID, hostID, kindUpload, rawPath, "", dataScope)
	if err != nil {
		return remoteaccess.FileInfo{}, err
	}
	return s.files.Upload(ctx, target, strconv.FormatUint(userID, 10), rawPath, body, sizeHint, overwrite)
}

// Mkdir creates one directory on an authorized host.
func (s *Service) Mkdir(ctx context.Context, tenantID, userID, hostID uint64, rawPath string, dataScope *common.DataScopeReq) error {
	target, err := s.target(ctx, tenantID, userID, hostID, kindMkdir, rawPath, "", dataScope)
	if err != nil {
		return err
	}
	return s.files.Mkdir(ctx, target, strconv.FormatUint(userID, 10), rawPath)
}

// Rename moves one path on an authorized host without overwriting a target.
func (s *Service) Rename(ctx context.Context, tenantID, userID, hostID uint64, fromPath, toPath string, dataScope *common.DataScopeReq) error {
	target, err := s.target(ctx, tenantID, userID, hostID, kindRename, fromPath, toPath, dataScope)
	if err != nil {
		return err
	}
	return s.files.Rename(ctx, target, strconv.FormatUint(userID, 10), fromPath, toPath)
}

// Delete deletes one regular file or empty directory on an authorized host.
func (s *Service) Delete(ctx context.Context, tenantID, userID, hostID uint64, rawPath string, dataScope *common.DataScopeReq) error {
	target, err := s.target(ctx, tenantID, userID, hostID, kindDelete, rawPath, "", dataScope)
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
