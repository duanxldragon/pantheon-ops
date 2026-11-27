-- T14: extension business tenant ownership (T01 classification: T04 remainder).
-- Adds tenant_id to the 12 extension tables outside the T04 core set and moves
-- the three natural-name unique keys to tenant-first variants so two tenants
-- may reuse the same name. Idempotent: every statement is guarded by
-- information_schema, so reruns are no-ops and a fresh install that creates the
-- tables afterwards via AutoMigrate simply skips the missing-table branch.
-- tenant_id = 0 keeps its platform/global meaning for legacy rows.

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_server')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_server' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_argocd_server ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_repository')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_repository' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_argocd_repository ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_application')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_application' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_argocd_application ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_sync_history')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_sync_history' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_argocd_sync_history ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_cicd_webhook_event')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_cicd_webhook_event' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_cicd_webhook_event ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_storage')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_storage' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE filedist_storage ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_file')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_file' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE filedist_file ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_task')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_task' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE filedist_task ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_target')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_target' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE filedist_target ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_k8s_helm_release')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_k8s_helm_release' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_k8s_helm_release ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_k8s_install')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_k8s_install' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_k8s_install ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_k8s_release')=0 OR
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_k8s_release' AND COLUMN_NAME='tenant_id')>0,
  'SELECT 1',
  'ALTER TABLE biz_k8s_release ADD COLUMN tenant_id BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER id');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

-- Tenant-first unique key variants (drop the global-name index, then add the
-- tenant-scoped one; each step is independently guarded).

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_server' AND INDEX_NAME='idx_biz_argocd_server_name')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_server' AND INDEX_NAME='idx_biz_argocd_server_name' AND SEQ_IN_INDEX=1 AND COLUMN_NAME='tenant_id')=1,
  'SELECT 1',
  'ALTER TABLE biz_argocd_server DROP INDEX idx_biz_argocd_server_name');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_server')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_argocd_server' AND INDEX_NAME='idx_biz_argocd_server_name' AND SEQ_IN_INDEX=1 AND COLUMN_NAME='tenant_id')=1,
  'SELECT 1',
  'ALTER TABLE biz_argocd_server ADD UNIQUE INDEX idx_biz_argocd_server_name (tenant_id, name)');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_storage' AND INDEX_NAME='idx_filedist_storage_name')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_storage' AND INDEX_NAME='idx_filedist_storage_name' AND SEQ_IN_INDEX=1 AND COLUMN_NAME='tenant_id')=1,
  'SELECT 1',
  'ALTER TABLE filedist_storage DROP INDEX idx_filedist_storage_name');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_storage')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_storage' AND INDEX_NAME='idx_filedist_storage_name' AND SEQ_IN_INDEX=1 AND COLUMN_NAME='tenant_id')=1,
  'SELECT 1',
  'ALTER TABLE filedist_storage ADD UNIQUE INDEX idx_filedist_storage_name (tenant_id, name)');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_k8s_release' AND INDEX_NAME='uk_k8s_release_idempotency')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_k8s_release' AND INDEX_NAME='uk_k8s_release_idempotency' AND SEQ_IN_INDEX=1 AND COLUMN_NAME='tenant_id')=1,
  'SELECT 1',
  'ALTER TABLE biz_k8s_release DROP INDEX uk_k8s_release_idempotency');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_k8s_release')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='biz_k8s_release' AND INDEX_NAME='uk_k8s_release_idempotency' AND SEQ_IN_INDEX=1 AND COLUMN_NAME='tenant_id')=1,
  'SELECT 1',
  'ALTER TABLE biz_k8s_release ADD UNIQUE INDEX uk_k8s_release_idempotency (tenant_id, idempotency_key)');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

-- Supporting read index: extension lists filter by tenant first.
SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_task')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_task' AND INDEX_NAME='idx_filedist_task_tenant')>0,
  'SELECT 1',
  'ALTER TABLE filedist_task ADD INDEX idx_filedist_task_tenant (tenant_id)');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_target')=0 OR
  (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='filedist_target' AND INDEX_NAME='idx_filedist_target_tenant')>0,
  'SELECT 1',
  'ALTER TABLE filedist_target ADD INDEX idx_filedist_target_tenant (tenant_id)');
PREPARE t14stmt FROM @sql; EXECUTE t14stmt; DEALLOCATE PREPARE t14stmt;
