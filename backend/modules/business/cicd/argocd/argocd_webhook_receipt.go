package argocd

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"gorm.io/gorm"
)

// WebhookReceipt records one accepted webhook delivery so that a repeat of the
// same delivery is refused instead of writing a second event row and triggering
// a second sync. The unique key on (source, delivery_id) is the guard: it lives
// in the database, so it survives process restarts and holds across concurrent
// receivers, which an in-memory set would not.
//
// TenantID stays 0 for an unattributed delivery. It is deliberately not part of
// the unique key: a delivery authenticated with one shared secret must not be
// replayable once per tenant.
type WebhookReceipt struct {
	ID         uint64    `gorm:"primaryKey;autoIncrement" json:"id"`
	TenantID   uint64    `gorm:"column:tenant_id;not null;default:0" json:"-"`
	Source     string    `gorm:"column:source;size:32;not null;index:uk_cicd_webhook_receipt,unique,priority:1" json:"source"`
	DeliveryID string    `gorm:"column:delivery_id;size:190;not null;index:uk_cicd_webhook_receipt,unique,priority:2" json:"deliveryId"`
	ReceivedAt time.Time `gorm:"column:received_at;not null" json:"receivedAt"`
}

// TableName returns the biz_cicd_webhook_receipt table name.
func (WebhookReceipt) TableName() string {
	return "biz_cicd_webhook_receipt"
}

// errDuplicateDelivery reports a delivery the receiver has already accepted.
var errDuplicateDelivery = errors.New("cicd.webhook.duplicate_delivery")

// webhookDeliveryID returns the sender's delivery identity for a request.
//
// GitHub, Gitea and GitLab all stamp a per-delivery identifier header; Argo CD
// notifications carry none. When the header is absent the body digest is used
// instead, so a byte-identical replay is still refused rather than accepted as
// a fresh delivery.
func webhookDeliveryID(source string, r *http.Request, body []byte) string {
	switch source {
	case sourceGitHub:
		if id := strings.TrimSpace(r.Header.Get("X-GitHub-Delivery")); id != "" {
			return id
		}
	case sourceGitea:
		if id := strings.TrimSpace(r.Header.Get("X-Gitea-Delivery")); id != "" {
			return id
		}
	case sourceGitLab:
		if id := strings.TrimSpace(r.Header.Get("X-Gitlab-Event-UUID")); id != "" {
			return id
		}
	case sourceArgoCD:
		// No delivery identity is defined for Argo CD notifications.
	}
	digest := sha256.Sum256(body)
	return "body:" + hex.EncodeToString(digest[:])
}

// claimDelivery records the delivery and reports whether this receiver should
// process it.
//
// A duplicate reports errDuplicateDelivery and no error: the delivery was
// handled by an earlier call, which is a normal outcome for an at-least-once
// sender rather than a fault. Every other storage failure is returned as-is, so
// a receiver that cannot record the delivery refuses it instead of processing
// it twice.
func (h *WebhookHandler) claimDelivery(source string, r *http.Request, body []byte) error {
	if h.db == nil {
		return errors.New("database.not_initialized")
	}
	receipt := WebhookReceipt{
		Source:     source,
		DeliveryID: webhookDeliveryID(source, r, body),
		ReceivedAt: time.Now().UTC(),
	}
	if err := h.db.Create(&receipt).Error; err != nil {
		// A unique-key collision is the expected duplicate path. Distinguishing
		// it by reading the key back keeps the check independent of the driver's
		// error codes while still surfacing genuine storage failures.
		var existing WebhookReceipt
		lookupErr := h.db.Where("source = ? AND delivery_id = ?", receipt.Source, receipt.DeliveryID).
			First(&existing).Error
		if lookupErr == nil {
			return errDuplicateDelivery
		}
		if errors.Is(lookupErr, gorm.ErrRecordNotFound) {
			return err
		}
		return lookupErr
	}
	return nil
}

// writeDeliveryRejection answers a delivery the receiver refuses to process.
func writeDeliveryRejection(w http.ResponseWriter, err error) {
	if errors.Is(err, errDuplicateDelivery) {
		// At-least-once senders retry duplicates; answering 200 keeps them from
		// retrying a delivery that was already applied.
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, `{"status":"duplicate"}`)
		return
	}
	http.Error(w, "Internal server error", http.StatusInternalServerError)
}
