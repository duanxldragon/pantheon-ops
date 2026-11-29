-- Down for 000045: restore the historical filedist_* / obs_alert_* /
-- obs_notification_* names. Only names change; no rows are deleted.

-- filedist_storage
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_storage' AND INDEX_NAME='uk_biz_filedist_storage_name')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_storage' AND INDEX_NAME='uk_filedist_storage_name')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_storage RENAME INDEX uk_biz_filedist_storage_name TO uk_filedist_storage_name');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_storage' AND INDEX_NAME='idx_biz_filedist_storage_deleted_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_storage' AND INDEX_NAME='idx_filedist_storage_deleted_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_storage RENAME INDEX idx_biz_filedist_storage_deleted_at TO idx_filedist_storage_deleted_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

-- filedist_file
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_biz_filedist_file_storage_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_filedist_file_storage_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_file RENAME INDEX idx_biz_filedist_file_storage_id TO idx_filedist_file_storage_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_biz_filedist_file_md5')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_filedist_file_md5')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_file RENAME INDEX idx_biz_filedist_file_md5 TO idx_filedist_file_md5');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_biz_filedist_file_owner_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_filedist_file_owner_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_file RENAME INDEX idx_biz_filedist_file_owner_id TO idx_filedist_file_owner_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_biz_filedist_file_dept_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_filedist_file_dept_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_file RENAME INDEX idx_biz_filedist_file_dept_id TO idx_filedist_file_dept_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_biz_filedist_file_uploaded_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_filedist_file_uploaded_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_file RENAME INDEX idx_biz_filedist_file_uploaded_at TO idx_filedist_file_uploaded_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_biz_filedist_file_deleted_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file' AND INDEX_NAME='idx_filedist_file_deleted_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_file RENAME INDEX idx_biz_filedist_file_deleted_at TO idx_filedist_file_deleted_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

-- filedist_task
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_task' AND INDEX_NAME='idx_biz_filedist_task_file_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_task' AND INDEX_NAME='idx_filedist_task_file_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_task RENAME INDEX idx_biz_filedist_task_file_id TO idx_filedist_task_file_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_task' AND INDEX_NAME='idx_biz_filedist_task_status')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_task' AND INDEX_NAME='idx_filedist_task_status')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_task RENAME INDEX idx_biz_filedist_task_status TO idx_filedist_task_status');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_task' AND INDEX_NAME='idx_biz_filedist_task_owner_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_task' AND INDEX_NAME='idx_filedist_task_owner_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_task RENAME INDEX idx_biz_filedist_task_owner_id TO idx_filedist_task_owner_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_task' AND INDEX_NAME='idx_biz_filedist_task_dept_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_task' AND INDEX_NAME='idx_filedist_task_dept_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_task RENAME INDEX idx_biz_filedist_task_dept_id TO idx_filedist_task_dept_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_task' AND INDEX_NAME='idx_biz_filedist_task_deleted_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_task' AND INDEX_NAME='idx_filedist_task_deleted_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_task RENAME INDEX idx_biz_filedist_task_deleted_at TO idx_filedist_task_deleted_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

-- filedist_target
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_target' AND INDEX_NAME='idx_biz_filedist_target_task_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_target' AND INDEX_NAME='idx_filedist_target_task_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_target RENAME INDEX idx_biz_filedist_target_task_id TO idx_filedist_target_task_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_target' AND INDEX_NAME='idx_biz_filedist_target_host_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_target' AND INDEX_NAME='idx_filedist_target_host_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_target RENAME INDEX idx_biz_filedist_target_host_id TO idx_filedist_target_host_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_target' AND INDEX_NAME='idx_biz_filedist_target_status')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_target' AND INDEX_NAME='idx_filedist_target_status')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_target RENAME INDEX idx_biz_filedist_target_status TO idx_filedist_target_status');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_target' AND INDEX_NAME='idx_biz_filedist_target_deleted_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_target' AND INDEX_NAME='idx_filedist_target_deleted_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_filedist_target RENAME INDEX idx_biz_filedist_target_deleted_at TO idx_filedist_target_deleted_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

-- obs_alert_rule
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='uk_biz_observability_alert_rule_name')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='uk_obs_alert_rule_name')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule RENAME INDEX uk_biz_observability_alert_rule_name TO uk_obs_alert_rule_name');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='idx_biz_observability_alert_rule_datasource_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='idx_obs_alert_rule_datasource_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule RENAME INDEX idx_biz_observability_alert_rule_datasource_id TO idx_obs_alert_rule_datasource_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='idx_biz_observability_alert_rule_deleted_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='idx_obs_alert_rule_deleted_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule RENAME INDEX idx_biz_observability_alert_rule_deleted_at TO idx_obs_alert_rule_deleted_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='idx_biz_observability_alert_rule_dept_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule' AND INDEX_NAME='idx_obs_alert_rule_dept_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_rule RENAME INDEX idx_biz_observability_alert_rule_dept_id TO idx_obs_alert_rule_dept_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

