-- Retained down: tenant_id columns and tenant-first unique keys are the
-- multi-tenant ownership contract for extension business tables; dropping them
-- would destroy tenant rows and reintroduce cross-tenant name collisions. Roll
-- back by restoring a pre-T14 backup in an isolated environment.
SELECT 1;
