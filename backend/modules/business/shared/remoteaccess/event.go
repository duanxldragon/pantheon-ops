package remoteaccess

import (
	"context"
	"time"
)

const eventWriteTimeout = 5 * time.Second

func recordEvent(ctx context.Context, sink EventSink, event Event) {
	if sink == nil {
		return
	}
	if ctx == nil {
		ctx = context.Background()
	}
	// Auditing must still record the terminal outcome (including cancellation
	// and timeout) after the request context has been canceled. Keep context
	// values (tenant identity) but detach cancellation and bound the write.
	writeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), eventWriteTimeout)
	defer cancel()
	if event.OccurredAt.IsZero() {
		event.OccurredAt = time.Now()
	}
	event.Path = truncateEventText(event.Path, 512)
	event.TargetPath = truncateEventText(event.TargetPath, 512)
	defer func() {
		_ = recover()
	}()
	sink.Record(writeCtx, event)
}

func eventResult(err error) (result, errorKey string) {
	if err == nil {
		return ResultSuccess, ""
	}
	key := KeyOf(err)
	switch key {
	case KeyTimeout:
		return ResultTimeout, key
	case KeyCancelled:
		return ResultCancelled, key
	default:
		return ResultFailed, key
	}
}

func recordHostKeyEvent(ctx context.Context, sink EventSink, target Target, actor, sessionID, operation string, err error) {
	if sink == nil || !IsHostKeyError(err) {
		return
	}
	recordEvent(ctx, sink, Event{
		TenantID:  target.TenantID,
		HostID:    target.HostID,
		Actor:     actor,
		SessionID: sessionID,
		Kind:      "security.host_key",
		Operation: operation,
		Result:    ResultRejected,
		ErrorKey:  KeyOf(err),
	})
}

func eventResultForClose(reason string) (result, errorKey string) {
	switch reason {
	case "idle_timeout", "max_duration":
		return ResultTimeout, KeyTimeout
	case "remote_error":
		return ResultFailed, ""
	default:
		return ResultSuccess, ""
	}
}
