-- Rollback default_credential_ref_id column on biz_cmdb_host.
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_cmdb_host')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_cmdb_host' AND COLUMN_NAME='default_credential_ref_id')=0,
  'SELECT 1',
  'ALTER TABLE biz_cmdb_host DROP COLUMN default_credential_ref_id');
PREPARE t53down FROM @sql; EXECUTE t53down; DEALLOCATE PREPARE t53down;
