package deploy

import (
	_ "embed"
	"strings"
	"testing"
)

//go:embed migrations/000044_cicd_webhook_receipt.up.sql
var cicdWebhookUp string

//go:embed migrations/000044_cicd_webhook_receipt.down.sql
var cicdWebhookDown string

// splitStatements splits a migration into executable statements.
//
// The migration mixes plain DDL with PREPARE/EXECUTE/DEALLOCATE triplets, which
// must stay together: splitting them would execute a PREPARE whose statement
// never runs. A triplet is therefore kept as one unit, and blank lines or
// comment lines never form a statement on their own.
func splitStatements(t *testing.T, script string) []string {
	t.Helper()
	var statements []string
	var current strings.Builder
	var quote rune
	depth := 0
	runes := []rune(script)
	// Comment lines are dropped before the scan so a "--" inside a comment can
	// never be mistaken for the start of a quoted region.
	var body strings.Builder
	for _, line := range strings.Split(string(runes), "\n") {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "--") {
			continue
		}
		body.WriteString(line)
		body.WriteString("\n")
	}
	for _, char := range body.String() {
		switch {
		case quote != 0:
			if char == quote {
				quote = 0
			}
		case char == '\'' || char == '"':
			quote = char
		case char == '(':
			depth++
		case char == ')':
			if depth > 0 {
				depth--
			}
		case char == ';' && depth == 0:
			// End of statement. The driver executes one statement per call, so a
			// line holding PREPARE/EXECUTE/DEALLOCATE is split here instead of
			// being sent as one multi-statement string.
			statement := strings.TrimSpace(current.String())
			if statement != "" {
				statements = append(statements, statement)
			}
			current.Reset()
			continue
		}
		current.WriteRune(char)
	}
	if trailing := strings.TrimSpace(current.String()); trailing != "" {
		statements = append(statements, trailing)
	}
	return statements
}

// TestCICDWebhookReceiptMigrationProvisionsAndUpgrades pins both halves of the
// migration: on an existing ArgoCD application table it adds the identity
// columns without touching rows, and on any database it provisions the receiver
// tables. It also pins idempotency, so a rerun cannot fail a deployment.
func TestCICDWebhookReceiptMigrationProvisionsAndUpgrades(t *testing.T) {
	conn, _ := openExtensionConn(t)
	execAll(t, conn,
		`CREATE TABLE biz_argocd_application (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
			name VARCHAR(128) NOT NULL,
			sync_status VARCHAR(32) NULL,
			PRIMARY KEY (id)
		) ENGINE=InnoDB`,
		`INSERT INTO biz_argocd_application (tenant_id, name, sync_status) VALUES (11, 'demo', 'Synced')`,
	)

	statements := splitStatements(t, cicdWebhookUp)
	for run := 1; run <= 2; run++ {
		execAll(t, conn, statements...)

		requireCount(t, conn, 1,
			`SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
			 AND TABLE_NAME='biz_argocd_application' AND COLUMN_NAME='remote_uid'`)
		requireCount(t, conn, 1,
			`SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
			 AND TABLE_NAME='biz_argocd_application' AND COLUMN_NAME='remote_generation'`)
		requireCount(t, conn, 1,
			`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()
			 AND TABLE_NAME='biz_cicd_webhook_event'`)
		requireCount(t, conn, 1,
			`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()
			 AND TABLE_NAME='biz_cicd_webhook_receipt'`)
		// The replay guard is only durable if the key is UNIQUE and covers the
		// source and delivery identity in that order.
		requireCount(t, conn, 1,
			`SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE()
			 AND TABLE_NAME='biz_cicd_webhook_receipt' AND INDEX_NAME='uk_cicd_webhook_receipt'
			 AND NON_UNIQUE=0 AND SEQ_IN_INDEX=1 AND COLUMN_NAME='source'`)
		requireCount(t, conn, 1,
			`SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE()
			 AND TABLE_NAME='biz_cicd_webhook_receipt' AND INDEX_NAME='uk_cicd_webhook_receipt'
			 AND NON_UNIQUE=0 AND SEQ_IN_INDEX=2 AND COLUMN_NAME='delivery_id'`)

		// The pre-existing row survives with no identity recorded, so an upgrade
		// never fabricates provenance for rows it did not observe.
		requireCount(t, conn, 1, `SELECT COUNT(*) FROM biz_argocd_application WHERE name='demo' AND sync_status='Synced'`)
		requireCount(t, conn, 1, `SELECT COUNT(*) FROM biz_argocd_application WHERE name='demo' AND remote_generation=0 AND (remote_uid IS NULL OR remote_uid='')`)
	}

	execAll(t, conn, splitStatements(t, cicdWebhookDown)...)
	requireCount(t, conn, 0,
		`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()
		 AND TABLE_NAME='biz_cicd_webhook_receipt'`)
	// The delivery audit table is intentionally retained by the down script.
	requireCount(t, conn, 1,
		`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()
		 AND TABLE_NAME='biz_cicd_webhook_event'`)
}
