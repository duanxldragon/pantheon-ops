package remoteaccess

import "time"

// Limits bounds all remote-access operations. Zero fields are replaced with
// safe defaults by the provider constructors; negative fields are treated as
// invalid and reset to defaults as well.
type Limits struct {
	ConnectTimeout      time.Duration
	HandshakeTimeout    time.Duration
	ShellIdleTimeout    time.Duration
	ShellMaxDuration    time.Duration
	MaxShellsPerUser    int
	MaxShellsPerHost    int
	MaxShellsGlobal     int
	FileOpTimeout       time.Duration
	FileTransferTimeout time.Duration
	MaxUploadBytes      int64
	MaxDownloadBytes    int64
	MaxFileOpsGlobal    int
	MaxFileOpsPerUser   int
	MaxListEntries      int
	MaxPathBytes        int
	WriteWait           time.Duration
	WSReadLimit         int64
	AttachTimeout       time.Duration
	MaxInputBytes       int
}

const (
	defaultConnectTimeout      = 10 * time.Second
	defaultHandshakeTimeout    = 15 * time.Second
	defaultShellIdleTimeout    = 5 * time.Minute
	defaultShellMaxDuration    = 25 * time.Minute
	defaultFileOpTimeout       = 30 * time.Second
	defaultFileTransferTimeout = 15 * time.Minute
	defaultMaxUploadBytes      = 256 << 20
	defaultMaxDownloadBytes    = 512 << 20
	defaultMaxShellsPerUser    = 2
	defaultMaxShellsPerHost    = 2
	defaultMaxShellsGlobal     = 16
	defaultMaxFileOpsGlobal    = 16
	defaultMaxFileOpsPerUser   = 4
	defaultMaxListEntries      = 2000
	defaultMaxPathBytes        = 2048
	defaultWriteWait           = 10 * time.Second
	defaultWSReadLimit         = 64 << 10
	defaultAttachTimeout       = 60 * time.Second
	defaultMaxInputBytes       = 16 << 10
)

// DefaultLimits returns the bounded platform defaults for remote access.
func DefaultLimits() Limits {
	return Limits{
		ConnectTimeout:      defaultConnectTimeout,
		HandshakeTimeout:    defaultHandshakeTimeout,
		ShellIdleTimeout:    defaultShellIdleTimeout,
		ShellMaxDuration:    defaultShellMaxDuration,
		MaxShellsPerUser:    defaultMaxShellsPerUser,
		MaxShellsPerHost:    defaultMaxShellsPerHost,
		MaxShellsGlobal:     defaultMaxShellsGlobal,
		FileOpTimeout:       defaultFileOpTimeout,
		FileTransferTimeout: defaultFileTransferTimeout,
		MaxUploadBytes:      defaultMaxUploadBytes,
		MaxDownloadBytes:    defaultMaxDownloadBytes,
		MaxFileOpsGlobal:    defaultMaxFileOpsGlobal,
		MaxFileOpsPerUser:   defaultMaxFileOpsPerUser,
		MaxListEntries:      defaultMaxListEntries,
		MaxPathBytes:        defaultMaxPathBytes,
		WriteWait:           defaultWriteWait,
		WSReadLimit:         defaultWSReadLimit,
		AttachTimeout:       defaultAttachTimeout,
		MaxInputBytes:       defaultMaxInputBytes,
	}
}

// WithDefaults returns a copy with every zero/negative/invalid field replaced
// by its bounded platform default.
func (l Limits) WithDefaults() Limits {
	return l.normalized()
}

func (l Limits) normalized() Limits {
	defaults := DefaultLimits()
	if l.ConnectTimeout <= 0 {
		l.ConnectTimeout = defaults.ConnectTimeout
	}
	if l.HandshakeTimeout <= 0 {
		l.HandshakeTimeout = defaults.HandshakeTimeout
	}
	if l.ShellIdleTimeout <= 0 {
		l.ShellIdleTimeout = defaults.ShellIdleTimeout
	}
	if l.ShellMaxDuration <= 0 {
		l.ShellMaxDuration = defaults.ShellMaxDuration
	}
	if l.MaxShellsPerUser <= 0 {
		l.MaxShellsPerUser = defaults.MaxShellsPerUser
	}
	if l.MaxShellsPerHost <= 0 {
		l.MaxShellsPerHost = defaults.MaxShellsPerHost
	}
	if l.MaxShellsGlobal <= 0 {
		l.MaxShellsGlobal = defaults.MaxShellsGlobal
	}
	if l.FileOpTimeout <= 0 {
		l.FileOpTimeout = defaults.FileOpTimeout
	}
	if l.FileTransferTimeout <= 0 {
		l.FileTransferTimeout = defaults.FileTransferTimeout
	}
	if l.MaxUploadBytes <= 0 || l.MaxUploadBytes > defaultMaxUploadBytes {
		l.MaxUploadBytes = defaults.MaxUploadBytes
	}
	if l.MaxDownloadBytes <= 0 || l.MaxDownloadBytes > defaultMaxDownloadBytes {
		l.MaxDownloadBytes = defaults.MaxDownloadBytes
	}
	if l.MaxFileOpsGlobal <= 0 {
		l.MaxFileOpsGlobal = defaults.MaxFileOpsGlobal
	}
	if l.MaxFileOpsPerUser <= 0 {
		l.MaxFileOpsPerUser = defaults.MaxFileOpsPerUser
	}
	if l.MaxListEntries <= 0 || l.MaxListEntries > defaults.MaxListEntries {
		l.MaxListEntries = defaults.MaxListEntries
	}
	if l.MaxPathBytes <= 0 || l.MaxPathBytes > defaults.MaxPathBytes {
		l.MaxPathBytes = defaults.MaxPathBytes
	}
	if l.WriteWait <= 0 {
		l.WriteWait = defaults.WriteWait
	}
	if l.WSReadLimit <= 0 || l.WSReadLimit > defaults.WSReadLimit {
		l.WSReadLimit = defaults.WSReadLimit
	}
	if l.AttachTimeout <= 0 {
		l.AttachTimeout = defaults.AttachTimeout
	}
	if l.MaxInputBytes <= 0 || l.MaxInputBytes > defaults.MaxInputBytes {
		l.MaxInputBytes = defaults.MaxInputBytes
	}
	return l
}
