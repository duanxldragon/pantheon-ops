-- Resolve all outstanding remote commands before removing the guard.
SET @has_guard := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_deploy_host_lease' AND COLUMN_NAME='remote_attempt_id');
SET @remote_in_flight := 0;
SET @sql := IF(@has_guard=0, 'SELECT 1', 'SELECT COUNT(*) INTO @remote_in_flight FROM biz_deploy_host_lease WHERE remote_attempt_id <> 0');
PREPARE t19stmt FROM @sql; EXECUTE t19stmt; DEALLOCATE PREPARE t19stmt;
SET @sql := CASE
  WHEN @has_guard=0 THEN 'SELECT 1'
  WHEN @remote_in_flight>0 THEN 'SELECT reconcile_remote_commands_before_rollback FROM biz_deploy_host_lease'
  ELSE 'ALTER TABLE biz_deploy_host_lease DROP COLUMN remote_attempt_id'
END;
PREPARE t19stmt FROM @sql; EXECUTE t19stmt; DEALLOCATE PREPARE t19stmt;
