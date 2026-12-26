package remoteaccess

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	iofs "io/fs"
	"net/http"
	"os"
	"path"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

const (
	fileOpDownload = "files.download"
	fileOpUpload   = "files.upload"
	fileOpMkdir    = "files.mkdir"
	fileOpRename   = "files.rename"
	fileOpDelete   = "files.delete"
)

type remoteFile interface {
	io.Reader
	io.Writer
	Close() error
	Chmod(os.FileMode) error
}

type remoteFS interface {
	RealPath(string) (string, error)
	Lstat(string) (os.FileInfo, error)
	Stat(string) (os.FileInfo, error)
	ReadDir(string) ([]os.FileInfo, error)
	OpenRead(string) (remoteFile, error)
	OpenWrite(string, os.FileMode, bool) (remoteFile, error)
	Mkdir(string) error
	RemoveFile(string) error
	RemoveDirectory(string) error
	// Rename is the standard SFTP RENAME operation, which must fail rather
	// than replace an existing destination.
	Rename(string, string) error
	// PosixRename is the posix-rename@openssh.com extension with atomic
	// replace semantics; it is used only for explicit overwrite=true.
	PosixRename(string, string) error
}

type sftpRemoteFile struct {
	file *sftp.File
}

func (f *sftpRemoteFile) Read(p []byte) (int, error)  { return f.file.Read(p) }
func (f *sftpRemoteFile) Write(p []byte) (int, error) { return f.file.Write(p) }
func (f *sftpRemoteFile) Close() error                { return f.file.Close() }
func (f *sftpRemoteFile) Chmod(mode os.FileMode) error {
	return f.file.Chmod(mode)
}

type sftpRemoteFS struct {
	client *sftp.Client
}

func (s *sftpRemoteFS) RealPath(p string) (string, error) { return s.client.RealPath(p) }
func (s *sftpRemoteFS) Lstat(p string) (os.FileInfo, error) {
	return s.client.Lstat(p)
}
func (s *sftpRemoteFS) Stat(p string) (os.FileInfo, error) { return s.client.Stat(p) }
func (s *sftpRemoteFS) ReadDir(p string) ([]os.FileInfo, error) {
	return s.client.ReadDir(p)
}
func (s *sftpRemoteFS) OpenRead(p string) (remoteFile, error) {
	file, err := s.client.OpenFile(p, os.O_RDONLY)
	if err != nil {
		return nil, err
	}
	return &sftpRemoteFile{file: file}, nil
}
func (s *sftpRemoteFS) OpenWrite(p string, mode os.FileMode, exclusive bool) (remoteFile, error) {
	flags := os.O_WRONLY | os.O_CREATE
	if exclusive {
		flags |= os.O_EXCL
	}
	file, err := s.client.OpenFile(p, flags)
	if err != nil {
		return nil, err
	}
	if err := file.Chmod(mode); err != nil {
		_ = file.Close()
		return nil, err
	}
	return &sftpRemoteFile{file: file}, nil
}
func (s *sftpRemoteFS) Mkdir(p string) error           { return s.client.Mkdir(p) }
func (s *sftpRemoteFS) RemoveFile(p string) error      { return s.client.Remove(p) }
func (s *sftpRemoteFS) RemoveDirectory(p string) error { return s.client.RemoveDirectory(p) }
func (s *sftpRemoteFS) Rename(oldPath, newPath string) error {
	return s.client.Rename(oldPath, newPath)
}
func (s *sftpRemoteFS) PosixRename(oldPath, newPath string) error {
	return s.client.PosixRename(oldPath, newPath)
}

type openedFileSystem struct {
	fs    remoteFS
	root  string
	close func()
}

// FileProvider is the default RemoteFileProvider implementation. Each
// operation opens a fresh SSH/SFTP connection, streams data without buffering
// entire files, and closes the connection on every exit path.
type FileProvider struct {
	credentials CredentialResolver
	events      EventSink
	limits      Limits

	mu      sync.Mutex
	active  int
	perUser map[string]int

	mutationMu sync.Mutex

	openFS func(ctx context.Context, target Target, credential Credential, limits Limits) (openedFileSystem, error)
}

// NewFileProvider constructs a bounded file provider over an injected
// credential resolver and metadata-only event sink.
func NewFileProvider(credentials CredentialResolver, events EventSink, limits Limits) *FileProvider {
	return &FileProvider{
		credentials: credentials,
		events:      events,
		limits:      limits.normalized(),
		perUser:     make(map[string]int),
		openFS:      openSFTPFileSystem,
	}
}

// Limits returns the normalized limits applied by the provider.
func (p *FileProvider) Limits() Limits {
	if p == nil {
		return DefaultLimits()
	}
	return p.limits
}

