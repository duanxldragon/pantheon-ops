-- Metadata-only single-host command execution and fixed Linux inspection run
-- history for CMDB. Neither table stores command text, command output, file or
-- terminal content, credentials, private keys or host addresses.
CREATE TABLE IF NOT EXISTS `biz_cmdb_host_command_execution` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `host_id` BIGINT UNSIGNED NOT NULL,
  `actor` VARCHAR(64) NOT NULL DEFAULT '',
  `result` VARCHAR(32) NOT NULL,
  `exit_code` INT NOT NULL DEFAULT 0,
  `output_bytes` BIGINT NOT NULL DEFAULT 0,
  `truncated` TINYINT(1) NOT NULL DEFAULT 0,
  `duration_ms` BIGINT NOT NULL DEFAULT 0,
  `error_key` VARCHAR(128) NOT NULL DEFAULT '',
  `occurred_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_cmdb_command_exec_tenant_host_time` (`tenant_id`, `host_id`, `occurred_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `biz_cmdb_host_inspection_run` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `host_id` BIGINT UNSIGNED NOT NULL,
  `actor` VARCHAR(64) NOT NULL DEFAULT '',
  `profile` VARCHAR(64) NOT NULL DEFAULT '',
  `result` VARCHAR(32) NOT NULL,
  `overall_status` VARCHAR(16) NOT NULL DEFAULT '',
  `error_key` VARCHAR(128) NOT NULL DEFAULT '',
  `check_count` INT NOT NULL DEFAULT 0,
  `pass_count` INT NOT NULL DEFAULT 0,
  `warn_count` INT NOT NULL DEFAULT 0,
  `fail_count` INT NOT NULL DEFAULT 0,
  `unknown_count` INT NOT NULL DEFAULT 0,
  `duration_ms` BIGINT NOT NULL DEFAULT 0,
  `checks` JSON NULL,
  `occurred_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_cmdb_inspection_run_tenant_host_time` (`tenant_id`, `host_id`, `occurred_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
