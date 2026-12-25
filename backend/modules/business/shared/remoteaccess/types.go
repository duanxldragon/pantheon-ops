package remoteaccess

import (
	"context"
	"io"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

// Credential is the minimal decrypted SSH credential material resolved for one
// authorized target. Values are never logged or returned to browsers.
type Credential struct {
	Username   string
	AuthMode   string
	Password   string
	PrivateKey string
}

// CredentialResolver resolves a credential reference inside the caller's
// tenant and DataScope. Implementations must fail closed.
type CredentialResolver interface {
	ResolveRemoteCredential(ctx context.Context, credentialID, hostBusinessScopeID uint64, dataScope *common.DataScopeReq) (Credential, error)
}

// Target describes the authorized CMDB host connection target. Authorization
// and DataScope checks happen in the business handler before a Target is built.
type Target struct {
	TenantID           uint64
	HostID             uint64
	Hostname           string
	Address            string
	HostKeyFingerprint string
	BusinessScopeID    uint64
	CredentialRefID    uint64
	DataScope          *common.DataScopeReq
	OS                 string
}

// Event is metadata-only remote-access audit input. It must never carry
// credentials, private keys, terminal output, file content, or full addresses.
type Event struct {
	TenantID   uint64
	HostID     uint64
	Actor      string
	SessionID  string
	Kind       string
	Operation  string
	Path       string
	TargetPath string
	Result     string
	ErrorKey   string
	Bytes      int64
	DurationMs int64
	OccurredAt time.Time
}

// EventSink persists one metadata-only remote event. Implementations should
// treat failures as non-fatal to the caller's operation.
type EventSink interface {
	Record(ctx context.Context, event Event)
}

// NoopEventSink discards events and is used only where auditing is supplied by
// the caller.
type NoopEventSink struct{}

// Record discards the event. The no-op body is intentional: callers that
// supply their own audit sink use this default without wiring persistence.
func (NoopEventSink) Record(context.Context, Event) {
	// Intentionally empty: no-op sink for callers with their own audit path.
}

// Operation result constants stored with remote events.
const (
	ResultSuccess   = "success"
	ResultFailed    = "failed"
	ResultCancelled = "cancelled"
	ResultTimeout   = "timeout"
	ResultRejected  = "rejected"
	ResultClosed    = "closed"
)

// FileEntry is one redacted directory entry returned to the file manager UI.
type FileEntry struct {
	Name       string    `json:"name"`
	Path       string    `json:"path"`
	Type       string    `json:"type"`
	Size       int64     `json:"size"`
	ModifiedAt time.Time `json:"modifiedAt"`
	Mode       string    `json:"mode"`
}

// FileList is one directory listing inside the allowed root.
type FileList struct {
	Path      string      `json:"path"`
	Entries   []FileEntry `json:"entries"`
	Truncated bool        `json:"truncated"`
}

// FileInfo describes a remote file or directory without its content.
type FileInfo struct {
	Path       string    `json:"path"`
	Name       string    `json:"name"`
	Type       string    `json:"type"`
	Size       int64     `json:"size"`
	ModifiedAt time.Time `json:"modifiedAt"`
	Mode       string    `json:"mode"`
}

// ShellOptions describes one interactive shell session request.
type ShellOptions struct {
	SessionID    string
	Term         string
	Cols         int
	Rows         int
	IdleTimeout  time.Duration
	MaxDuration  time.Duration
	AttachExpiry time.Duration
}

// ShellSession is the minimal interactive shell capability consumed by the
// WebShell bridge. Implementations own the SSH client/channel lifecycle.
type ShellSession interface {
	Read(p []byte) (int, error)
	Write(p []byte) (int, error)
	Resize(cols, rows int) error
	Close() error
	CloseReason() string
	Closed() <-chan struct{}
}

// ShellSessionProvider opens a strictly verified interactive shell session.
type ShellSessionProvider interface {
	OpenShell(ctx context.Context, target Target, actor string, opts ShellOptions) (ShellSession, error)
}

// CommandRequest describes one bounded non-interactive remote command. Command
// and output are returned only to the authorized caller and are never stored in
// events or logs.
type CommandRequest struct {
	Command        string
	Timeout        time.Duration
	MaxOutputBytes int64
	// AuditOperation lets a caller label a shared read-only execution such as
	// "inspection.execute"; unknown values fall back to "command.execute".
	AuditOperation string
}

// CommandResult is the bounded outcome of one non-interactive remote command.
type CommandResult struct {
	ExitCode    int
	Stdout      string
	Stderr      string
	Truncated   bool
	OutputBytes int64
	DurationMs  int64
}

// CommandProvider runs one bounded non-interactive command on an authorized
// target. Implementations enforce strict host-key verification, credential
// fail-closed resolution, concurrency limits and bounded output capture.
type CommandProvider interface {
	Run(ctx context.Context, target Target, actor string, req CommandRequest) (CommandResult, error)
}

// RemoteFileProvider performs bounded, streaming SFTP file operations for one
// authorized target. Implementations own connection and temp-file cleanup.
type RemoteFileProvider interface {
	List(ctx context.Context, target Target, actor, virtualPath string) (FileList, error)
	Download(ctx context.Context, target Target, actor, virtualPath string) (*FileDownload, error)
	Upload(ctx context.Context, target Target, actor, virtualPath string, body io.Reader, sizeHint int64, overwrite bool) (FileInfo, error)
	Mkdir(ctx context.Context, target Target, actor, virtualPath string) error
	Rename(ctx context.Context, target Target, actor, fromPath, toPath string) error
	Delete(ctx context.Context, target Target, actor, virtualPath string) error
}

// FileDownload is a streaming download whose Close releases the SFTP/SSH
// connection and concurrency slot.
type FileDownload struct {
	Info   FileInfo
	Reader interface{ Read([]byte) (int, error) }
	Close  func() error
}
