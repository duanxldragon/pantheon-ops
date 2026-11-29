# Ops 业务表 biz_ 前缀兼容迁移（A + B 档）— 执行记录

- 任务：`.harness/tasks/2026-11-27-ops-business-table-prefix/manifest.json`
- 候选：`855969f3d32a5c2e39b3d88343eb4caaa8ad1b5c` + 未提交改动
- 记录时间：2026-11-28
- 状态：A 档 + B 档完成；维护者已决定 B 档"改名 `biz_` 并处理 000037 重放路径"

## 背景

只读清点把 13 张非 `biz_` 前缀业务表分成两档：A 档 8 张只有 `AutoMigrate` 建表，条件式改名即可；B 档 5 张由 `go:embed` 的 000037 在空库/legacy 状态重放创建。维护者拍板 B 档改名，因此两档都在本包内完成，000037 的历史字节不改写。

## A 档改动（8 张，无内嵌迁移）

| 文件                                                                                         | 改动                                                                                                                                                               |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `backend/modules/business/deploy/migrations/000045_ops_business_table_prefix_a.up.sql`（新） | 8 张表条件式 `RENAME TABLE` + 31 个索引 `RENAME INDEX`；每个语句用 `information_schema` 守卫，旧表不存在或新表已存在时 `SELECT 1` 跳过，fresh install 与重放都安全 |
| 同目录 `.down.sql`（新）                                                                     | 反向索引改名后再反向表改名，同样带守卫；不删除任何行                                                                                                               |
| `backend/pkg/database/migrations/000045_*.{up,down}.sql`（新，overlay 复制）                 | 与模块内副本字节一致，由 `business-overlay.json` 的 `businessMigrations` 声明                                                                                      |
| `business-overlay.json`                                                                      | 登记 000045 的 up/down 两个迁移源                                                                                                                                  |
| `backend/modules/business/filedist/{storage_model.go,distribution_model.go}`                 | 4 张表的 `TableName()` 改为 `biz_filedist_*`；`uk_filedist_storage_name` → `uk_biz_filedist_storage_name`                                                          |
| `backend/modules/business/observability/{alert_rule_model.go,notification_model.go}`         | 4 张表的 `TableName()` 改为 `biz_observability_*`；两个唯一索引标签同步改名                                                                                        |
| `backend/modules/business/deploy/biz_prefix_migration_test.go`（新）                         | 双嵌入 up/down SQL，覆盖升级、重跑幂等、行/租户保留、down 复原、fresh install 跳过                                                                                 |

表映射：`filedist_storage/file/task/target` → `biz_filedist_*`；`obs_alert_rule/obs_alert_event/obs_notification_channel/obs_notification_log` → `biz_observability_*`。

## B 档改动（5 张查询工作台表 + 重放路径）

