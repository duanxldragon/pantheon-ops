-- T14/B down: restore the pre-000046 obs_ names. No row is deleted; a schema
-- version rollback to 45 is only meaningful with the matching binary.
-- Guarded in both directions so a partially applied pair stays resumable.

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_datasource' AND INDEX_NAME='idx_biz_observability_datasource_dept_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_datasource' AND INDEX_NAME='idx_obs_prometheus_datasource_dept_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_datasource RENAME INDEX idx_biz_observability_datasource_dept_id TO idx_obs_prometheus_datasource_dept_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_datasource' AND INDEX_NAME='idx_biz_observability_datasource_deleted_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_datasource' AND INDEX_NAME='idx_obs_prometheus_datasource_deleted_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_datasource RENAME INDEX idx_biz_observability_datasource_deleted_at TO idx_obs_prometheus_datasource_deleted_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_datasource')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_prometheus_datasource')>0,
  'SELECT 1',
  'RENAME TABLE biz_observability_datasource TO obs_prometheus_datasource');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_query_history')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_query_history')>0,
  'SELECT 1',
  'RENAME TABLE biz_observability_query_history TO obs_query_history');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_saved_view')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_saved_view')>0,
  'SELECT 1',
  'RENAME TABLE biz_observability_saved_view TO obs_saved_view');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_query_budget')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_query_owner_budget')>0,
  'SELECT 1',
  'RENAME TABLE biz_observability_query_budget TO obs_query_owner_budget');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_schema_capability')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_schema_capability')>0,
  'SELECT 1',
  'RENAME TABLE biz_observability_schema_capability TO obs_schema_capability');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;
