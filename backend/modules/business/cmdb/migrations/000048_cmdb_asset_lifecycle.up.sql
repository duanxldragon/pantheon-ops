-- CMDB asset lifecycle provenance: distinguish manually maintained hosts from
-- CSV-imported inventory. Observation freshness is derived from the existing
-- connectivity_observed_at column, so no extra timestamp is duplicated here.
-- Guarded because AutoMigrate may already have materialised the column in tests.
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_cmdb_host')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_cmdb_host' AND COLUMN_NAME='source_type')>0,
  'SELECT 1',
  'ALTER TABLE biz_cmdb_host ADD COLUMN source_type VARCHAR(32) NOT NULL DEFAULT ''manual'' COMMENT ''manual | import''');
PREPARE t48stmt FROM @sql; EXECUTE t48stmt; DEALLOCATE PREPARE t48stmt;
