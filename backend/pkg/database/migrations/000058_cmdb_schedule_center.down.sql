-- DATA PROMISE: this down migration drops all schedule jobs, execution
-- history and leases; data is not restored.
DROP TABLE IF EXISTS `biz_cmdb_schedule_lease`;
DROP TABLE IF EXISTS `biz_cmdb_schedule_run`;
DROP TABLE IF EXISTS `biz_cmdb_schedule_job`;
