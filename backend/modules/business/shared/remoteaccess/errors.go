// Package remoteaccess provides the Ops-owned shared technical capability for
// SSH command execution, shell sessions and SFTP file operations. It resolves
// credentials through an injected business resolver, enforces strict host-key
// verification, applies bounded timeouts/concurrency limits, and never returns
// or logs secret material or remote content.
package remoteaccess

import "errors"

// Canonical error keys returned by the remote-access layer. Keys are safe to
// expose in API responses and audit records; underlying transport and
// credential errors are deliberately not wrapped into returned errors.
const (
	KeyCredentialRequired      = "business.cmdb.remote.credentialRequired"      // #nosec G101 -- application error key, not a credential.
	KeyCredentialNotFound      = "business.cmdb.remote.credentialNotFound"      // #nosec G101 -- application error key, not a credential.
	KeyCredentialInactive      = "business.cmdb.remote.credentialInactive"      // #nosec G101 -- application error key, not a credential.
	KeyCredentialUnsupported   = "business.cmdb.remote.credentialUnsupported"   // #nosec G101 -- application error key, not a credential.
	KeyCredentialInvalid       = "business.cmdb.remote.credentialInvalid"       // #nosec G101 -- application error key, not a credential.
	KeyCredentialResolveFailed = "business.cmdb.remote.credentialResolveFailed" // #nosec G101 -- application error key, not a credential.
	KeyHostKeyRequired         = "business.cmdb.remote.hostKeyRequired"
	KeyHostKeyMismatch         = "business.cmdb.remote.hostKeyMismatch"
	KeyAuthFailed              = "business.cmdb.remote.authFailed"
	KeyNetworkFailed           = "business.cmdb.remote.networkFailed"
	KeyTimeout                 = "business.cmdb.remote.timeout"
	KeyCancelled               = "business.cmdb.remote.cancelled"
	KeyConnectionFailed        = "business.cmdb.remote.connectionFailed"
	KeyTooManySessions         = "business.cmdb.webshell.tooManySessions"
	KeyFileInvalidPath         = "business.cmdb.file.invalidPath"
	KeyFilePathEscape          = "business.cmdb.file.pathEscape"
	KeyFileSymlinkForbidden    = "business.cmdb.file.symlinkNotAllowed"
	KeyFileNotFound            = "business.cmdb.file.notFound"
	KeyFileAlreadyExists       = "business.cmdb.file.alreadyExists"
	KeyFileDirectoryNotEmpty   = "business.cmdb.file.directoryNotEmpty"
	KeyFileNotDirectory        = "business.cmdb.file.notDirectory"
	KeyFileIsDirectory         = "business.cmdb.file.isDirectory"
	KeyFileTooLarge            = "business.cmdb.file.tooLarge"
	KeyFileBusy                = "business.cmdb.file.busy"
	KeyFilePermissionDenied    = "business.cmdb.file.permissionDenied"
	KeyFileOperationFailed     = "business.cmdb.file.operationFailed"
	KeyFileUnsupported         = "business.cmdb.file.unsupported"
	KeyCommandRequired         = "business.cmdb.command.required"
	KeyCommandInvalid          = "business.cmdb.command.invalid"
	KeyCommandTooLong          = "business.cmdb.command.tooLong"
	KeyCommandTooMany          = "business.cmdb.command.tooMany"
	KeyCommandNonZeroExit      = "business.cmdb.command.nonZeroExit"
)