func (p *FileProvider) acquire(actor string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.active >= p.limits.MaxFileOpsGlobal || p.perUser[actor] >= p.limits.MaxFileOpsPerUser {
		return ErrFileBusy
	}
	p.active++
	p.perUser[actor]++
	return nil
}

func (p *FileProvider) release(actor string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.active > 0 {
		p.active--
	}
	if p.perUser[actor] > 0 {
		p.perUser[actor]--
		if p.perUser[actor] == 0 {
			delete(p.perUser, actor)
		}
	}
}

func openSFTPClient(ctx context.Context, client *ssh.Client) (*sftp.Client, string, error) {
	var closeOnce sync.Once
	closeTransport := func() {
		closeOnce.Do(func() {
			_ = client.Close()
		})
	}
	// Cancellation/disconnect must interrupt SFTP client initialization and
	// RealPath as well as later operations. The callback only touches the
	// transport, so it never races with assignment of the SFTP client.
	stopCancel := context.AfterFunc(ctx, closeTransport)
	sftpClient, err := sftp.NewClient(client)
	if err != nil {
		stopCancel()
		closeTransport()
		// The connection deadline can fire a few microseconds before the
		// context timer updates ctx.Err(); classify the timeout on err too.
		if classified := classifyContextError(ctx, err); classified != nil {
			return nil, "", classified
		}
		return nil, "", ErrConnectionFailed
	}
	root, err := sftpClient.RealPath(".")
	if err != nil {
		stopCancel()
		_ = sftpClient.Close()
		closeTransport()
		if classified := classifyContextError(ctx, err); classified != nil {
			return nil, "", classified
		}
		return nil, "", mapRemoteError(err)
	}
	if !stopCancel() && ctx.Err() != nil {
		_ = sftpClient.Close()
		closeTransport()
		return nil, "", classifyContextError(ctx, ctx.Err())
	}
	return sftpClient, root, nil
}

func openSFTPFileSystem(ctx context.Context, target Target, credential Credential, limits Limits) (openedFileSystem, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	limits = limits.normalized()
	deadline, ok := ctx.Deadline()
	if !ok {
		deadline = time.Now().Add(limits.FileOpTimeout)
	}
	// Carry the operation deadline onto the TCP connection so SFTP handshake,
	// RealPath and blocked file I/O cannot outlive the bounded context even if
	// the remote peer stops responding.
	client, conn, err := dialSSHConn(ctx, target, credential, limits, deadline)
	if err != nil {
		if ctx.Err() != nil {
			return openedFileSystem{}, classifyContextError(ctx, ctx.Err())
		}
		return openedFileSystem{}, err
	}
	var closeOnce sync.Once
	closeTransport := func() {
		closeOnce.Do(func() {
			if conn != nil {
				_ = conn.Close()
			}
			_ = client.Close()
		})
	}
	sftpClient, root, err := openSFTPClient(ctx, client)
	if err != nil {
		closeTransport()
		return openedFileSystem{}, err
	}
	cleanRoot := cleanAbsolute(root)
	if cleanRoot == "" || ctx.Err() != nil {
		_ = sftpClient.Close()
		closeTransport()
		if ctx.Err() != nil {
			return openedFileSystem{}, classifyContextError(ctx, ctx.Err())
		}
		return openedFileSystem{}, ErrConnectionFailed
	}
	return openedFileSystem{
		fs:   &sftpRemoteFS{client: sftpClient},
		root: cleanRoot,
		close: func() {
			_ = sftpClient.Close()
			closeTransport()
		},
	}, nil
}

func (p *FileProvider) connect(ctx context.Context, target Target) (openedFileSystem, error) {
	credential, err := resolveCredential(ctx, p.credentials, target)
	if err != nil {
		return openedFileSystem{}, err
	}
	return p.openFS(ctx, target, credential, p.limits)
}

func isNotExist(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, iofs.ErrNotExist) || os.IsNotExist(err) {
		return true
	}
	var statusErr *sftp.StatusError
	if errors.As(err, &statusErr) && statusErr != nil {
		return statusErr.FxCode() == sftp.ErrSSHFxNoSuchFile
	}
	return false
}

func isPermissionDenied(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, iofs.ErrPermission) || os.IsPermission(err) {
		return true
	}
	var statusErr *sftp.StatusError
	if errors.As(err, &statusErr) && statusErr != nil {
		return statusErr.FxCode() == sftp.ErrSSHFxPermissionDenied
	}
	return false
}

func mapRemoteError(err error) error {
	if err == nil {
		return nil
	}
	var keyErr *KeyError
	if errors.As(err, &keyErr) && keyErr != nil {
		return err
	}
	switch {
	case isNotExist(err):
		return ErrFileNotFound
	case isPermissionDenied(err):
		return ErrFilePermissionDenied
	case errors.Is(err, context.DeadlineExceeded):
		return ErrTimeout
	case errors.Is(err, context.Canceled):
		return ErrCancelled
	default:
		return ErrFileOperationFailed
	}
}

