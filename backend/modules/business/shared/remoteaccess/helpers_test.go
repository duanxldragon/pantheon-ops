package remoteaccess

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
)

type fakeResolver struct {
	mu      sync.Mutex
	cred    Credential
	err     error
	calls   int
	lastRef uint64
}

func (f *fakeResolver) ResolveRemoteCredential(_ context.Context, credentialID, _ uint64, _ *common.DataScopeReq) (Credential, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls++
	f.lastRef = credentialID
	if f.err != nil {
		return Credential{}, f.err
	}
	return f.cred, nil
}

type recordingSink struct {
	mu     sync.Mutex
	events []Event
}

func (r *recordingSink) Record(_ context.Context, event Event) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.events = append(r.events, event)
}

func (r *recordingSink) snapshot() []Event {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make([]Event, len(r.events))
	copy(out, r.events)
	return out
}

func (r *recordingSink) waitFor(t *testing.T, predicate func(Event) bool) Event {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		for _, event := range r.snapshot() {
			if predicate(event) {
				return event
			}
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("expected event not recorded; events=%+v", r.snapshot())
	return Event{}
}

func validCredential() Credential {
	return Credential{Username: "tester", AuthMode: "password", Password: "correct-horse-battery"}
}
