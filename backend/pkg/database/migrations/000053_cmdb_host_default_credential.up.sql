-- CMDB host default credential reference so host collection and deploy workbenches
-- can inherit a business-scoped credential without forcing repeated secret selection.
-- Guarded because AutoMigrate may already have materialised the column in tests.
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_cmdb_host')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_cmdb_host' AND COLUMN_NAME='default_credential_ref_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_cmdb_host ADD COLUMN default_credential_ref_id BIGINT UNSIGNED NOT NULL DEFAULT 0 COMMENT ''default deploy credential reference id''');
PREPARE t53stmt FROM @sql; EXECUTE t53stmt; DEALLOCATE PREPARE t53stmt;