func joinRoot(root, virtualPath string) string {
	if virtualPath == "/" {
		return root
	}
	if root == "/" {
		return virtualPath
	}
	return root + virtualPath
}

func resolveExisting(fs remoteFS, root, normalized string) (string, error) {
	full := joinRoot(root, normalized)
	realPath, err := fs.RealPath(full)
	if err != nil {
		return "", mapRemoteError(err)
	}
	cleaned := cleanAbsolute(realPath)
	if cleaned == "" || !WithinRoot(root, cleaned) {
		return "", ErrFilePathEscape
	}
	return cleaned, nil
}

func resolveParent(fs remoteFS, root, normalized string) (string, string, string, error) {
	parentVirtual, name, ok := VirtualParent(normalized)
	if !ok {
		return "", "", "", ErrFileInvalidPath
	}
	canonicalParent, err := resolveExisting(fs, root, parentVirtual)
	if err != nil {
		return "", "", "", err
	}
	info, err := fs.Stat(canonicalParent)
	if err != nil {
		return "", "", "", mapRemoteError(err)
	}
	if !info.IsDir() {
		return "", "", "", ErrFileNotDirectory
	}
	target := joinRoot(canonicalParent, "/"+name)
	return canonicalParent, name, target, nil
}

func fileType(info os.FileInfo) string {
	mode := info.Mode()
	switch {
	case mode&os.ModeSymlink != 0:
		return "symlink"
	case mode.IsDir():
		return "directory"
	case mode.IsRegular():
		return "file"
	default:
		return "other"
	}
}

func sanitizeEventPath(raw string) string {
	var b strings.Builder
	for _, r := range raw {
		if r < 0x20 || r == 0x7f {
			b.WriteByte('?')
			continue
		}
		b.WriteRune(r)
	}
	return truncateEventText(b.String(), 512)
}

func newOpenedError(err error) (string, string) {
	result, key := eventResult(err)
	return result, key
}

type withFSInput struct {
	target                 Target
	actor                  string
	kind                   string
	eventPath              string
	eventTargetPath        string
	timeout                time.Duration
	cancelClosesConnection bool
	fn                     func(opCtx context.Context, fs remoteFS, root string) (int64, error)
}

func (p *FileProvider) withFS(ctx context.Context, input withFSInput) (int64, error) {
	target, actor, kind := input.target, input.actor, input.kind
	eventPath, eventTargetPath := input.eventPath, input.eventTargetPath
	timeout, cancelClosesConnection, fn := input.timeout, input.cancelClosesConnection, input.fn
	if p == nil {
		return 0, ErrFileOperationFailed
	}
	if ctx == nil {
		ctx = context.Background()
	}
	started := time.Now()
	event := Event{
		TenantID:   target.TenantID,
		HostID:     target.HostID,
		Actor:      actor,
		Kind:       kind,
		Operation:  kind,
		Path:       eventPath,
		TargetPath: eventTargetPath,
	}
	finish := func(bytes int64, err error) (int64, error) {
		result, key := newOpenedError(err)
		event.Result = result
		event.ErrorKey = key
		event.Bytes = bytes
		event.DurationMs = time.Since(started).Milliseconds()
		recordEvent(ctx, p.events, event)
		if err != nil {
			recordHostKeyEvent(ctx, p.events, target, actor, "", kind, err)
		}
		return bytes, err
	}
	if timeout <= 0 {
		timeout = p.limits.FileOpTimeout
	}
	opCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	if err := p.acquire(actor); err != nil {
		return finish(0, err)
	}
	defer p.release(actor)
	opened, err := p.connect(opCtx, target)
	if err != nil {
		return finish(0, err)
	}
	stopCancel := func() bool { return true }
	if cancelClosesConnection {
		stopCancel = context.AfterFunc(opCtx, opened.close)
	}
	defer func() {
		stopCancel()
		opened.close()
	}()
	if err := opCtx.Err(); err != nil {
		return finish(0, classifyContextError(opCtx, err))
	}
	bytes, err := fn(opCtx, opened.fs, opened.root)
	if err != nil {
		if mapped := mapRemoteError(err); mapped != nil {
			err = mapped
		}
	} else if opCtx.Err() != nil {
		err = classifyContextError(opCtx, opCtx.Err())
	}
	return finish(bytes, err)
}

