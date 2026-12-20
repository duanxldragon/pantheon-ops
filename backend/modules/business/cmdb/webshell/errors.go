// Package webshell implements CMDB host browser WebShell sessions over the
// shared remote-access ShellSessionProvider. It binds each session to the
// authenticated user, tenant and host, enforces one-time WebSocket attach,
// Origin validation, protocol bounds and bounded concurrency.
package webshell

import (
	"errors"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
)

// Canonical WebShell error keys.
const (
	KeySessionNotFound = "business.cmdb.webshell.sessionNotFound"
	KeySessionExpired  = "business.cmdb.webshell.sessionExpired"
	KeySessionUsed     = "business.cmdb.webshell.sessionUsed"
	KeyOriginDenied    = "business.cmdb.webshell.originDenied"
	KeyProtocolInvalid = "business.cmdb.webshell.protocolInvalid"
	KeyTooManySessions = remoteaccess.KeyTooManySessions
)

// Sentinel WebShell errors.
var (
	// ErrSessionNotFound reports an unknown session or one not visible to the caller.
	ErrSessionNotFound = &remoteaccess.KeyError{Key: KeySessionNotFound} // #nosec G101 -- application error key, not a credential.
	// ErrSessionExpired reports a closed or expired session.
	ErrSessionExpired = &remoteaccess.KeyError{Key: KeySessionExpired}
	// ErrSessionUsed reports a second attach to a one-time session.
	ErrSessionUsed = &remoteaccess.KeyError{Key: KeySessionUsed}
	// ErrOriginDenied reports a rejected WebSocket Origin.
	ErrOriginDenied = &remoteaccess.KeyError{Key: KeyOriginDenied}
	// ErrProtocolInvalid reports an invalid or unsupported client control message.
	ErrProtocolInvalid = &remoteaccess.KeyError{Key: KeyProtocolInvalid}
	// ErrTooManySessions reports a session concurrency limit.
	ErrTooManySessions = remoteaccess.ErrTooManySessions
)

// KeyOf returns the canonical error key of a WebShell error.
func KeyOf(err error) string {
	if err == nil {
		return ""
	}
	var keyErr *remoteaccess.KeyError
	if errors.As(err, &keyErr) && keyErr != nil {
		return keyErr.Key
	}
	return remoteaccess.KeyOf(err)
}
