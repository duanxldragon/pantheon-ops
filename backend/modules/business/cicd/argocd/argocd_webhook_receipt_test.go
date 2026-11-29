package argocd

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

func openReceiptTestDB(t *testing.T) *WebhookHandler {
	t.Helper()
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&WebhookEvent{}, &WebhookReceipt{}); err != nil {
		t.Fatal(err)
	}
	return &WebhookHandler{db: db}
}

func deliveryRequest(source, deliveryID, body string) *http.Request {
	req := httptest.NewRequest(http.MethodPost, "/webhook", strings.NewReader(body))
	switch source {
	case sourceGitHub:
		req.Header.Set("X-GitHub-Delivery", deliveryID)
	case sourceGitea:
		req.Header.Set("X-Gitea-Delivery", deliveryID)
	case sourceGitLab:
		req.Header.Set("X-Gitlab-Event-UUID", deliveryID)
	}
	return req
}

// TestClaimDeliveryRefusesReplay pins the durable replay guard: the first
// delivery is accepted and any repeat of the same identity is refused, so a
// retrying sender cannot make the receiver apply its effect twice.
func TestClaimDeliveryRefusesReplay(t *testing.T) {
	handler := openReceiptTestDB(t)
	const body = `{"ref":"refs/heads/main"}`
	req := deliveryRequest(sourceGitHub, "delivery-1", body)

	if err := handler.claimDelivery(sourceGitHub, req, []byte(body)); err != nil {
		t.Fatalf("first delivery: %v", err)
	}
	err := handler.claimDelivery(sourceGitHub, req, []byte(body))
	if !errors.Is(err, errDuplicateDelivery) {
		t.Fatalf("replay = %v, want errDuplicateDelivery", err)
	}

	var receipts []WebhookReceipt
	if dbErr := handler.db.Find(&receipts).Error; dbErr != nil {
		t.Fatal(dbErr)
	}
	if len(receipts) != 1 {
		t.Fatalf("receipt rows = %d, want 1", len(receipts))
	}
}

// TestClaimDeliveryIsolatesSources pins that the same sender-supplied value in
// two source namespaces is two distinct deliveries, not one.
func TestClaimDeliveryIsolatesSources(t *testing.T) {
	handler := openReceiptTestDB(t)
	const body = `{"ref":"refs/heads/main"}`

	if err := handler.claimDelivery(sourceGitHub, deliveryRequest(sourceGitHub, "shared-id", body), []byte(body)); err != nil {
		t.Fatalf("github delivery: %v", err)
	}
	if err := handler.claimDelivery(sourceGitea, deliveryRequest(sourceGitea, "shared-id", body), []byte(body)); err != nil {
		t.Fatalf("gitea delivery with the same id must be independent: %v", err)
	}
}

// TestClaimDeliveryFallsBackToBodyDigest pins the provider without a delivery
// identity: an identical body replay is refused, a changed body is not, so the
// guard degrades to content identity instead of accepting every repeat.
func TestClaimDeliveryFallsBackToBodyDigest(t *testing.T) {
	handler := openReceiptTestDB(t)
	req := httptest.NewRequest(http.MethodPost, "/webhook", nil)
	const body = `{"app":"demo","status":"Synced"}`

	if err := handler.claimDelivery(sourceArgoCD, req, []byte(body)); err != nil {
		t.Fatalf("first argocd delivery: %v", err)
	}
	if err := handler.claimDelivery(sourceArgoCD, req, []byte(body)); !errors.Is(err, errDuplicateDelivery) {
		t.Fatalf("identical body replay = %v, want errDuplicateDelivery", err)
	}
	if err := handler.claimDelivery(sourceArgoCD, req, []byte(`{"app":"demo","status":"Degraded"}`)); err != nil {
		t.Fatalf("changed body must be a new delivery: %v", err)
	}
}

// TestClaimDeliveryConcurrentReplayAdmitsOnce pins that the guard is decided by
// the database, not by the receiver: concurrent copies of one delivery yield
// exactly one acceptance.
func TestClaimDeliveryConcurrentReplayAdmitsOnce(t *testing.T) {
	handler := openReceiptTestDB(t)
	const body = `{"ref":"refs/heads/main"}`

	const copies = 8
	var (
		wg       sync.WaitGroup
		mu       sync.Mutex
		accepted int
	)
	for i := 0; i < copies; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			err := handler.claimDelivery(sourceGitHub, deliveryRequest(sourceGitHub, "racy", body), []byte(body))
			if err == nil {
				mu.Lock()
				accepted++
				mu.Unlock()
				return
			}
			if !errors.Is(err, errDuplicateDelivery) {
				t.Errorf("unexpected claim error: %v", err)
			}
		}()
	}
	wg.Wait()

	if accepted != 1 {
		t.Fatalf("accepted %d of %d concurrent copies, want exactly 1", accepted, copies)
	}
}

// TestClaimDeliveryWithoutDatabaseRefuses pins that a receiver which cannot
// record the delivery refuses it rather than processing it unguarded.
func TestClaimDeliveryWithoutDatabaseRefuses(t *testing.T) {
	handler := &WebhookHandler{}
	err := handler.claimDelivery(sourceGitHub, deliveryRequest(sourceGitHub, "x", "{}"), []byte("{}"))
	if err == nil || errors.Is(err, errDuplicateDelivery) {
		t.Fatalf("claim without a database = %v, want a storage error", err)
	}
}