// List returns a bounded, metadata-only directory listing inside the
// credential owner's allowed root.
func (p *FileProvider) List(ctx context.Context, target Target, actor, virtualPath string) (list FileList, err error) {
	rawPath := sanitizeEventPath(virtualPath)
	normalized, normErr := NormalizeVirtualPath(virtualPath, p.limits.MaxPathBytes)
	if normErr != nil {
		p.recordInvalidPath(ctx, target, actor, "files.list", rawPath, normErr)
		return FileList{}, normErr
	}
	var result FileList
	_, err = p.withFS(ctx, withFSInput{target: target, actor: actor, kind: "files.list",
		eventPath: normalized, eventTargetPath: "", timeout: p.limits.FileOpTimeout, cancelClosesConnection: true,
		fn: func(opCtx context.Context, fs remoteFS, root string) (int64, error) {
			canonical, err := resolveExisting(fs, root, normalized)
			if err != nil {
				return 0, err
			}
			info, err := fs.Stat(canonical)
			if err != nil {
				return 0, mapRemoteError(err)
			}
			if !info.IsDir() {
				return 0, ErrFileNotDirectory
			}
			rawEntries, err := fs.ReadDir(canonical)
			if err != nil {
				return 0, mapRemoteError(err)
			}
			sort.SliceStable(rawEntries, func(i, j int) bool {
				iDir := rawEntries[i].IsDir()
				jDir := rawEntries[j].IsDir()
				if iDir != jDir {
					return iDir
				}
				return rawEntries[i].Name() < rawEntries[j].Name()
			})
			truncated := false
			if len(rawEntries) > p.limits.MaxListEntries {
				rawEntries = rawEntries[:p.limits.MaxListEntries]
				truncated = true
			}
			entries := make([]FileEntry, 0, len(rawEntries))
			for _, entry := range rawEntries {
				entryPath := "/" + entry.Name()
				if normalized != "/" {
					entryPath = normalized + "/" + entry.Name()
				}
				entries = append(entries, FileEntry{
					Name:       entry.Name(),
					Path:       entryPath,
					Type:       fileType(entry),
					Size:       entry.Size(),
					ModifiedAt: entry.ModTime().UTC(),
					Mode:       entry.Mode().Perm().String(),
				})
			}
			result = FileList{Path: normalized, Entries: entries, Truncated: truncated}
			return int64(len(entries)), nil
		},
	})
	if err != nil {
		return FileList{}, err
	}
	return result, nil
}

func (p *FileProvider) recordInvalidPath(ctx context.Context, target Target, actor, kind, rawPath string, err error) {
	result, key := eventResult(err)
	recordEvent(ctx, p.events, Event{
		TenantID:  target.TenantID,
		HostID:    target.HostID,
		Actor:     actor,
		Kind:      kind,
		Operation: kind,
		Path:      rawPath,
		Result:    result,
		ErrorKey:  key,
	})
}

type downloadStream struct {
	reader    io.Reader
	onClose   func()
	finish    func(error, int64)
	finishOne sync.Once
	ctxErr    func() error
	bytes     int64
	maxBytes  int64
}

func (d *downloadStream) contextError() error {
	if d == nil || d.ctxErr == nil {
		return nil
	}
	return d.ctxErr()
}

func (d *downloadStream) Read(p []byte) (int, error) {
	n, err := d.reader.Read(p)
	if n > 0 {
		if d.maxBytes > 0 && d.bytes+int64(n) > d.maxBytes {
			allowed := d.maxBytes - d.bytes
			if allowed < 0 {
				allowed = 0
			}
			d.bytes += allowed
			d.finishOne.Do(func() { d.finish(ErrFileTooLarge, d.bytes) })
			return int(allowed), ErrFileTooLarge
		}
		d.bytes += int64(n)
	}
	if errors.Is(err, io.EOF) {
		d.finishOne.Do(func() { d.finish(nil, d.bytes) })
		return n, err
	}
	if err != nil {
		mapped := mapRemoteError(err)
		if ctxErr := d.contextError(); ctxErr != nil {
			mapped = classifyContextError(context.TODO(), ctxErr)
		}
		d.finishOne.Do(func() { d.finish(mapped, d.bytes) })
		return n, err
	}
	return n, nil
}

func (d *downloadStream) Close() error {
	d.finishOne.Do(func() {
		var err error = ErrCancelled
		if ctxErr := d.contextError(); ctxErr != nil {
			err = classifyContextError(context.TODO(), ctxErr)
		}
		d.finish(err, d.bytes)
	})
	if d.onClose != nil {
		d.onClose()
	}
	return nil
}

