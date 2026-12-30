# KUB-02-02 Rollback 说明

- 无数据库表结构或 SQL 迁移变更，未改动模块启停持久化表与权限码。
- 回退方式：`git revert` 本任务合并提交即可移除 `planEntries` 字段、`DisabledModuleWriteGuard` 与前端 `启停计划` 页签，恢复原有模块治理与组合根行为。
- 回退后执行 `node frontend/scripts/export-i18n-builtin-snapshot.mjs` 同步快照（不执行也无副作用，仅多出几条未被旧前端引用的 i18n key）。
- 本任务在隔离环境将 `business.filedist` 设为期望禁用仅作用于临时测试库（测试结束已 DROP），未触碰开发库或用户验收环境。
