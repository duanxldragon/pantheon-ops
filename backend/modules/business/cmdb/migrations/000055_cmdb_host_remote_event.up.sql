-- Metadata-only CMDB remote access events for WebShell and host file manager.
-- Never stores credentials, terminal output, file content or host addresses.
CREATE TABLE IF NOT EXISTS `biz_cmdb_host_remote_event` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `host_id` BIGINT UNSIGNED NOT NULL,
  `actor` VARCHAR(64) NOT NULL DEFAULT '',
  `session_id` VARCHAR(64) NOT NULL DEFAULT '',
  `kind` VARCHAR(64) NOT NULL,
  `operation` VARCHAR(64) NOT NULL DEFAULT '',
  `path` VARCHAR(512) NOT NULL DEFAULT '',
  `target_path` VARCHAR(512) NOT NULL DEFAULT '',
  `result` VARCHAR(32) NOT NULL,
  `error_key` VARCHAR(128) NOT NULL DEFAULT '',
  `bytes` BIGINT NOT NULL DEFAULT 0,
  `duration_ms` BIGINT NOT NULL DEFAULT 0,
  `occurred_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_cmdb_remote_event_tenant_host_time` (`tenant_id`, `host_id`, `occurred_at`),
  KEY `idx_cmdb_host_remote_event_session_id` (`session_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