// Download resolves and validates a remote file, checks its size and returns a
// streaming reader. Closing the returned download releases the connection.
func (p *FileProvider) Download(ctx context.Context, target Target, actor, virtualPath string) (*FileDownload, error) {
	if p == nil {
		return nil, ErrFileOperationFailed
	}
	if ctx == nil {
		ctx = context.Background()
	}
	started := time.Now()
	rawPath := sanitizeEventPath(virtualPath)
	normalized, normErr := NormalizeVirtualPath(virtualPath, p.limits.MaxPathBytes)
	if normErr != nil {
		p.recordInvalidPath(ctx, target, actor, fileOpDownload, rawPath, normErr)
		return nil, normErr
	}
	baseEvent := Event{
		TenantID:  target.TenantID,
		HostID:    target.HostID,
		Actor:     actor,
		Kind:      fileOpDownload,
		Operation: fileOpDownload,
		Path:      normalized,
	}
	failOpen := func(err error) (*FileDownload, error) {
		result, key := eventResult(err)
		baseEvent.Result = result
		baseEvent.ErrorKey = key
		baseEvent.DurationMs = time.Since(started).Milliseconds()
		recordEvent(ctx, p.events, baseEvent)
		recordHostKeyEvent(ctx, p.events, target, actor, "", fileOpDownload, err)
		return nil, err
	}
	if err := p.acquire(actor); err != nil {
		return failOpen(err)
	}
	released := false
	releaseSlot := func() {
		if !released {
			released = true
			p.release(actor)
		}
	}
	// The transfer context stays alive until the caller closes the returned
	// stream; cleanup() cancels it there. It must not be deferred here.
	transferCtx, cancel := newTransferTimeoutContext(ctx, p.limits.FileTransferTimeout)
	opened, err := p.connect(transferCtx, target)
	if err != nil {
		cancel()
		releaseSlot()
		return failOpen(err)
	}
	stopCancel := context.AfterFunc(transferCtx, opened.close)
	cleanupOnce := sync.Once{}
	cleanup := func() {
		cleanupOnce.Do(func() {
			stopCancel()
			cancel()
			opened.close()
			releaseSlot()
		})
	}
	failOpened := func(opErr error) (*FileDownload, error) {
		cleanup()
		return failOpen(opErr)
	}
	if err := transferCtx.Err(); err != nil {
		return failOpened(classifyContextError(transferCtx, err))
	}
	canonical, err := resolveExisting(opened.fs, opened.root, normalized)
	if err != nil {
		return failOpened(err)
	}
	info, err := opened.fs.Stat(canonical)
	if err != nil {
		return failOpened(mapRemoteError(err))
	}
	if info.IsDir() {
		return failOpened(ErrFileIsDirectory)
	}
	if !info.Mode().IsRegular() {
		return failOpened(ErrFileUnsupported)
	}
	if info.Size() > p.limits.MaxDownloadBytes {
		return failOpened(ErrFileTooLarge)
	}
	file, err := opened.fs.OpenRead(canonical)
	if err != nil {
		return failOpened(mapRemoteError(err))
	}
	stream := &downloadStream{
		reader:   file,
		onClose:  cleanup,
		ctxErr:   func() error { return transferCtx.Err() },
		maxBytes: p.limits.MaxDownloadBytes,
		finish: func(err error, bytes int64) {
			result, key := newOpenedError(err)
			baseEvent.Result = result
			baseEvent.ErrorKey = key
			baseEvent.Bytes = bytes
			baseEvent.DurationMs = time.Since(started).Milliseconds()
			recordEvent(context.Background(), p.events, baseEvent)
		},
	}
	return &FileDownload{
		Info: FileInfo{
			Path:       normalized,
			Name:       path.Base(normalized),
			Type:       "file",
			Size:       info.Size(),
			ModifiedAt: info.ModTime().UTC(),
			Mode:       info.Mode().Perm().String(),
		},
		Reader: stream,
		Close: func() error {
			_ = stream.Close()
			_ = file.Close()
			return nil
		},
	}, nil
}

