# Ops 业务表 biz_ 前缀兼容迁移

- 更新于 2026-11-28
- 状态：`completed`。A 档 8 张 + B 档 5 张均已改名并留证；维护者已决定 B 档"改名 `biz_` 并处理 000037 重放路径"。状态、依赖和验收见 [manifest](./manifest.json)。
- 证据：[commands.json](../evidence/2026-11-27-ops-business-table-prefix/commands.json) / [summary.md](../evidence/2026-11-27-ops-business-table-prefix/summary.md) / [review.md](../evidence/2026-11-27-ops-business-table-prefix/review.md)
- 上游：[只读清点](../2026-11-27-ops-business-table-inventory/manifest.json)（映射与成本清单）、[父任务](../2026-11-27-ops-business-audit-replan/manifest.json)。

## A 档进展（2026-11-28）

- `000045_ops_business_table_prefix_a.{up,down}.sql`：8 张表条件式改名 + 31 个索引改名，双迁移目录同步、overlay 已登记。
- 模型 `TableName()` 与唯一索引标签同步；`biz_prefix_migration_test.go` 覆盖升级/幂等/回滚/新装跳过。
- 真实 MySQL 双路径比对：升级库与全新库索引列 77 行、列定义完全一致；行数与租户归属不变；down 后可再 up。

## B 档进展（2026-11-28）

- 维护者决定：改名 `biz_` 并处理 000037 重放路径；不编辑已发布的 000037 字节。
- `000046_ops_business_table_prefix_b.{up,down}.sql`：5 张表条件式改名 + 2 个数据源索引改名，双迁移目录同步、overlay 已登记。
- `schema_readiness.go` 新增 `prerename` 状态（37 已建 v2 但未改名时只跑 46）；legacy/empty 重放 37+46；`replayQueryWorkspaceSQL` 对已全改名 schema 提前返回，半改名失败关闭；dirty37 + `biz_*` 并存拒绝恢复；保留哈希在旧库回退旧表名。
- 真实 MySQL 9 步验证：升级到 46、行数保留、全新库 46、47 列/29 索引逐字节一致、重放幂等、down/redo 安全（`bprefix-verify-20261128/summary.json`）。
- 单元测试 `./modules/business/observability/` ok 59.1s，A 档回归 ok 2.2s。

## 残余缺口

- 无独立评审人（Codex 额度耗尽），按 L2 登记 review gap。
- `biz_velero_drill` 归属未决，按 Out of Scope 不在本包。
- 验证使用隔离测试库，未做生产切换。

## 为什么单独成包

清点结论把 13 张非 `biz_` 前缀表分成两类，成本差一个量级：

- **A 档（8 张）**：`filedist_*` 4 张 + `obs_alert_*` / `obs_notification_*` 4 张。只由 `AutoMigrate` 建表，条件式改名即可。
- **B 档（5 张）**：查询工作台表，由 `go:embed` 的 000037 创建并在空库/legacy 状态下重放，改名必须同时处理重放路径。

硬约束：`observability.schema_readiness:validateQueryTable` 按索引名逐项比对且列数必须相等，改名漏同步即整块功能 `schema_unavailable`。
