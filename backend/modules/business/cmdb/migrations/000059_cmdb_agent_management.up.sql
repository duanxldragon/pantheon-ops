-- CMDB Phase 4 batch 4 tenant agent management for token-authenticated,
-- one-way read-only host reporting. Stores only token SHA-256 digest and a
-- short hint; never plaintext tokens, credentials, commands or output.
CREATE TABLE IF NOT EXISTS `biz_cmdb_agent` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `name` VARCHAR(100) NOT NULL,
  `host_id` BIGINT UNSIGNED NOT NULL,
  `token_hash` VARCHAR(64) NOT NULL,
  `token_hint` VARCHAR(32) NOT NULL DEFAULT '',
  `status` VARCHAR(16) NOT NULL DEFAULT 'active',
  `last_report_at` DATETIME(3) DEFAULT NULL,
  `last_agent_version` VARCHAR(64) NOT NULL DEFAULT '',
  `report_count` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_by` VARCHAR(64) NOT NULL DEFAULT '',
  `updated_by` VARCHAR(64) NOT NULL DEFAULT '',
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_cmdb_agent_tenant_name` (`tenant_id`, `name`),
  UNIQUE KEY `uk_cmdb_agent_tenant_host` (`tenant_id`, `host_id`),
  UNIQUE KEY `uk_cmdb_agent_token_hash` (`token_hash`),
  KEY `idx_cmdb_agent_tenant_status` (`tenant_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