// Upload streams a raw body into a temporary file in the destination
// directory, then atomically renames it into place after conflict checks.
func (p *FileProvider) Upload(ctx context.Context, target Target, actor, virtualPath string, body io.Reader, sizeHint int64, overwrite bool) (FileInfo, error) {
	if p == nil {
		return FileInfo{}, ErrFileOperationFailed
	}
	if body == nil {
		return FileInfo{}, ErrFileOperationFailed
	}
	rawPath := sanitizeEventPath(virtualPath)
	normalized, normErr := NormalizeVirtualPath(virtualPath, p.limits.MaxPathBytes)
	if normErr != nil {
		p.recordInvalidPath(ctx, target, actor, fileOpUpload, rawPath, normErr)
		return FileInfo{}, normErr
	}
	if normalized == "/" {
		p.recordInvalidPath(ctx, target, actor, fileOpUpload, normalized, ErrFileInvalidPath)
		return FileInfo{}, ErrFileInvalidPath
	}
	var uploaded FileInfo
	var tempToClean string
	committedUpload := false
	_, err := p.withFS(ctx, withFSInput{target: target, actor: actor, kind: fileOpUpload,
		eventPath: normalized, eventTargetPath: "", timeout: p.limits.FileTransferTimeout, cancelClosesConnection: true,
		fn: func(opCtx context.Context, fs remoteFS, root string) (int64, error) {
			if sizeHint > p.limits.MaxUploadBytes {
				return 0, ErrFileTooLarge
			}
			canonicalParent, name, targetFull, err := resolveParent(fs, root, normalized)
			if err != nil {
				return 0, err
			}
			if err := p.checkUploadTarget(fs, targetFull, overwrite); err != nil {
				return 0, err
			}
			tempPath, tempFile, err := p.createTempUpload(fs, canonicalParent)
			if err != nil {
				return 0, err
			}
			tempToClean = tempPath
			committed := false
			closed := false
			defer func() {
				if !closed {
					_ = tempFile.Close()
				}
				if !committed {
					_ = fs.RemoveFile(tempPath)
				}
			}()
			total, err := copyUploadBody(opCtx, tempFile, body, p.limits.MaxUploadBytes)
			if err != nil {
				return 0, err
			}
			if err := tempFile.Close(); err != nil {
				closed = true
				return 0, ErrFileOperationFailed
			}
			closed = true
			if err := p.commitUpload(fs, root, canonicalParent, name, tempPath, targetFull, overwrite); err != nil {
				return 0, err
			}
			committed = true
			committedUpload = true
			info, err := fs.Stat(targetFull)
			if err != nil {
				return total, nil
			}
			uploaded = FileInfo{
				Path:       normalized,
				Name:       name,
				Type:       fileType(info),
				Size:       total,
				ModifiedAt: info.ModTime().UTC(),
				Mode:       info.Mode().Perm().String(),
			}
			return total, nil
		},
	})
	if err != nil {
		if tempToClean != "" && !committedUpload {
			// Cancellation/timeout closes the in-flight connection to unblock
			// SFTP I/O, so remove the temp file over a fresh bounded connection.
			p.cleanupTempUploadBestEffort(ctx, target, tempToClean)
		}
		return FileInfo{}, err
	}
	return uploaded, nil
}

func (p *FileProvider) cleanupTempUploadBestEffort(ctx context.Context, target Target, tempPath string) {
	if p == nil || tempPath == "" {
		return
	}
	if ctx == nil {
		ctx = context.Background()
	}
	timeout := p.limits.FileOpTimeout
	if timeout <= 0 || timeout > 10*time.Second {
		timeout = 10 * time.Second
	}
	cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), timeout)
	defer cancel()
	opened, err := p.connect(cleanupCtx, target)
	if err != nil {
		return
	}
	defer opened.close()
	_ = opened.fs.RemoveFile(tempPath)
}

func (p *FileProvider) checkUploadTarget(fs remoteFS, targetFull string, overwrite bool) error {
	info, err := fs.Lstat(targetFull)
	if err != nil {
		if isNotExist(err) {
			return nil
		}
		return mapRemoteError(err)
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return ErrFileSymlinkForbidden
	}
	if info.IsDir() {
		return ErrFileIsDirectory
	}
	if !info.Mode().IsRegular() {
		return ErrFileUnsupported
	}
	if !overwrite {
		return ErrFileAlreadyExists
	}
	return nil
}

func (p *FileProvider) createTempUpload(fs remoteFS, canonicalParent string) (string, remoteFile, error) {
	for range 3 {
		var random [16]byte
		if _, err := rand.Read(random[:]); err != nil {
			return "", nil, ErrFileOperationFailed
		}
		tempPath := joinRoot(canonicalParent, "/.pantheon-upload-"+hex.EncodeToString(random[:])+".tmp")
		file, err := fs.OpenWrite(tempPath, 0o644, true)
		if err == nil {
			return tempPath, file, nil
		}
		if !errors.Is(err, iofs.ErrExist) && !os.IsExist(err) && !isRemoteExist(err) {
			return "", nil, mapRemoteError(err)
		}
	}
	return "", nil, ErrFileOperationFailed
}

func isRemoteExist(err error) bool {
	var statusErr *sftp.StatusError
	return errors.As(err, &statusErr) && statusErr != nil && statusErr.FxCode() == sftp.ErrSSHFxFailure
}

func newTransferTimeoutContext(ctx context.Context, timeout time.Duration) (context.Context, context.CancelFunc) {
	return context.WithTimeout(ctx, timeout)
}

func writeUploadChunk(ctx context.Context, dst remoteFile, data []byte) error {
	if _, err := dst.Write(data); err != nil {
		if ctx.Err() != nil {
			return classifyContextError(ctx, ctx.Err())
		}
		return ErrFileOperationFailed
	}
	return nil
}

