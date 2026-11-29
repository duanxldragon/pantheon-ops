-- Deploy leases are created by business bootstrap on fresh databases.
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_deploy_host_lease')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_deploy_host_lease' AND COLUMN_NAME='remote_attempt_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_deploy_host_lease ADD COLUMN remote_attempt_id BIGINT UNSIGNED NOT NULL DEFAULT 0');
PREPARE t19stmt FROM @sql; EXECUTE t19stmt; DEALLOCATE PREPARE t19stmt;