// Sentinel errors. Each key is also a stable classification used by handlers
// and event records.
var (
	// ErrCredentialRequired reports that a host has no configured credential reference.
	ErrCredentialRequired = &KeyError{Key: KeyCredentialRequired}
	// ErrCredentialNotFound reports that a credential does not exist or is outside scope.
	ErrCredentialNotFound = &KeyError{Key: KeyCredentialNotFound}
	// ErrCredentialInactive reports that a credential is disabled.
	ErrCredentialInactive = &KeyError{Key: KeyCredentialInactive}
	// ErrCredentialUnsupported reports an unsupported credential authentication mode.
	ErrCredentialUnsupported = &KeyError{Key: KeyCredentialUnsupported}
	// ErrCredentialInvalid reports missing or unparsable credential material.
	ErrCredentialInvalid = &KeyError{Key: KeyCredentialInvalid}
	// ErrCredentialResolveFailed reports that credential resolution failed closed.
	ErrCredentialResolveFailed = &KeyError{Key: KeyCredentialResolveFailed}
	// ErrHostKeyRequired reports that the host has no trusted fingerprint recorded.
	ErrHostKeyRequired = &KeyError{Key: KeyHostKeyRequired}
	// ErrHostKeyMismatch reports that the observed host key differs from the trusted fingerprint.
	ErrHostKeyMismatch = &KeyError{Key: KeyHostKeyMismatch}
	// ErrAuthFailed reports that SSH authentication was rejected.
	ErrAuthFailed = &KeyError{Key: KeyAuthFailed}
	// ErrNetworkFailed reports that the target could not be reached.
	ErrNetworkFailed = &KeyError{Key: KeyNetworkFailed}
	// ErrTimeout reports that an operation exceeded its bounded timeout.
	ErrTimeout = &KeyError{Key: KeyTimeout}
	// ErrCancelled reports that the caller cancelled the operation.
	ErrCancelled = &KeyError{Key: KeyCancelled}
	// ErrConnectionFailed reports an SSH handshake or connection failure other than authentication.
	ErrConnectionFailed = &KeyError{Key: KeyConnectionFailed}
	// ErrTooManySessions reports that a WebShell concurrency limit was reached.
	ErrTooManySessions = &KeyError{Key: KeyTooManySessions}
	// ErrFileInvalidPath reports an invalid or non-canonical virtual path.
	ErrFileInvalidPath = &KeyError{Key: KeyFileInvalidPath}
	// ErrFilePathEscape reports that a path would escape the allowed root.
	ErrFilePathEscape = &KeyError{Key: KeyFilePathEscape}
	// ErrFileSymlinkForbidden reports that a mutation targeted a symbolic link.
	ErrFileSymlinkForbidden = &KeyError{Key: KeyFileSymlinkForbidden}
	// ErrFileNotFound reports that the remote path does not exist.
	ErrFileNotFound = &KeyError{Key: KeyFileNotFound}
	// ErrFileAlreadyExists reports that the destination path already exists.
	ErrFileAlreadyExists = &KeyError{Key: KeyFileAlreadyExists}
	// ErrFileDirectoryNotEmpty reports that a non-empty directory cannot be deleted.
	ErrFileDirectoryNotEmpty = &KeyError{Key: KeyFileDirectoryNotEmpty}
	// ErrFileNotDirectory reports that a path component is not a directory.
	ErrFileNotDirectory = &KeyError{Key: KeyFileNotDirectory}
	// ErrFileIsDirectory reports that a file operation targeted a directory.
	ErrFileIsDirectory = &KeyError{Key: KeyFileIsDirectory}
	// ErrFileTooLarge reports that a file exceeds the configured size limit.
	ErrFileTooLarge = &KeyError{Key: KeyFileTooLarge}
	// ErrFileBusy reports that a concurrency limit was reached.
	ErrFileBusy = &KeyError{Key: KeyFileBusy}
	// ErrFilePermissionDenied reports that the remote server refused the operation.
	ErrFilePermissionDenied = &KeyError{Key: KeyFilePermissionDenied}
	// ErrFileOperationFailed reports an unclassified remote file operation failure.
	ErrFileOperationFailed = &KeyError{Key: KeyFileOperationFailed}
	// ErrFileUnsupported reports an unsupported remote file type or operation.
	ErrFileUnsupported = &KeyError{Key: KeyFileUnsupported}
	// ErrCommandRequired reports that no command text was supplied.
	ErrCommandRequired = &KeyError{Key: KeyCommandRequired}
	// ErrCommandInvalid reports malformed command input or options.
	ErrCommandInvalid = &KeyError{Key: KeyCommandInvalid}
	// ErrCommandTooLong reports that command text exceeds the bounded limit.
	ErrCommandTooLong = &KeyError{Key: KeyCommandTooLong}
	// ErrTooManyCommands reports that command concurrency limits were reached.
	ErrTooManyCommands = &KeyError{Key: KeyCommandTooMany}
)

// KeyError is a safe remote-access error carrying only a canonical error key.
type KeyError struct {
	Key string
}

func (e *KeyError) Error() string {
	if e == nil {
		return ""
	}
	return e.Key
}

// KeyOf returns the canonical error key for an error produced by this package.
func KeyOf(err error) string {
	if err == nil {
		return ""
	}
	var keyErr *KeyError
	if errors.As(err, &keyErr) && keyErr != nil {
		return keyErr.Key
	}
	return ""
}

// Is makes key equality match for wrapped and copied KeyError values.
func (e *KeyError) Is(target error) bool {
	if e == nil {
		return false
	}
	other, ok := target.(*KeyError)
	return ok && other != nil && e.Key == other.Key
}

// IsCredentialError reports whether an error belongs to the credential
// classification family.
func IsCredentialError(err error) bool {
	key := KeyOf(err)
	switch key {
	case KeyCredentialRequired, KeyCredentialNotFound, KeyCredentialInactive,
		KeyCredentialUnsupported, KeyCredentialInvalid, KeyCredentialResolveFailed:
		return true
	default:
		return false
	}
}

// IsHostKeyError reports whether an error is a host-key verification failure.
func IsHostKeyError(err error) bool {
	key := KeyOf(err)
	return key == KeyHostKeyRequired || key == KeyHostKeyMismatch
}

// IsTimeoutOrCancel reports whether an error is a timeout or cancellation.
func IsTimeoutOrCancel(err error) bool {
	key := KeyOf(err)
	return key == KeyTimeout || key == KeyCancelled
}