func classifyUploadReadError(ctx context.Context, readErr error) error {
	if ctx.Err() != nil {
		return classifyContextError(ctx, ctx.Err())
	}
	if classified := classifyContextError(ctx, readErr); classified != nil {
		return classified
	}
	var maxBytesErr *http.MaxBytesError
	if errors.As(readErr, &maxBytesErr) {
		return ErrFileTooLarge
	}
	if errors.Is(readErr, io.ErrUnexpectedEOF) {
		return ErrCancelled
	}
	return ErrFileOperationFailed
}

func copyUploadBody(ctx context.Context, dst remoteFile, src io.Reader, maxBytes int64) (int64, error) {
	buf := make([]byte, 32*1024)
	var total int64
	for {
		if err := ctx.Err(); err != nil {
			return total, classifyContextError(ctx, err)
		}
		n, readErr := src.Read(buf)
		if n > 0 {
			total += int64(n)
			if total > maxBytes {
				return total, ErrFileTooLarge
			}
			if err := writeUploadChunk(ctx, dst, buf[:n]); err != nil {
				return total, err
			}
		}
		if errors.Is(readErr, io.EOF) {
			return total, nil
		}
		if readErr != nil {
			return total, classifyUploadReadError(ctx, readErr)
		}
	}
}

func (p *FileProvider) commitUpload(fs remoteFS, root, canonicalParent, name, tempPath, targetFull string, overwrite bool) error {
	p.mutationMu.Lock()
	defer p.mutationMu.Unlock()
	if canonicalParent != root {
		realParent, err := fs.RealPath(canonicalParent)
		if err != nil {
			return mapRemoteError(err)
		}
		cleaned := cleanAbsolute(realParent)
		if cleaned == "" || cleaned != canonicalParent || !WithinRoot(root, cleaned) {
			return ErrFilePathEscape
		}
	}
	if err := p.checkUploadTarget(fs, targetFull, overwrite); err != nil {
		return err
	}
	if name == "" || name == "." || name == ".." {
		return ErrFileInvalidPath
	}
	if overwrite {
		// Explicit overwrite is the only path allowed to use the atomic
		// replacing rename extension.
		if err := fs.PosixRename(tempPath, targetFull); err != nil {
			return mapRemoteError(err)
		}
		return nil
	}
	// Default uploads use standard SFTP RENAME with no-replace semantics so a
	// destination created after the pre-check by another client/instance is
	// rejected rather than clobbered.
	if err := fs.Rename(tempPath, targetFull); err != nil {
		return mapNoReplaceRenameError(fs, targetFull, err)
	}
	return nil
}

func mapNoReplaceRenameError(fs remoteFS, targetFull string, err error) error {
	if isAlreadyExists(err) {
		return ErrFileAlreadyExists
	}
	// SFTP v3 servers (including OpenSSH and pkg/sftp) report EEXIST for the
	// standard RENAME as SSH_FX_FAILURE. Re-check the destination to
	// distinguish a no-replace conflict from other remote failures.
	if _, statErr := fs.Lstat(targetFull); statErr == nil {
		return ErrFileAlreadyExists
	}
	return mapRemoteError(err)
}

func isAlreadyExists(err error) bool {
	if err == nil {
		return false
	}
	return errors.Is(err, iofs.ErrExist) || os.IsExist(err)
}

// Mkdir creates one directory inside the allowed root; an existing target is
// rejected rather than merged.
func (p *FileProvider) Mkdir(ctx context.Context, target Target, actor, virtualPath string) error {
	rawPath := sanitizeEventPath(virtualPath)
	normalized, normErr := NormalizeVirtualPath(virtualPath, p.limits.MaxPathBytes)
	if normErr != nil {
		p.recordInvalidPath(ctx, target, actor, fileOpMkdir, rawPath, normErr)
		return normErr
	}
	if normalized == "/" {
		p.recordInvalidPath(ctx, target, actor, fileOpMkdir, normalized, ErrFileInvalidPath)
		return ErrFileInvalidPath
	}
	_, err := p.withFS(ctx, withFSInput{target: target, actor: actor, kind: fileOpMkdir,
		eventPath: normalized, eventTargetPath: "", timeout: p.limits.FileOpTimeout, cancelClosesConnection: true,
		fn: func(opCtx context.Context, fs remoteFS, root string) (int64, error) {
			p.mutationMu.Lock()
			defer p.mutationMu.Unlock()
			_, _, targetFull, err := resolveParent(fs, root, normalized)
			if err != nil {
				return 0, err
			}
			if _, err := fs.Lstat(targetFull); err == nil {
				return 0, ErrFileAlreadyExists
			} else if !isNotExist(err) {
				return 0, mapRemoteError(err)
			}
			if err := fs.Mkdir(targetFull); err != nil {
				return 0, mapRemoteError(err)
			}
			return 0, nil
		},
	})
	return err
}

