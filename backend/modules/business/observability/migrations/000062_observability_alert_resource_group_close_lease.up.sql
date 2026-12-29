-- Observability alert correlation and leader election:
-- 1. Structured alert resource bindings and explicit grouping keys on rules and
--    events (FLOW-014 / F7).
-- 2. Terminal close provenance on events (closed_by / closed_at).
-- 3. Single-row durable leader lease for AlertEvaluator (MOD-007).
--
-- The alert tables themselves are materialised by the observability module
-- bootstrap (AutoMigrate allowed by the deployment guide); every statement here
-- is guarded so this migration is a no-op when those tables do not exist yet
-- and idempotent when AutoMigrate already added a column or index.

CREATE TABLE IF NOT EXISTS `biz_observability_alert_evaluator_lease` (
  `lease_key` VARCHAR(191) NOT NULL,
  `holder_id` VARCHAR(191) NOT NULL DEFAULT '',
  `expires_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`lease_key`),
  KEY `idx_observability_alert_evaluator_lease_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- biz_observability_alert_rule: resource binding + group key
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND COLUMN_NAME='resource_type')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule ADD COLUMN resource_type VARCHAR(32) NOT NULL DEFAULT ''''');
PREPARE t62a FROM @sql; EXECUTE t62a; DEALLOCATE PREPARE t62a;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND COLUMN_NAME='resource_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule ADD COLUMN resource_id BIGINT UNSIGNED NOT NULL DEFAULT 0');
PREPARE t62b FROM @sql; EXECUTE t62b; DEALLOCATE PREPARE t62b;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND COLUMN_NAME='resource_name')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule ADD COLUMN resource_name VARCHAR(191) NOT NULL DEFAULT ''''');
PREPARE t62c FROM @sql; EXECUTE t62c; DEALLOCATE PREPARE t62c;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND COLUMN_NAME='group_key')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule ADD COLUMN group_key VARCHAR(191) NOT NULL DEFAULT ''''');
PREPARE t62d FROM @sql; EXECUTE t62d; DEALLOCATE PREPARE t62d;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND COLUMN_NAME='resource_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='idx_biz_observability_alert_rule_resource_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule ADD INDEX idx_biz_observability_alert_rule_resource_id (resource_id)');
PREPARE t62e FROM @sql; EXECUTE t62e; DEALLOCATE PREPARE t62e;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND COLUMN_NAME='group_key')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='idx_biz_observability_alert_rule_group_key')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule ADD INDEX idx_biz_observability_alert_rule_group_key (group_key)');
PREPARE t62f FROM @sql; EXECUTE t62f; DEALLOCATE PREPARE t62f;

-- biz_observability_alert_event: resource binding, group key, close provenance
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='resource_type')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event ADD COLUMN resource_type VARCHAR(32) NOT NULL DEFAULT ''''');
PREPARE t62g FROM @sql; EXECUTE t62g; DEALLOCATE PREPARE t62g;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='resource_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event ADD COLUMN resource_id BIGINT UNSIGNED NOT NULL DEFAULT 0');
PREPARE t62h FROM @sql; EXECUTE t62h; DEALLOCATE PREPARE t62h;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='resource_name')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event ADD COLUMN resource_name VARCHAR(191) NOT NULL DEFAULT ''''');
PREPARE t62i FROM @sql; EXECUTE t62i; DEALLOCATE PREPARE t62i;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='group_key')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event ADD COLUMN group_key VARCHAR(191) NOT NULL DEFAULT ''''');
PREPARE t62j FROM @sql; EXECUTE t62j; DEALLOCATE PREPARE t62j;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='closed_by')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event ADD COLUMN closed_by VARCHAR(64) NULL');
PREPARE t62k FROM @sql; EXECUTE t62k; DEALLOCATE PREPARE t62k;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='closed_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event ADD COLUMN closed_at DATETIME(3) NULL');
PREPARE t62l FROM @sql; EXECUTE t62l; DEALLOCATE PREPARE t62l;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='resource_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_biz_observability_alert_event_resource_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event ADD INDEX idx_biz_observability_alert_event_resource_id (resource_id)');
PREPARE t62m FROM @sql; EXECUTE t62m; DEALLOCATE PREPARE t62m;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='group_key')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_biz_observability_alert_event_group_key')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event ADD INDEX idx_biz_observability_alert_event_group_key (group_key)');
PREPARE t62n FROM @sql; EXECUTE t62n; DEALLOCATE PREPARE t62n;
