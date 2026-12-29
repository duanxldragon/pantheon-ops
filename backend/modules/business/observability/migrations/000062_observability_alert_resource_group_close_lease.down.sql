-- Reverse 000062. Every step is guarded because the alert tables may be absent
-- (fresh migration chain before module bootstrap) and AutoMigrate may have
-- materialised some columns independently.

DROP TABLE IF EXISTS `biz_observability_alert_evaluator_lease`;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_biz_observability_alert_event_group_key')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event DROP INDEX idx_biz_observability_alert_event_group_key');
PREPARE t62d1 FROM @sql; EXECUTE t62d1; DEALLOCATE PREPARE t62d1;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_biz_observability_alert_event_resource_id')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event DROP INDEX idx_biz_observability_alert_event_resource_id');
PREPARE t62d2 FROM @sql; EXECUTE t62d2; DEALLOCATE PREPARE t62d2;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='closed_at')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event DROP COLUMN closed_at');
PREPARE t62d3 FROM @sql; EXECUTE t62d3; DEALLOCATE PREPARE t62d3;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='closed_by')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event DROP COLUMN closed_by');
PREPARE t62d4 FROM @sql; EXECUTE t62d4; DEALLOCATE PREPARE t62d4;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='group_key')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event DROP COLUMN group_key');
PREPARE t62d5 FROM @sql; EXECUTE t62d5; DEALLOCATE PREPARE t62d5;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='resource_name')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event DROP COLUMN resource_name');
PREPARE t62d6 FROM @sql; EXECUTE t62d6; DEALLOCATE PREPARE t62d6;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='resource_id')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event DROP COLUMN resource_id');
PREPARE t62d7 FROM @sql; EXECUTE t62d7; DEALLOCATE PREPARE t62d7;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND COLUMN_NAME='resource_type')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event DROP COLUMN resource_type');
PREPARE t62d8 FROM @sql; EXECUTE t62d8; DEALLOCATE PREPARE t62d8;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='idx_biz_observability_alert_rule_group_key')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule DROP INDEX idx_biz_observability_alert_rule_group_key');
PREPARE t62d9 FROM @sql; EXECUTE t62d9; DEALLOCATE PREPARE t62d9;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='idx_biz_observability_alert_rule_resource_id')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule DROP INDEX idx_biz_observability_alert_rule_resource_id');
PREPARE t62d10 FROM @sql; EXECUTE t62d10; DEALLOCATE PREPARE t62d10;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND COLUMN_NAME='group_key')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule DROP COLUMN group_key');
PREPARE t62d11 FROM @sql; EXECUTE t62d11; DEALLOCATE PREPARE t62d11;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND COLUMN_NAME='resource_name')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule DROP COLUMN resource_name');
PREPARE t62d12 FROM @sql; EXECUTE t62d12; DEALLOCATE PREPARE t62d12;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND COLUMN_NAME='resource_id')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule DROP COLUMN resource_id');
PREPARE t62d13 FROM @sql; EXECUTE t62d13; DEALLOCATE PREPARE t62d13;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND COLUMN_NAME='resource_type')=0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule DROP COLUMN resource_type');
PREPARE t62d14 FROM @sql; EXECUTE t62d14; DEALLOCATE PREPARE t62d14;
