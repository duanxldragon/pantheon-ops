package remoteaccess

import (
	"context"
	"crypto/subtle"
	"errors"
	"net"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"
)

const (
	authModePassword   = "password"
	authModePrivateKey = "private_key"
)

func verifyHostKey(expected string, key ssh.PublicKey) error {
	expected = strings.TrimSpace(expected)
	if expected == "" {
		return ErrHostKeyRequired
	}
	if key == nil {
		return ErrHostKeyMismatch
	}
	observed := strings.TrimSpace(ssh.FingerprintSHA256(key))
	if subtle.ConstantTimeCompare([]byte(observed), []byte(expected)) != 1 {
		return ErrHostKeyMismatch
	}
	return nil
}

func hostKeyCallback(expected string) ssh.HostKeyCallback {
	return func(_ string, _ net.Addr, key ssh.PublicKey) error {
		return verifyHostKey(expected, key)
	}
}

func sshAuthMethods(credential Credential) ([]ssh.AuthMethod, error) {
	switch strings.TrimSpace(credential.AuthMode) {
	case authModePassword:
		if credential.Password == "" {
			return nil, ErrCredentialInvalid
		}
		return []ssh.AuthMethod{ssh.Password(credential.Password)}, nil
	case authModePrivateKey:
		if strings.TrimSpace(credential.PrivateKey) == "" {
			return nil, ErrCredentialInvalid
		}
		signer, err := ssh.ParsePrivateKey([]byte(credential.PrivateKey))
		if err != nil {
			var passphraseErr *ssh.PassphraseMissingError
			if errors.As(err, &passphraseErr) {
				return nil, ErrCredentialUnsupported
			}
			return nil, ErrCredentialInvalid
		}
		return []ssh.AuthMethod{ssh.PublicKeys(signer)}, nil
	default:
		return nil, ErrCredentialUnsupported
	}
}

func resolveCredential(ctx context.Context, resolver CredentialResolver, target Target) (Credential, error) {
	if target.CredentialRefID == 0 {
		return Credential{}, ErrCredentialRequired
	}
	if resolver == nil {
		return Credential{}, ErrCredentialResolveFailed
	}
	credential, err := resolver.ResolveRemoteCredential(ctx, target.CredentialRefID, target.BusinessScopeID, target.DataScope)
	if err != nil {
		if IsCredentialError(err) {
			return Credential{}, &KeyError{Key: KeyOf(err)}
		}
		return Credential{}, ErrCredentialResolveFailed
	}
	if strings.TrimSpace(credential.Username) == "" {
		return Credential{}, ErrCredentialInvalid
	}
	switch strings.TrimSpace(credential.AuthMode) {
	case authModePassword:
		if credential.Password == "" {
			return Credential{}, ErrCredentialInvalid
		}
	case authModePrivateKey:
		if strings.TrimSpace(credential.PrivateKey) == "" {
			return Credential{}, ErrCredentialInvalid
		}
	default:
		return Credential{}, ErrCredentialUnsupported
	}
	return credential, nil
}

func classifyContextError(ctx context.Context, err error) error {
	if ctx != nil && errors.Is(ctx.Err(), context.DeadlineExceeded) {
		return ErrTimeout
	}
	if ctx != nil && errors.Is(ctx.Err(), context.Canceled) {
		return ErrCancelled
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return ErrTimeout
	}
	if errors.Is(err, context.Canceled) {
		return ErrCancelled
	}
	var netErr net.Error
	if errors.As(err, &netErr) && netErr.Timeout() {
		return ErrTimeout
	}
	// Never downgrade an already-classified remote error (host-key mismatch,
	// auth failure, credential failure, etc.) into a timeout during the
	// deadline race window.
	if KeyOf(err) != "" {
		return nil
	}
	// The connection deadline and the context timer share the same instant.
	// The socket can fail with EOF just before the context timer records
	// DeadlineExceeded, so also classify an expired context deadline.
	if ctx != nil && ctx.Err() == nil {
		if deadline, ok := ctx.Deadline(); ok && !time.Now().Before(deadline) {
			return ErrTimeout
		}
	}
	return nil
}

