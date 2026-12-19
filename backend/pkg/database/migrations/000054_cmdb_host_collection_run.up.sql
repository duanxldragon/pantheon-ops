-- Per-host collection run history for CMDB. Keeps one CollectedAt timestamp
-- per run and never stores credentials or raw connection details.
CREATE TABLE IF NOT EXISTS `biz_cmdb_host_collection_run` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `host_id` BIGINT UNSIGNED NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `error_key` VARCHAR(128) NOT NULL DEFAULT '',
  `duration_ms` BIGINT NOT NULL DEFAULT 0,
  `actor` VARCHAR(64) NOT NULL DEFAULT '',
  `trusted_new_host_key` TINYINT(1) NOT NULL DEFAULT 0,
  `collected_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_cmdb_collection_run_tenant_host_time` (`tenant_id`, `host_id`, `collected_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
