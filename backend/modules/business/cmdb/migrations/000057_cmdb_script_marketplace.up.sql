-- Script marketplace definitions for CMDB Phase 4 batch 2.
-- Stores tenant-authored or built-in (tenant_id = 0) script templates,
-- parameter schemas and inspection DSL checks. Never stores credentials,
-- rendered commands, command output or terminal content.
CREATE TABLE IF NOT EXISTS `biz_cmdb_script` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `key` VARCHAR(64) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `description` VARCHAR(500) NOT NULL DEFAULT '',
  `kind` VARCHAR(16) NOT NULL,
  `is_builtin` TINYINT(1) NOT NULL DEFAULT 0,
  `body` TEXT NOT NULL,
  `parameters` JSON NULL,
  `checks` JSON NULL,
  `timeout_seconds` INT NOT NULL DEFAULT 30,
  `status` VARCHAR(16) NOT NULL DEFAULT 'active',
  `version` INT NOT NULL DEFAULT 1,
  `created_by` VARCHAR(64) NOT NULL DEFAULT '',
  `updated_by` VARCHAR(64) NOT NULL DEFAULT '',
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cmdb_script_tenant_key` (`tenant_id`, `key`),
  KEY `idx_cmdb_script_tenant_kind_status` (`tenant_id`, `kind`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
