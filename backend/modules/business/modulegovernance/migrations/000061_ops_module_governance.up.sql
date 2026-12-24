-- Ops module governance desired-state and optional integration configuration.
-- Desired state is instance-scoped intent; runtime state stays in process.
CREATE TABLE IF NOT EXISTS `biz_ops_module_state` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `module_id` VARCHAR(64) NOT NULL,
  `desired_state` VARCHAR(16) NOT NULL DEFAULT 'enabled',
  `config_version` BIGINT UNSIGNED NOT NULL DEFAULT 1,
  `updated_by` VARCHAR(64) NOT NULL DEFAULT '',
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ops_module_state_module` (`module_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `biz_ops_module_integration` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `integration_id` VARCHAR(128) NOT NULL,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `required` TINYINT(1) NOT NULL DEFAULT 0,
  `config_schema_version` INT NOT NULL DEFAULT 1,
  `config_scope` VARCHAR(32) NOT NULL DEFAULT 'instance',
  `validation_status` VARCHAR(32) NOT NULL DEFAULT 'valid',
  `last_validation_error` VARCHAR(512) NOT NULL DEFAULT '',
  `changed_by` VARCHAR(64) NOT NULL DEFAULT '',
  `changed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ops_module_integration_id` (`integration_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `biz_ops_module_governance_audit` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `target_type` VARCHAR(32) NOT NULL,
  `target_id` VARCHAR(128) NOT NULL,
  `action` VARCHAR(32) NOT NULL,
  `before_state` VARCHAR(128) NOT NULL DEFAULT '',
  `after_state` VARCHAR(128) NOT NULL DEFAULT '',
  `actor` VARCHAR(64) NOT NULL DEFAULT '',
  `result` VARCHAR(16) NOT NULL,
  `error_message` VARCHAR(512) NOT NULL DEFAULT '',
  `created_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ops_module_audit_target` (`target_type`, `target_id`),
  KEY `idx_ops_module_audit_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
