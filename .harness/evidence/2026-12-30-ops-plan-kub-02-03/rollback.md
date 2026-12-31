# KUB-02-03 Rollback 说明

- 无数据库表结构或 SQL 迁移变更，无权限码、菜单、审计、i18n 或产品接口变更。
- 回退方式：`git revert` 本任务合并提交，移除 `combination_test.go` 与 `.harness/evidence/2026-12-30-ops-plan-kub-02-03/` 即可；不影响任何运行时行为。
- 运行态证据使用独立临时 MySQL 库并在结束后删除；临时隔离环境中的模块期望状态切换仅作用于该临时库，未触碰开发库或验收环境。
