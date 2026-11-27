-- T12A: provision the Argo CD webhook receiver tables.
--
-- The receiver itself is not mounted (see the task evidence: a delivery carries
-- no tenant provenance, so in multi mode it must fail closed). Its tables are
-- still provisioned, because the module contract needs them the moment a
-- receiver is enabled: without biz_cicd_webhook_event an accepted delivery has
-- nowhere to go, and without biz_cicd_webhook_receipt a retried delivery would
-- be applied twice.
--
-- biz_cicd_webhook_receipt carries a unique key on (source, delivery_id). That
-- key is the durable replay guard: it survives restarts and holds across
-- concurrent receivers, which an in-memory set cannot.
--
-- Idempotent: CREATE TABLE IF NOT EXISTS makes a rerun a no-op, and a fresh
-- install that AutoMigrates the models afterwards simply finds the tables
-- already present.

CREATE TABLE IF NOT EXISTS biz_cicd_webhook_event (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  source VARCHAR(32) NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  repository VARCHAR(255) NULL,
  ref VARCHAR(255) NULL,
  commit_sha VARCHAR(128) NULL,
  commit_msg TEXT NULL,
  author VARCHAR(128) NULL,
  payload LONGTEXT NULL,
  processed TINYINT(1) NOT NULL DEFAULT 0,
  processed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_cicd_webhook_event_tenant (tenant_id),
  KEY idx_cicd_webhook_event_source (source)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS biz_cicd_webhook_receipt (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  source VARCHAR(32) NOT NULL,
  delivery_id VARCHAR(190) NOT NULL,
  received_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_cicd_webhook_receipt (source, delivery_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Argo CD object identity and generation, used to refuse a status update that
-- describes an older observation of the same application. Both statements are
-- guarded, so a rerun, or a fresh install that already AutoMigrated the
-- columns, or a database where the table does not exist yet, is a no-op.
-- The column shapes match the model exactly: remote_uid is
-- nullable like any plain string field, remote_generation is NOT NULL DEFAULT 0.
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_application')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_application' AND COLUMN_NAME='remote_uid')>0,
  'SELECT 1',
  'ALTER TABLE biz_argocd_application ADD COLUMN remote_uid VARCHAR(64) NULL');
PREPARE t12uid FROM @sql; EXECUTE t12uid; DEALLOCATE PREPARE t12uid;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_application')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_application' AND COLUMN_NAME='remote_generation')>0,
  'SELECT 1',
  'ALTER TABLE biz_argocd_application ADD COLUMN remote_generation BIGINT NOT NULL DEFAULT 0');
PREPARE t12gen FROM @sql; EXECUTE t12gen; DEALLOCATE PREPARE t12gen;
