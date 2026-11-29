-- T14/B: rename the five query workspace tables to the biz_ prefix.
-- 000037 keeps creating the legacy obs_ names; this guarded rename runs after
-- it in the normal chain, after an explicit 000037 replay in dev bootstrap,
-- and after dirty-37 recovery. Every statement is idempotent.
-- Only the datasource indexes embed the table name; the query tables use
-- explicit idx_history_* / idx_view_* names and need no index rename.

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_prometheus_datasource')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_datasource')>0,
  'SELECT 1',
  'RENAME TABLE obs_prometheus_datasource TO biz_observability_datasource');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_query_history')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_query_history')>0,
  'SELECT 1',
  'RENAME TABLE obs_query_history TO biz_observability_query_history');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_saved_view')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_saved_view')>0,
  'SELECT 1',
  'RENAME TABLE obs_saved_view TO biz_observability_saved_view');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_query_owner_budget')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_query_budget')>0,
  'SELECT 1',
  'RENAME TABLE obs_query_owner_budget TO biz_observability_query_budget');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_schema_capability')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_schema_capability')>0,
  'SELECT 1',
  'RENAME TABLE obs_schema_capability TO biz_observability_schema_capability');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_datasource' AND INDEX_NAME='idx_obs_prometheus_datasource_dept_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_datasource' AND INDEX_NAME='idx_biz_observability_datasource_dept_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_datasource RENAME INDEX idx_obs_prometheus_datasource_dept_id TO idx_biz_observability_datasource_dept_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_datasource' AND INDEX_NAME='idx_obs_prometheus_datasource_deleted_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_datasource' AND INDEX_NAME='idx_biz_observability_datasource_deleted_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_datasource RENAME INDEX idx_obs_prometheus_datasource_deleted_at TO idx_biz_observability_datasource_deleted_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;
