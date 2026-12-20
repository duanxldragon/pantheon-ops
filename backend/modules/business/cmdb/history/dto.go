package history

import (
	"errors"
	"time"
)

const (
	// CategoryCommand is a single-host command execution metadata record.
	CategoryCommand = "command"
	// CategoryInspection is a fixed baseline inspection run.
	CategoryInspection = "inspection"
	// CategoryCollection is a host configuration collection run.
	CategoryCollection = "collection"
	// CategoryRemote is a WebShell/file/security remote event.
	CategoryRemote = "remote"

	// KeyInvalidCategory is returned for an unsupported history category filter.
	KeyInvalidCategory = "business.cmdb.history.invalidCategory"
)

// ErrInvalidCategory reports an unsupported category query value.
var ErrInvalidCategory = errors.New(KeyInvalidCategory)

// Item is one metadata-only operation history entry. It never contains command
// text, command output, file content, terminal content, credentials or host
// addresses.
type Item struct {
	ID              string `json:"id"`
	Category        string `json:"category"`
	Kind            string `json:"kind"`
	Operation       string `json:"operation,omitempty"`
	Result          string `json:"result"`
	ErrorKey        string `json:"errorKey,omitempty"`
	Actor           string `json:"actor,omitempty"`
	DurationMs      int64  `json:"durationMs,omitempty"`
	OccurredAt      string `json:"occurredAt"`
	ExitCode        *int   `json:"exitCode,omitempty"`
	OutputBytes     int64  `json:"outputBytes,omitempty"`
	Truncated       bool   `json:"truncated,omitempty"`
	Path            string `json:"path,omitempty"`
	TargetPath      string `json:"targetPath,omitempty"`
	Bytes           int64  `json:"bytes,omitempty"`
	InspectionRunID uint64 `json:"inspectionRunId,omitempty"`
	OverallStatus   string `json:"overallStatus,omitempty"`
	CheckCount      int    `json:"checkCount,omitempty"`
	PassCount       int    `json:"passCount,omitempty"`
	WarnCount       int    `json:"warnCount,omitempty"`
	FailCount       int    `json:"failCount,omitempty"`
	UnknownCount    int    `json:"unknownCount,omitempty"`
}

// ListResponse wraps the latest unified operation history entries.
type ListResponse struct {
	Items []Item `json:"items"`
}

type sortableItem struct {
	occurred time.Time
	sequence uint64
	item     Item
}
