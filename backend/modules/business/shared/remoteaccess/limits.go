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
	CommandTimeout      time.Duration
	CommandMaxDuration  time.Duration
	MaxCommandBytes     int
	MaxCommandOutput    int64
	MaxCommandsGlobal   int
	MaxCommandsPerUser  int
	MaxCommandsPerHost  int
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
	defaultCommandTimeout      = 30 * time.Second
	defaultCommandMaxDuration  = 5 * time.Minute
	defaultMaxCommandBytes     = 8 << 10
	defaultMaxCommandOutput    = 1 << 20
	defaultMaxCommandsGlobal   = 8
	defaultMaxCommandsPerUser  = 2
	defaultMaxCommandsPerHost  = 2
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
		CommandTimeout:      defaultCommandTimeout,
		CommandMaxDuration:  defaultCommandMaxDuration,
		MaxCommandBytes:     defaultMaxCommandBytes,
		MaxCommandOutput:    defaultMaxCommandOutput,
		MaxCommandsGlobal:   defaultMaxCommandsGlobal,
		MaxCommandsPerUser:  defaultMaxCommandsPerUser,
		MaxCommandsPerHost:  defaultMaxCommandsPerHost,
	}
}

// WithDefaults returns a copy with every zero/negative/invalid field replaced
// by its bounded platform default.
func (l Limits) WithDefaults() Limits {
	return l.normalized()
}

func positiveLimit[T ~int | ~int64](value, fallback T) T {
	if value <= 0 {
		return fallback
	}
	return value
}

func boundedLimit[T ~int | ~int64](value, fallback, limit T) T {
	if value <= 0 || value > limit {
		return fallback
	}
	return value
}

func commandTimeoutLimit(value, fallback, limit time.Duration) time.Duration {
	if value <= 0 || value > limit {
		value = fallback
	}
	if value > limit {
		value = limit
	}
	return value
}

func (l Limits) normalized() Limits {
	defaults := DefaultLimits()
	l.ConnectTimeout = positiveLimit(l.ConnectTimeout, defaults.ConnectTimeout)
	l.HandshakeTimeout = positiveLimit(l.HandshakeTimeout, defaults.HandshakeTimeout)
	l.ShellIdleTimeout = positiveLimit(l.ShellIdleTimeout, defaults.ShellIdleTimeout)
	l.ShellMaxDuration = positiveLimit(l.ShellMaxDuration, defaults.ShellMaxDuration)
	l.MaxShellsPerUser = positiveLimit(l.MaxShellsPerUser, defaults.MaxShellsPerUser)
	l.MaxShellsPerHost = positiveLimit(l.MaxShellsPerHost, defaults.MaxShellsPerHost)
	l.MaxShellsGlobal = positiveLimit(l.MaxShellsGlobal, defaults.MaxShellsGlobal)
	l.FileOpTimeout = positiveLimit(l.FileOpTimeout, defaults.FileOpTimeout)
	l.FileTransferTimeout = positiveLimit(l.FileTransferTimeout, defaults.FileTransferTimeout)
	l.MaxUploadBytes = boundedLimit(l.MaxUploadBytes, defaults.MaxUploadBytes, defaultMaxUploadBytes)
	l.MaxDownloadBytes = boundedLimit(l.MaxDownloadBytes, defaults.MaxDownloadBytes, defaultMaxDownloadBytes)
	l.MaxFileOpsGlobal = positiveLimit(l.MaxFileOpsGlobal, defaults.MaxFileOpsGlobal)
	l.MaxFileOpsPerUser = positiveLimit(l.MaxFileOpsPerUser, defaults.MaxFileOpsPerUser)
	l.MaxListEntries = boundedLimit(l.MaxListEntries, defaults.MaxListEntries, defaults.MaxListEntries)
	l.MaxPathBytes = boundedLimit(l.MaxPathBytes, defaults.MaxPathBytes, defaults.MaxPathBytes)
	l.WriteWait = positiveLimit(l.WriteWait, defaults.WriteWait)
	l.WSReadLimit = boundedLimit(l.WSReadLimit, defaults.WSReadLimit, defaults.WSReadLimit)
	l.AttachTimeout = positiveLimit(l.AttachTimeout, defaults.AttachTimeout)
	l.MaxInputBytes = boundedLimit(l.MaxInputBytes, defaults.MaxInputBytes, defaults.MaxInputBytes)
	l.CommandMaxDuration = boundedLimit(l.CommandMaxDuration, defaults.CommandMaxDuration, defaults.CommandMaxDuration)
	l.CommandTimeout = commandTimeoutLimit(l.CommandTimeout, defaults.CommandTimeout, l.CommandMaxDuration)
	l.MaxCommandBytes = boundedLimit(l.MaxCommandBytes, defaults.MaxCommandBytes, defaults.MaxCommandBytes)
	l.MaxCommandOutput = boundedLimit(l.MaxCommandOutput, defaults.MaxCommandOutput, defaults.MaxCommandOutput)
	l.MaxCommandsGlobal = positiveLimit(l.MaxCommandsGlobal, defaults.MaxCommandsGlobal)
	l.MaxCommandsPerUser = positiveLimit(l.MaxCommandsPerUser, defaults.MaxCommandsPerUser)
	l.MaxCommandsPerHost = positiveLimit(l.MaxCommandsPerHost, defaults.MaxCommandsPerHost)
	return l
}
