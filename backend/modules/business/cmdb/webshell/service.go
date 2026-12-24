package webshell

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

// HostResolver authorizes a host inside the caller's tenant and DataScope.
type HostResolver interface {
	ResolveRemoteTarget(ctx context.Context, id uint64, dataScope *common.DataScopeReq) (*host.RemoteTarget, error)
}

// Session state constants.
const (
	StatePending   = "pending"
	StateAttaching = "attaching"
	StateAttached  = "attached"
	StateClosing   = "closing"
	StateClosed    = "closed"

	reasonAttachTimeout = "attach_timeout"
)

// AttachHandle is the one-time attach result bound to a pending session.
type AttachHandle struct {
	SessionID string
	HostID    uint64
	HostName  string
	TenantID  uint64
	UserID    uint64
	CreatedAt time.Time
	Shell     remoteaccess.ShellSession
	Recording RecordingHandle
}

type userCountKey struct {
	tenantID uint64
	userID   uint64
}

type hostCountKey struct {
	tenantID uint64
	hostID   uint64
}

type session struct {
	ID             string
	TenantID       uint64
	HostID         uint64
	UserID         uint64
	HostName       string
	State          string
	CreatedAt      time.Time
	ExpiresAt      time.Time
	AttachedAt     time.Time
	ClosedAt       time.Time
	AttachUsed     bool
	Shell          remoteaccess.ShellSession
	Recording      RecordingHandle
	forcedReason   string
	countsReleased bool
	finalized      bool
}

// Service owns in-memory WebShell sessions, concurrency accounting and
// lifecycle events. Terminal content is only persisted when the tenant
// recording policy is enabled; it is encrypted at rest by the recording sink.
type Service struct {
	hosts    HostResolver
	provider remoteaccess.ShellSessionProvider
	events   remoteaccess.EventSink
	limits   remoteaccess.Limits
	recorder Recorder
	policy   RecordingPolicy

	mu        sync.Mutex
	sessions  map[string]*session
	active    int
	userCount map[userCountKey]int
	hostCount map[hostCountKey]int

	wg sync.WaitGroup
}

// NewService creates the CMDB WebShell service over the shared shell provider.
func NewService(hosts HostResolver, provider remoteaccess.ShellSessionProvider, events remoteaccess.EventSink, limits remoteaccess.Limits) *Service {
	if events == nil {
		events = remoteaccess.NoopEventSink{}
	}
	return &Service{
		hosts:     hosts,
		provider:  provider,
		events:    events,
		limits:    limits.WithDefaults(),
		sessions:  make(map[string]*session),
		userCount: make(map[userCountKey]int),
		hostCount: make(map[hostCountKey]int),
	}
}

// SetRecording configures the optional session recorder and the effective
// per-tenant recording switch/retention policy. Passing a nil recorder or a
// disabled policy turns recording off without affecting WebShell behavior.
func (s *Service) SetRecording(recorder Recorder, policy RecordingPolicy) {
	if s == nil {
		return
	}
	s.recorder = recorder
	s.policy = policy
}

func (s *Service) record(event remoteaccess.Event) {
	if s == nil || s.events == nil {
		return
	}
	if event.OccurredAt.IsZero() {
		event.OccurredAt = time.Now()
	}
	s.events.Record(context.Background(), event)
}

func (s *Service) reserveLocked(uk userCountKey, hk hostCountKey) error {
	if s.active >= s.limits.MaxShellsGlobal ||
		s.userCount[uk] >= s.limits.MaxShellsPerUser ||
		s.hostCount[hk] >= s.limits.MaxShellsPerHost {
		return ErrTooManySessions
	}
	s.active++
	s.userCount[uk]++
	s.hostCount[hk]++
	return nil
}

func (s *Service) unreserveLocked(uk userCountKey, hk hostCountKey) {
	if s.active > 0 {
		s.active--
	}
	if s.userCount[uk] > 0 {
		s.userCount[uk]--
		if s.userCount[uk] == 0 {
			delete(s.userCount, uk)
		}
	}
	if s.hostCount[hk] > 0 {
		s.hostCount[hk]--
		if s.hostCount[hk] == 0 {
			delete(s.hostCount, hk)
		}
	}
}

