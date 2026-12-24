-- Schedule center jobs, runs and leases for CMDB Phase 4 batch 3.
-- Jobs store tenant scheduling configuration only. Runs and per-host results
-- store metadata/fixed status only; never command text, rendered commands,
-- stdout/stderr, credentials, host addresses or runtime parameter values.
CREATE TABLE IF NOT EXISTS `biz_cmdb_schedule_job` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `name` VARCHAR(100) NOT NULL,
  `description` VARCHAR(500) NOT NULL DEFAULT '',
  `script_id` BIGINT UNSIGNED NOT NULL,
  `script_key` VARCHAR(64) NOT NULL DEFAULT '',
  `script_name` VARCHAR(100) NOT NULL DEFAULT '',
  `script_kind` VARCHAR(16) NOT NULL,
  `script_builtin` TINYINT(1) NOT NULL DEFAULT 0,
  `cron_expr` VARCHAR(128) NOT NULL,
  `timezone` VARCHAR(64) NOT NULL DEFAULT 'UTC',
  `host_ids` JSON NULL,
  `params` JSON NULL,
  `enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `next_fire_at` DATETIME(3) DEFAULT NULL,
  `last_run_at` DATETIME(3) DEFAULT NULL,
  `last_run_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `last_run_status` VARCHAR(16) NOT NULL DEFAULT '',
  `last_error_key` VARCHAR(128) NOT NULL DEFAULT '',
  `last_duration_ms` INT NOT NULL DEFAULT 0,
  `created_by` VARCHAR(64) NOT NULL DEFAULT '',
  `updated_by` VARCHAR(64) NOT NULL DEFAULT '',
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cmdb_schedule_job_tenant_name` (`tenant_id`, `name`),
  KEY `idx_cmdb_schedule_job_due` (`enabled`, `next_fire_at`),
  KEY `idx_cmdb_schedule_job_tenant_enabled` (`tenant_id`, `enabled`),
  KEY `idx_cmdb_schedule_job_script` (`script_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `biz_cmdb_schedule_run` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `job_id` BIGINT UNSIGNED NOT NULL,
  `trigger_source` VARCHAR(16) NOT NULL DEFAULT 'cron',
  `fire_instance` VARCHAR(128) NOT NULL,
  `scheduled_for` DATETIME(3) DEFAULT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'running',
  `host_count` INT NOT NULL DEFAULT 0,
  `success_count` INT NOT NULL DEFAULT 0,
  `failed_count` INT NOT NULL DEFAULT 0,
  `error_key` VARCHAR(128) NOT NULL DEFAULT '',
  `duration_ms` INT NOT NULL DEFAULT 0,
  `operator_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `host_results` JSON NULL,
  `started_at` DATETIME(3) NOT NULL,
  `finished_at` DATETIME(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cmdb_schedule_run_fire` (`job_id`, `fire_instance`),
  KEY `idx_cmdb_schedule_run_tenant_job_time` (`tenant_id`, `job_id`, `started_at`),
  KEY `idx_cmdb_schedule_run_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `biz_cmdb_schedule_lease` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `job_id` BIGINT UNSIGNED NOT NULL,
  `holder` VARCHAR(64) NOT NULL DEFAULT '',
  `lease_expire_at` DATETIME(3) DEFAULT NULL,
  `lease_version` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `renewed_at` DATETIME(3) DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cmdb_schedule_lease_job` (`job_id`),
  KEY `idx_cmdb_schedule_lease_expire` (`lease_expire_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
