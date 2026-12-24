package recording

import "time"

const (
	keyRequestFailed = "request.failed"
	keyNotFound      = "business.cmdb.recording.notFound"
	keyReplayFailed  = "business.cmdb.recording.replayFailed"
	keyRecordingOff  = "business.cmdb.recording.disabled"
)

// Response is the metadata-only recording read model. Ciphertext and plaintext
// terminal content are never part of list/detail responses.
type Response struct {
	ID         uint64  `json:"id"`
	HostID     uint64  `json:"hostId"`
	HostName   string  `json:"hostName"`
	SessionID  string  `json:"sessionId"`
	Actor      string  `json:"actor"`
	Status     string  `json:"status"`
	Format     string  `json:"format"`
	Cols       int     `json:"cols"`
	Rows       int     `json:"rows"`
	EventCount int     `json:"eventCount"`
	Bytes      int64   `json:"bytes"`
	StartedAt  string  `json:"startedAt"`
	EndedAt    *string `json:"endedAt,omitempty"`
	ExpiresAt  *string `json:"expiresAt,omitempty"`
}

// ReplayResponse carries the decrypted asciicast v2 content for one authorized
// replay request. It is never cached or persisted by callers.
type ReplayResponse struct {
	ID         uint64  `json:"id"`
	SessionID  string  `json:"sessionId"`
	Status     string  `json:"status"`
	Format     string  `json:"format"`
	Cols       int     `json:"cols"`
	Rows       int     `json:"rows"`
	EventCount int     `json:"eventCount"`
	Bytes      int64   `json:"bytes"`
	StartedAt  string  `json:"startedAt"`
	EndedAt    *string `json:"endedAt,omitempty"`
	Content    string  `json:"content"`
}

func formatTimePtr(value *time.Time) *string {
	if value == nil {
		return nil
	}
	formatted := value.UTC().Format(time.RFC3339)
	return &formatted
}

func toResponse(row *Recording) Response {
	if row == nil {
		return Response{}
	}
	return Response{
		ID:         row.ID,
		HostID:     row.HostID,
		HostName:   row.HostName,
		SessionID:  row.SessionID,
		Actor:      row.Actor,
		Status:     row.Status,
		Format:     row.Format,
		Cols:       row.Cols,
		Rows:       row.Rows,
		EventCount: row.EventCount,
		Bytes:      row.Bytes,
		StartedAt:  row.StartedAt.UTC().Format(time.RFC3339),
		EndedAt:    formatTimePtr(row.EndedAt),
		ExpiresAt:  formatTimePtr(row.ExpiresAt),
	}
}