func classifyDialError(ctx context.Context, err error) error {
	if classified := classifyContextError(ctx, err); classified != nil {
		return classified
	}
	return ErrNetworkFailed
}

func classifySSHError(ctx context.Context, err error) error {
	if IsHostKeyError(err) {
		return &KeyError{Key: KeyOf(err)}
	}
	if classified := classifyContextError(ctx, err); classified != nil {
		return classified
	}
	lower := strings.ToLower(err.Error())
	if strings.Contains(lower, "unable to authenticate") || strings.Contains(lower, "no supported methods remain") {
		return ErrAuthFailed
	}
	return ErrConnectionFailed
}

// dialSSH opens one bounded SSH connection to an authorized target. The
// connection moment uses ctx plus the explicit connect/handshake timeouts, and
// cancellation closes the in-flight TCP connection; after a successful
// handshake the connection lifetime belongs to the caller.
func dialSSH(ctx context.Context, target Target, credential Credential, limits Limits) (*ssh.Client, error) {
	client, _, err := dialSSHConn(ctx, target, credential, limits, time.Time{})
	return client, err
}

// dialSSHConn is dialSSH with an optional absolute connection deadline and
// the underlying net.Conn returned for callers that enforce operation-level
// deadlines (SFTP). A zero operationDeadline clears the deadline after the
// handshake, preserving shell session semantics.
func dialSSHConn(ctx context.Context, target Target, credential Credential, limits Limits, operationDeadline time.Time) (*ssh.Client, net.Conn, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	limits = limits.normalized()
	if strings.TrimSpace(target.Address) == "" {
		return nil, nil, ErrNetworkFailed
	}
	if strings.TrimSpace(target.HostKeyFingerprint) == "" {
		return nil, nil, ErrHostKeyRequired
	}
	if !operationDeadline.IsZero() && time.Now().After(operationDeadline) {
		return nil, nil, ErrTimeout
	}
	authMethods, err := sshAuthMethods(credential)
	if err != nil {
		return nil, nil, err
	}
	config := &ssh.ClientConfig{
		User:            credential.Username,
		Auth:            authMethods,
		HostKeyCallback: hostKeyCallback(target.HostKeyFingerprint),
		Timeout:         limits.ConnectTimeout,
	}
	connectCtx, cancel := context.WithTimeout(ctx, limits.ConnectTimeout)
	defer cancel()
	handshakeDeadline := time.Now().Add(limits.HandshakeTimeout)
	if deadline, ok := connectCtx.Deadline(); ok && deadline.Before(handshakeDeadline) {
		handshakeDeadline = deadline
	}
	if !operationDeadline.IsZero() && operationDeadline.Before(handshakeDeadline) {
		handshakeDeadline = operationDeadline
	}
	dialer := &net.Dialer{Timeout: limits.ConnectTimeout}
	conn, err := dialer.DialContext(connectCtx, "tcp", target.Address)
	if err != nil {
		return nil, nil, classifyDialError(ctx, err)
	}
	if err := conn.SetDeadline(handshakeDeadline); err != nil {
		_ = conn.Close()
		return nil, nil, ErrNetworkFailed
	}
	stop := context.AfterFunc(connectCtx, func() {
		_ = conn.Close()
	})
	sshConn, chans, reqs, err := ssh.NewClientConn(conn, target.Address, config)
	if !stop() && connectCtx.Err() != nil {
		_ = conn.Close()
		if err == nil {
			err = connectCtx.Err()
		}
	}
	if err != nil {
		_ = conn.Close()
		if connectCtx.Err() != nil {
			return nil, nil, classifyDialError(ctx, connectCtx.Err())
		}
		if !operationDeadline.IsZero() && !time.Now().Before(operationDeadline) {
			return nil, nil, ErrTimeout
		}
		return nil, nil, classifySSHError(ctx, err)
	}
	if err := conn.SetDeadline(operationDeadline); err != nil {
		_ = conn.Close()
		return nil, nil, ErrConnectionFailed
	}
	return ssh.NewClient(sshConn, chans, reqs), conn, nil
}
