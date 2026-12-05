SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_cmdb_host' AND COLUMN_NAME='source_type')=0,
  'SELECT 1',
  'ALTER TABLE biz_cmdb_host DROP COLUMN source_type');
PREPARE t48down FROM @sql; EXECUTE t48down; DEALLOCATE PREPARE t48down;