-- obs_alert_event
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_biz_observability_alert_event_deleted_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_obs_alert_event_deleted_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event RENAME INDEX idx_biz_observability_alert_event_deleted_at TO idx_obs_alert_event_deleted_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_biz_observability_alert_event_dept_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_obs_alert_event_dept_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event RENAME INDEX idx_biz_observability_alert_event_dept_id TO idx_obs_alert_event_dept_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_biz_observability_alert_event_fired_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_obs_alert_event_fired_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event RENAME INDEX idx_biz_observability_alert_event_fired_at TO idx_obs_alert_event_fired_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_biz_observability_alert_event_rule_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event' AND INDEX_NAME='idx_obs_alert_event_rule_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_alert_event RENAME INDEX idx_biz_observability_alert_event_rule_id TO idx_obs_alert_event_rule_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

-- obs_notification_channel
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_channel' AND INDEX_NAME='uk_biz_observability_notification_channel_name')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_channel' AND INDEX_NAME='uk_obs_notification_channel_name')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_notification_channel RENAME INDEX uk_biz_observability_notification_channel_name TO uk_obs_notification_channel_name');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_channel' AND INDEX_NAME='idx_biz_observability_notification_channel_deleted_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_channel' AND INDEX_NAME='idx_obs_notification_channel_deleted_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_notification_channel RENAME INDEX idx_biz_observability_notification_channel_deleted_at TO idx_obs_notification_channel_deleted_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_channel' AND INDEX_NAME='idx_biz_observability_notification_channel_dept_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_channel' AND INDEX_NAME='idx_obs_notification_channel_dept_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_notification_channel RENAME INDEX idx_biz_observability_notification_channel_dept_id TO idx_obs_notification_channel_dept_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

-- obs_notification_log
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_biz_observability_notification_log_channel_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_obs_notification_log_channel_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_notification_log RENAME INDEX idx_biz_observability_notification_log_channel_id TO idx_obs_notification_log_channel_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_biz_observability_notification_log_deleted_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_obs_notification_log_deleted_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_notification_log RENAME INDEX idx_biz_observability_notification_log_deleted_at TO idx_obs_notification_log_deleted_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_biz_observability_notification_log_dept_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_obs_notification_log_dept_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_notification_log RENAME INDEX idx_biz_observability_notification_log_dept_id TO idx_obs_notification_log_dept_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_biz_observability_notification_log_event_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_obs_notification_log_event_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_notification_log RENAME INDEX idx_biz_observability_notification_log_event_id TO idx_obs_notification_log_event_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_biz_observability_notification_log_rule_id')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_obs_notification_log_rule_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_notification_log RENAME INDEX idx_biz_observability_notification_log_rule_id TO idx_obs_notification_log_rule_id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_biz_observability_notification_log_sent_at')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log' AND INDEX_NAME='idx_obs_notification_log_sent_at')>0,
  'SELECT 1',
  'ALTER TABLE biz_observability_notification_log RENAME INDEX idx_biz_observability_notification_log_sent_at TO idx_obs_notification_log_sent_at');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

-- Tables
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_storage')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_storage')>0,
  'SELECT 1',
  'RENAME TABLE biz_filedist_storage TO filedist_storage');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_file')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_file')>0,
  'SELECT 1',
  'RENAME TABLE biz_filedist_file TO filedist_file');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_task')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_task')>0,
  'SELECT 1',
  'RENAME TABLE biz_filedist_task TO filedist_task');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_filedist_target')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_target')>0,
  'SELECT 1',
  'RENAME TABLE biz_filedist_target TO filedist_target');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_rule')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_alert_rule')>0,
  'SELECT 1',
  'RENAME TABLE biz_observability_alert_rule TO obs_alert_rule');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_alert_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_alert_event')>0,
  'SELECT 1',
  'RENAME TABLE biz_observability_alert_event TO obs_alert_event');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_channel')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_notification_channel')>0,
  'SELECT 1',
  'RENAME TABLE biz_observability_notification_channel TO obs_notification_channel');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_observability_notification_log')=0 OR
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='obs_notification_log')>0,
  'SELECT 1',
  'RENAME TABLE biz_observability_notification_log TO obs_notification_log');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;