// Rename moves one file or directory without overwriting an existing target.
func (p *FileProvider) Rename(ctx context.Context, target Target, actor, fromPath, toPath string) error {
	rawFrom := sanitizeEventPath(fromPath)
	rawTo := sanitizeEventPath(toPath)
	fromNorm, fromErr := NormalizeVirtualPath(fromPath, p.limits.MaxPathBytes)
	if fromErr != nil {
		p.recordInvalidPath(ctx, target, actor, fileOpRename, rawFrom, fromErr)
		return fromErr
	}
	toNorm, toErr := NormalizeVirtualPath(toPath, p.limits.MaxPathBytes)
	if toErr != nil {
		p.recordInvalidPath(ctx, target, actor, fileOpRename, rawTo, toErr)
		return toErr
	}
	if fromNorm == "/" || toNorm == "/" || fromNorm == toNorm {
		p.recordInvalidPath(ctx, target, actor, fileOpRename, fromNorm, ErrFileInvalidPath)
		return ErrFileInvalidPath
	}
	_, err := p.withFS(ctx, withFSInput{target: target, actor: actor, kind: fileOpRename,
		eventPath: fromNorm, eventTargetPath: toNorm, timeout: p.limits.FileOpTimeout, cancelClosesConnection: true,
		fn: func(opCtx context.Context, fs remoteFS, root string) (int64, error) {
			p.mutationMu.Lock()
			defer p.mutationMu.Unlock()
			_, _, sourceFull, err := resolveParent(fs, root, fromNorm)
			if err != nil {
				return 0, err
			}
			sourceInfo, err := fs.Lstat(sourceFull)
			if err != nil {
				return 0, mapRemoteError(err)
			}
			if sourceInfo.Mode()&os.ModeSymlink != 0 {
				return 0, ErrFileSymlinkForbidden
			}
			_, _, destFull, err := resolveParent(fs, root, toNorm)
			if err != nil {
				return 0, err
			}
			if _, err := fs.Lstat(destFull); err == nil {
				return 0, ErrFileAlreadyExists
			} else if !isNotExist(err) {
				return 0, mapRemoteError(err)
			}
			// Standard RENAME must refuse an existing destination, closing
			// the check-then-rename race with other clients/instances.
			if err := fs.Rename(sourceFull, destFull); err != nil {
				return 0, mapNoReplaceRenameError(fs, destFull, err)
			}
			return 0, nil
		},
	})
	return err
}

// Delete removes one regular file or one empty directory. Root, non-empty
// directories, special files and symlinks are rejected.
func (p *FileProvider) Delete(ctx context.Context, target Target, actor, virtualPath string) error {
	rawPath := sanitizeEventPath(virtualPath)
	normalized, normErr := NormalizeVirtualPath(virtualPath, p.limits.MaxPathBytes)
	if normErr != nil {
		p.recordInvalidPath(ctx, target, actor, fileOpDelete, rawPath, normErr)
		return normErr
	}
	if normalized == "/" {
		p.recordInvalidPath(ctx, target, actor, fileOpDelete, normalized, ErrFileInvalidPath)
		return ErrFileInvalidPath
	}
	_, err := p.withFS(ctx, withFSInput{target: target, actor: actor, kind: fileOpDelete,
		eventPath: normalized, eventTargetPath: "", timeout: p.limits.FileOpTimeout, cancelClosesConnection: true,
		fn: func(opCtx context.Context, fs remoteFS, root string) (int64, error) {
			p.mutationMu.Lock()
			defer p.mutationMu.Unlock()
			_, _, targetFull, err := resolveParent(fs, root, normalized)
			if err != nil {
				return 0, err
			}
			info, err := fs.Lstat(targetFull)
			if err != nil {
				return 0, mapRemoteError(err)
			}
			if info.Mode()&os.ModeSymlink != 0 {
				return 0, ErrFileSymlinkForbidden
			}
			switch {
			case info.IsDir():
				entries, err := fs.ReadDir(targetFull)
				if err != nil {
					return 0, mapRemoteError(err)
				}
				if len(entries) > 0 {
					return 0, ErrFileDirectoryNotEmpty
				}
				if err := fs.RemoveDirectory(targetFull); err != nil {
					return 0, mapRemoteError(err)
				}
				return 0, nil
			case info.Mode().IsRegular():
				if err := fs.RemoveFile(targetFull); err != nil {
					return 0, mapRemoteError(err)
				}
				return 0, nil
			default:
				return 0, ErrFileUnsupported
			}
		},
	})
	return err
}
