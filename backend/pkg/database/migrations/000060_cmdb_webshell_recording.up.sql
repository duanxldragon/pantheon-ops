-- CMDB Phase 4 batch 5 bastion WebShell recording metadata and per-tenant
-- recording switch/retention policy. Terminal content is stored only when the
-- tenant policy enables recording, encrypted with AES-256-GCM (v1: prefix) and
-- deleted after the retention window.
CREATE TABLE IF NOT EXISTS `biz_cmdb_webshell_recording` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `host_id` BIGINT UNSIGNED NOT NULL,
  `host_name` VARCHAR(128) NOT NULL DEFAULT '',
  `session_id` VARCHAR(64) NOT NULL,
  `actor` VARCHAR(64) NOT NULL DEFAULT '',
  `status` VARCHAR(16) NOT NULL DEFAULT 'recording',
  `format` VARCHAR(16) NOT NULL DEFAULT 'asciicast-v2',
  `cols` INT NOT NULL DEFAULT 80,
  `rows` INT NOT NULL DEFAULT 24,
  `event_count` INT NOT NULL DEFAULT 0,
  `bytes` BIGINT NOT NULL DEFAULT 0,
  `content_cipher` LONGTEXT NULL,
  `started_at` DATETIME(3) NOT NULL,
  `ended_at` DATETIME(3) NULL,
  `expires_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cmdb_recording_session` (`session_id`),
  KEY `idx_cmdb_recording_tenant_time` (`tenant_id`, `started_at`),
  KEY `idx_cmdb_recording_host` (`host_id`),
  KEY `idx_cmdb_recording_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `biz_cmdb_webshell_recording_setting` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `retention_days` INT NOT NULL DEFAULT 30,
  `updated_by` VARCHAR(64) NOT NULL DEFAULT '',
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cmdb_recording_setting_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