| 文件                                                                                                       | 改动                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/modules/business/observability/migrations/000046_ops_business_table_prefix_b.{up,down}.sql`（新） | 5 张表条件式 `RENAME TABLE`（datasource / history / saved_view / query_owner_budget→query_budget / schema_capability）+ 2 个 `idx_obs_prometheus_datasource_{dept_id,deleted_at}` → `idx_biz_observability_datasource_*`；全部 `information_schema` 守卫 |
| `backend/pkg/database/migrations/000046_*.{up,down}.sql`（新，overlay 复制）                               | 字节一致；`business-overlay.json` 登记                                                                                                                                                                                                                   |
| `query_expression.go` / `query_workspace_model.go` / `query_workspace_maintenance.go`                      | `datasourceTableName` 与 4 个 `TableName()`、维护子查询改为 `biz_observability_*`；保留 `legacyDatasourceTable` 常量用于升级态识别                                                                                                                       |
| `schema_readiness.go`                                                                                      | shape 键与索引期望改为 `biz_*`；新增 `prerename` 状态（000037 已建 v2 形状但未改名时只重放 000046）；legacy/empty 重放 37+46                                                                                                                             |
| `migration_recovery.go`                                                                                    | 嵌入 37 与 46；legacy 形状映射与 legacy 索引名映射；`replayQueryWorkspaceSQL` 对已全改名 schema 提前返回、半改名失败关闭；`RecoverO4Migration37` 拒绝 dirty37 + 任一 `biz_*` 表并存；`DatasourceRetentionSHA256` 新表缺失时回退旧表                      |
| `migration_recovery_test.go` 等 5 个测试                                                                   | 改为重放 37+46、使用新表名断言                                                                                                                                                                                                                           |
| `docs/designs/TENANT_RESOURCE_SCOPE_MATRIX{,.en}.md`、`docs/contracts/TENANT_CONTRACT_V1{,.en}.md`         | `obs_*` 表名更新为 `biz_*`，矩阵标注 000046                                                                                                                                                                                                              |

表映射：`obs_prometheus_datasource/obs_query_history/obs_saved_view/obs_query_owner_budget/obs_schema_capability` → `biz_observability_datasource/query_history/saved_view/query_budget/schema_capability`。

设计取舍：000037 是已发布迁移，保持原字节；改名由 000046 承接，所有重放路径（开发 bootstrap、dirty-37 恢复）都按 37→46 顺序执行，已全改名的 schema 不会被 000037 重新长出空的 `obs_*` 表。`RENAME TABLE` 保留索引旧名，因此两个迁移都显式 `RENAME INDEX`，保证升级库与全新库索引集合一致。

## 核对

### A 档

- 升级库（预置旧表+旧索引+数据，跑新二进制）：迁移到 45 dirty 0，8 张表改名，B 档 5 张与 `biz_observability_target` 不动；健康检查 200，无 panic。
- 全新空库（跑新二进制）：完整迁移链 + `AutoMigrate` 建 `biz_*` 表；健康检查 200，无 panic。
- 两库 13 张表的索引列集合 77 行逐字节一致，列集合也一致。
- 升级库行数与归属：`biz_filedist_storage` 2 行 / 2 个租户，其余 7 张各 1 行。
- 幂等与回滚：重放 up 全部守卫跳过；down 恢复 8 个旧表名且行数不变，再 up 后索引集合一致。

### B 档（`.local/bprefix-verify.py`，真实 MySQL，隔离库）

- s01：旧二进制在 `ops_bprefix_upgrade_20261128` 建到 version 45，5 张 `obs_*` 表齐全。
- s02：写入 2 datasource / 2 history / 2 saved_view / 1 budget / 1 capability，owner 为真实 `tenant 0 + system_user 1`。
- s03：新二进制升级到 version 46，`obs_*` 残留 0、`biz_*` 缺失 0。
- s04：5 张表行数全部保留（2/2/2/1/1）。
- s05：全新库 `ops_bprefix_fresh_20261128` 直接到 version 46。
- s06：升级库与全新库 47 行列定义、29 行索引定义逐字节一致。
- s07：在已改名库上重放 000046 up，索引集合不变。
- s08：000046 down 恢复旧表名且行数不变，再 up 索引集合回到 fresh 形状。
- 结果落盘：`.harness/evidence/2026-11-27-ops-business-table-prefix/bprefix-verify-20261128/summary.json`（status PASS，库已清理）。

### 单元测试

- `go test ./modules/business/observability/`：ok 59.1s（O4 legacy/fresh/recovery 用例按 37+46 重放）。
- `go test ./modules/business/deploy/ -run TestBizPrefixMigration`：ok 2.2s。
- `go build ./...`、`go vet`：通过。

完整命令与退出码见 `commands.json`。

## 已知缺口

- 无独立评审人（Codex 额度耗尽），review.md 为实现者自审；按 L2 登记 review gap。
- `biz_velero_drill` 归属未决，按 Out of Scope 不在本包。
- 验证在隔离测试库完成，未做生产切换。
- 若生产库手工改过这 5 张表的索引名，000046 的索引守卫会跳过该索引改名，需按迁移链核对。

## 当前状态

任务 `completed`。A 档（000045）与 B 档（000046 + 重放路径）各自可独立回滚，回滚验证均已留证。