func (s *Service) releaseSessionLocked(sess *session) {
	if sess == nil || sess.countsReleased {
		return
	}
	sess.countsReleased = true
	s.unreserveLocked(
		userCountKey{tenantID: sess.TenantID, userID: sess.UserID},
		hostCountKey{tenantID: sess.TenantID, hostID: sess.HostID},
	)
}

func (s *Service) purgeClosedLocked(now time.Time) {
	for id, sess := range s.sessions {
		if sess.State != StateClosed && sess.State != StateClosing {
			continue
		}
		if !sess.ClosedAt.IsZero() && now.Sub(sess.ClosedAt) > 5*time.Minute {
			delete(s.sessions, id)
		}
	}
	if len(s.sessions) <= 2048 {
		return
	}
	for id, sess := range s.sessions {
		if sess.State == StateClosed && len(s.sessions) > 1024 {
			delete(s.sessions, id)
		}
	}
}

func newSessionID() (string, error) {
	var random [16]byte
	if _, err := rand.Read(random[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(random[:]), nil
}

// CreateSession authorizes the host, enforces concurrency limits, opens the
// SSH PTY through the shared provider and returns a pending session.
func (s *Service) CreateSession(ctx context.Context, tenantID, userID, hostID uint64, dataScope *common.DataScopeReq) (*CreateSessionResponse, error) {
	if s == nil || s.provider == nil || s.hosts == nil {
		return nil, remoteaccess.ErrConnectionFailed
	}
	if ctx == nil {
		ctx = context.Background()
	}
	started := time.Now()
	actor := strconv.FormatUint(userID, 10)
	failCreate := func(err error, evTenant uint64) (*CreateSessionResponse, error) {
		result, key := eventOutcome(err)
		s.record(remoteaccess.Event{
			TenantID:   evTenant,
			HostID:     hostID,
			Actor:      actor,
			Kind:       "webshell.session_create",
			Operation:  "webshell.create",
			Result:     result,
			ErrorKey:   key,
			DurationMs: time.Since(started).Milliseconds(),
			OccurredAt: time.Now(),
		})
		return nil, err
	}
	target, err := s.hosts.ResolveRemoteTarget(ctx, hostID, dataScope)
	if err != nil {
		return failCreate(err, tenantID)
	}
	evTenant := target.TenantID
	if evTenant == 0 {
		evTenant = tenantID
	}
	if target.HostID == 0 {
		return failCreate(errors.New("business.cmdb.host.notFound"), evTenant)
	}
	uk := userCountKey{tenantID: evTenant, userID: userID}
	hk := hostCountKey{tenantID: evTenant, hostID: hostID}
	s.mu.Lock()
	s.purgeClosedLocked(started)
	if err := s.reserveLocked(uk, hk); err != nil {
		s.mu.Unlock()
		return failCreate(err, evTenant)
	}
	id, idErr := newSessionID()
	if idErr != nil {
		s.unreserveLocked(uk, hk)
		s.mu.Unlock()
		return failCreate(remoteaccess.ErrConnectionFailed, evTenant)
	}
	sessionID := id
	s.mu.Unlock()

	rtTarget := remoteaccess.Target{
		TenantID:           evTenant,
		HostID:             target.HostID,
		Hostname:           target.Hostname,
		Address:            target.Address,
		HostKeyFingerprint: target.HostKeyFingerprint,
		BusinessScopeID:    target.BusinessScopeID,
		CredentialRefID:    target.CredentialRefID,
		DataScope:          dataScope,
	}
	opts := remoteaccess.ShellOptions{
		SessionID:    sessionID,
		Term:         "xterm-256color",
		Cols:         120,
		Rows:         36,
		IdleTimeout:  s.limits.ShellIdleTimeout,
		MaxDuration:  s.limits.ShellMaxDuration,
		AttachExpiry: s.limits.AttachTimeout,
	}
	shell, err := s.provider.OpenShell(ctx, rtTarget, actor, opts)
	if err != nil {
		s.mu.Lock()
		s.unreserveLocked(uk, hk)
		s.mu.Unlock()
		return failCreate(err, evTenant)
	}
	expiresAt := started.Add(s.limits.AttachTimeout)
	policy := RecordingPolicyFrom(ctx)
	if !policy.Enabled && s.policy.Enabled {
		policy = s.policy
	}
	var recording RecordingHandle
	if s.recorder != nil && policy.Enabled {
		if handle, recErr := s.recorder.Start(RecordingMeta{
			TenantID:      evTenant,
			HostID:        hostID,
			HostName:      target.Hostname,
			SessionID:     sessionID,
			Actor:         actor,
			Cols:          opts.Cols,
			Rows:          opts.Rows,
			RetentionDays: policy.RetentionDays,
		}); recErr == nil {
			recording = handle
		}
	}
	sess := &session{
		ID:        sessionID,
		TenantID:  evTenant,
		HostID:    hostID,
		UserID:    userID,
		HostName:  target.Hostname,
		State:     StatePending,
		CreatedAt: started,
		ExpiresAt: expiresAt,
		Shell:     shell,
		Recording: recording,
	}
	s.mu.Lock()
	if existing, exists := s.sessions[sessionID]; exists && existing.State != StateClosed {
		s.unreserveLocked(uk, hk)
		s.mu.Unlock()
		_ = shell.Close()
		return failCreate(remoteaccess.ErrConnectionFailed, evTenant)
	}
	s.sessions[sessionID] = sess
	s.mu.Unlock()

	s.wg.Add(1)
	go s.watchSession(sess)
	s.record(remoteaccess.Event{
		TenantID:   evTenant,
		HostID:     hostID,
		Actor:      actor,
		SessionID:  sessionID,
		Kind:       "webshell.session_created",
		Operation:  "webshell.create",
		Result:     remoteaccess.ResultSuccess,
		DurationMs: time.Since(started).Milliseconds(),
		OccurredAt: time.Now(),
	})
	return &CreateSessionResponse{
		SessionID:     sessionID,
		HostID:        hostID,
		HostName:      target.Hostname,
		State:         StatePending,
		CreatedAt:     started.Format(time.RFC3339),
		ExpiresAt:     expiresAt.Format(time.RFC3339),
		WebSocketPath: fmt.Sprintf("/api/v1/business/cmdb/hosts/%d/webshell/sessions/%s/ws", hostID, sessionID),
	}, nil
}

func (s *Service) watchSession(sess *session) {
	defer s.wg.Done()
	timer := time.NewTimer(time.Until(sess.ExpiresAt))
	defer timer.Stop()
	timerC := timer.C
	closedCh := sess.Shell.Closed()
	for {
		select {
		case <-closedCh:
			reason := sess.Shell.CloseReason()
			s.mu.Lock()
			if sess.forcedReason != "" {
				reason = sess.forcedReason
			}
			s.mu.Unlock()
			s.finishSession(sess, reason)
			return
		case <-timerC:
			timerC = nil
			s.expirePendingSession(sess)
		}
	}
}

func (s *Service) expirePendingSession(sess *session) {
	s.mu.Lock()
	current := s.sessions[sess.ID]
	shouldClose := current == sess && !sess.finalized && sess.State == StatePending
	if shouldClose {
		sess.State = StateClosing
		sess.forcedReason = reasonAttachTimeout
	}
	s.mu.Unlock()
	if shouldClose {
		_ = sess.Shell.Close()
	}
}

func (s *Service) finishSession(sess *session, reason string) {
	if s == nil || sess == nil {
		return
	}
	now := time.Now()
	s.mu.Lock()
	if sess.finalized {
		s.mu.Unlock()
		return
	}
	sess.finalized = true
	if sess.State != StateClosed {
		sess.State = StateClosed
	}
	if sess.ClosedAt.IsZero() {
		sess.ClosedAt = now
	}
	s.releaseSessionLocked(sess)
	if sess.Recording != nil {
		sess.Recording.Close(reason)
		sess.Recording = nil
	}
	meta := remoteaccess.Event{
		TenantID:   sess.TenantID,
		HostID:     sess.HostID,
		Actor:      strconv.FormatUint(sess.UserID, 10),
		SessionID:  sess.ID,
		Kind:       "webshell.session_closed",
		Operation:  "webshell.close",
		DurationMs: now.Sub(sess.CreatedAt).Milliseconds(),
		OccurredAt: now,
	}
	s.mu.Unlock()
	meta.Result, meta.ErrorKey = closeOutcome(reason)
	s.record(meta)
}

// PrepareAttach re-authorizes the host, verifies the session binding and marks
// the one-time attach in progress. Only a pending, unexpired session bound to
// the same user, tenant and host can attach.
func (s *Service) PrepareAttach(ctx context.Context, tenantID, userID, hostID uint64, sessionID string, dataScope *common.DataScopeReq) (*AttachHandle, error) {
	if s == nil || s.hosts == nil {
		return nil, ErrSessionNotFound
	}
	if ctx == nil {
		ctx = context.Background()
	}
	target, err := s.hosts.ResolveRemoteTarget(ctx, hostID, dataScope)
	if err != nil {
		return nil, err
	}
	evTenant := target.TenantID
	if evTenant == 0 {
		evTenant = tenantID
	}
	now := time.Now()
	s.mu.Lock()
	session, ok := s.sessions[sessionID]
	if !ok {
		s.mu.Unlock()
		return nil, ErrSessionNotFound
	}
	if session.TenantID != evTenant || session.UserID != userID || session.HostID != hostID {
		s.mu.Unlock()
		return nil, ErrSessionNotFound
	}
	if session.State == StateClosed || session.State == StateClosing {
		s.mu.Unlock()
		return nil, ErrSessionExpired
	}
	if session.State == StatePending && now.After(session.ExpiresAt) {
		session.State = StateClosing
		session.forcedReason = reasonAttachTimeout
		shell := session.Shell
		s.mu.Unlock()
		_ = shell.Close()
		return nil, ErrSessionExpired
	}
	if session.State != StatePending || session.AttachUsed {
		s.mu.Unlock()
		return nil, ErrSessionUsed
	}
	session.AttachUsed = true
	session.State = StateAttaching
	handle := &AttachHandle{
		SessionID: session.ID,
		HostID:    session.HostID,
		HostName:  session.HostName,
		TenantID:  session.TenantID,
		UserID:    session.UserID,
		CreatedAt: session.CreatedAt,
		Shell:     session.Shell,
		Recording: session.Recording,
	}
	s.mu.Unlock()
	return handle, nil
}

// MarkAttached finalizes the WebSocket attachment after Upgrade succeeds.
func (s *Service) MarkAttached(sessionID string) bool {
	if s == nil {
		return false
	}
	now := time.Now()
	var meta remoteaccess.Event
	s.mu.Lock()
	session, ok := s.sessions[sessionID]
	if !ok || session.State != StateAttaching || session.finalized {
		s.mu.Unlock()
		return false
	}
	session.State = StateAttached
	session.AttachedAt = now
	meta = remoteaccess.Event{
		TenantID:   session.TenantID,
		HostID:     session.HostID,
		Actor:      strconv.FormatUint(session.UserID, 10),
		SessionID:  session.ID,
		Kind:       "webshell.session_attached",
		Operation:  "webshell.attach",
		Result:     remoteaccess.ResultSuccess,
		DurationMs: now.Sub(session.CreatedAt).Milliseconds(),
		OccurredAt: now,
	}
	s.mu.Unlock()
	s.record(meta)
	return true
}

// CancelSession closes a session that failed before or during attach.
func (s *Service) CancelSession(sessionID, reason string) {
	if s == nil {
		return
	}
	s.mu.Lock()
	session, ok := s.sessions[sessionID]
	if !ok || session.finalized || session.State == StateClosed {
		s.mu.Unlock()
		return
	}
	if reason == "" {
		reason = "attach_failed"
	}
	session.forcedReason = reason
	if session.State == StatePending {
		session.State = StateClosing
	}
	shell := session.Shell
	s.mu.Unlock()
	if shell != nil {
		_ = shell.Close()
	}
}

// RecordAttachRejected records a rejected pre-upgrade attach attempt.
func (s *Service) RecordAttachRejected(tenantID, hostID, userID uint64, sessionID, errorKey string) {
	if s == nil {
		return
	}
	s.record(remoteaccess.Event{
		TenantID:  tenantID,
		HostID:    hostID,
		Actor:     strconv.FormatUint(userID, 10),
		SessionID: sessionID,
		Kind:      "webshell.attach_rejected",
		Operation: "webshell.attach",
		Result:    remoteaccess.ResultRejected,
		ErrorKey:  errorKey,
	})
}

// RecordBridgeViolation records a post-upgrade protocol violation.
func (s *Service) RecordBridgeViolation(tenantID, hostID uint64, actor, sessionID, errorKey string) {
	if s == nil {
		return
	}
	s.record(remoteaccess.Event{
		TenantID:  tenantID,
		HostID:    hostID,
		Actor:     actor,
		SessionID: sessionID,
		Kind:      "webshell.protocol_violation",
		Operation: "webshell.bridge",
		Result:    remoteaccess.ResultFailed,
		ErrorKey:  errorKey,
	})
}

// Shutdown closes every live session and waits for watchers to finish.
func (s *Service) Shutdown(ctx context.Context) error {
	if s == nil {
		return nil
	}
	if ctx == nil {
		ctx = context.Background()
	}
	s.mu.Lock()
	shells := make([]remoteaccess.ShellSession, 0, len(s.sessions))
	for _, session := range s.sessions {
		if session.finalized || session.Shell == nil {
			continue
		}
		if session.forcedReason == "" {
			session.forcedReason = "server_shutdown"
		}
		if session.State == StatePending {
			session.State = StateClosing
		}
		shells = append(shells, session.Shell)
	}
	s.mu.Unlock()
	for _, shell := range shells {
		_ = shell.Close()
	}
	done := make(chan struct{})
	go func() {
		s.wg.Wait()
		close(done)
	}()
	select {
	case <-done:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func eventOutcome(err error) (result, errorKey string) {
	if err == nil {
		return remoteaccess.ResultSuccess, ""
	}
	key := KeyOf(err)
	switch key {
	case remoteaccess.KeyTimeout:
		return remoteaccess.ResultTimeout, key
	case remoteaccess.KeyCancelled:
		return remoteaccess.ResultCancelled, key
	default:
		if key == "" {
			key = messageKey(err)
		}
		return remoteaccess.ResultFailed, key
	}
}

func closeOutcome(reason string) (result, errorKey string) {
	switch reason {
	case "idle_timeout", "max_duration", reasonAttachTimeout:
		return remoteaccess.ResultTimeout, remoteaccess.KeyTimeout
	case "protocol_error":
		return remoteaccess.ResultFailed, KeyProtocolInvalid
	case "attach_failed", "server_shutdown":
		return remoteaccess.ResultFailed, remoteaccess.KeyConnectionFailed
	case "remote_error":
		return remoteaccess.ResultFailed, ""
	default:
		return remoteaccess.ResultSuccess, ""
	}
}

func messageKey(err error) string {
	if err == nil {
		return ""
	}
	if key := KeyOf(err); key != "" {
		return key
	}
	message := strings.TrimSpace(common.ErrMessage(err))
	if strings.HasPrefix(message, "business.") || strings.HasPrefix(message, "common.") || strings.HasPrefix(message, "permission.") {
		return message
	}
	return ""
}
