# Ops 业务表只读清点与 `biz_` 映射

- 任务：`2026-11-27-ops-business-table-inventory`
- 记录日期：2026-11-28
- 执行方式：**全程只读**。只发 `SELECT` / `information_schema` 查询与仓库内 `grep`，未执行任何 DDL、未修改任何库对象、未切库。
- 目标库：`pantheon_ops@127.0.0.1:3306`（本地已授权的验收库），`schema_migrations.version = 41, dirty = 0`。

## 1. 方法

三源对照，任何一条结论都能回溯到命令输出：

| 源     | 取什么                                                                        |
| ------ | ----------------------------------------------------------------------------- |
| 实际库 | `information_schema.TABLES / COLUMNS / STATISTICS / VIEWS / KEY_COLUMN_USAGE` |
| 源码   | `backend/modules/business/**` 的 `TableName()` 返回值与 GORM 标签             |
| 迁移   | `backend/pkg/database/migrations/`（`go:embed` 执行源）与模块内嵌迁移         |

`TableName()` 用脚本抽取（含跨行 `return`），避免只匹配单行写法；表名常量 `datasourceTableName` 单独补入。

## 2. 全库盘点

- 业务域实表 **53** 张：`biz_*` **40** 张，非 `biz_` 前缀 **13** 张。
- 源码声明 **56** 张，比库多 3 张，逐项原因见 §6。
- 视图 **0** 个；外键约束 **0** 条 —— 改名不受外键链牵连。
- 前端引用 **0** 处：表名不外泄到 UI，改名不触发前端改动。

非业务域表（`system_*`、`tenants`、`tenant_plans`、`tenant_memberships`、`casbin_rule`、`schema_migrations`）归平台层，不在本包范围。

## 3. 九张 `obs_*` 表逐项记录

| #   | 表                          | 归属模块      | 行数 | 列  | 索引 | 建表来源           | 目标名或结论                                                |
| --- | --------------------------- | ------------- | ---- | --- | ---- | ------------------ | ----------------------------------------------------------- |
| 1   | `obs_alert_rule`            | observability | 0    | 20  | 5    | 仅 AutoMigrate     | `biz_observability_alert_rule`                              |
| 2   | `obs_alert_event`           | observability | 0    | 14  | 5    | 仅 AutoMigrate     | `biz_observability_alert_event`                             |
| 3   | `obs_notification_channel`  | observability | 0    | 11  | 4    | 仅 AutoMigrate     | `biz_observability_notification_channel`                    |
| 4   | `obs_notification_log`      | observability | 0    | 12  | 7    | 仅 AutoMigrate     | `biz_observability_notification_log`                        |
| 5   | `obs_prometheus_datasource` | observability | 0    | 19  | 6    | 000037（内嵌重放） | `biz_observability_datasource`，**但受 000037 耦合**，见 §5 |
| 6   | `obs_query_history`         | observability | 0    | 13  | 4    | 000037（内嵌重放） | `biz_observability_query_history`，同上                     |
| 7   | `obs_saved_view`            | observability | 0    | 8   | 3    | 000037（内嵌重放） | `biz_observability_saved_view`，同上                        |
| 8   | `obs_query_owner_budget`    | observability | 0    | 4   | 1    | 000037（内嵌重放） | `biz_observability_query_budget`，同上                      |
| 9   | `obs_schema_capability`     | observability | 1    | 3   | 1    | 000037（内嵌重放） | `biz_observability_schema_capability`，同上                 |

## 4. 四张 `filedist_*` 表

| #   | 表                 | 归属模块 | 行数 | 列  | 索引 | 建表来源       | 目标名                 |
| --- | ------------------ | -------- | ---- | --- | ---- | -------------- | ---------------------- |
| 1   | `filedist_file`    | filedist | 0    | 16  | 7    | 仅 AutoMigrate | `biz_filedist_file`    |
| 2   | `filedist_storage` | filedist | 1    | 14  | 3    | 仅 AutoMigrate | `biz_filedist_storage` |
| 3   | `filedist_target`  | filedist | 0    | 20  | 5    | 仅 AutoMigrate | `biz_filedist_target`  |
| 4   | `filedist_task`    | filedist | 0    | 21  | 6    | 仅 AutoMigrate | `biz_filedist_task`    |

## 5. 目标名冲突与耦合检查

**冲突**：13 个目标名逐个比对全库 84 张表与源码 56 个 `TableName()`，**零冲突**。已存在 `biz_observability_target`，与 `biz_observability_datasource` 不重名。

**索引名写死旧前缀**。改名必须连索引一起改，否则 `AutoMigrate` 会在新表上再建一套同名索引，或旧名索引残留：

| 表                                     | 索引名（含旧前缀）                                                                              | 唯一性                            |
| -------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------- |
| `obs_alert_rule`                       | `idx_obs_alert_rule_{deleted_at,dept_id,datasource_id}`、`uk_obs_alert_rule_name`               | 最后一个唯一 (tenant_id,name)     |
| `obs_notification_channel`             | `idx_obs_notification_channel_{deleted_at,dept_id}`、`idx_obs_notification_channel_name`        | 最后一个唯一                      |
| `obs_prometheus_datasource`            | `idx_datasource_tenant_{name,id,default}`、`idx_obs_prometheus_datasource_{deleted_at,dept_id}` | `idx_datasource_tenant_name` 唯一 |
| `obs_query_history` / `obs_saved_view` | `idx_history_*` / `idx_view_*`（不含表名，可原样保留）                                          | 非唯一                            |
| `filedist_*`                           | `idx_filedist_<table>_*`（表名在索引名里）                                                      | `idx_filedist_storage_name` 唯一  |

**三处硬编码契约**，改名必须同步改代码，否则运行时 `ErrQuerySchema` 失败关闭：

1. `schema_readiness.go:queryWorkspaceShapes()` —— 以**表名**为 map key，并逐个比对**索引名**（`shape.Indexes[name]`）。改表名或改索引名都要求同步改这里，否则 `QueryWorkspaceReady` 直接返回 `observability.schema_unavailable`。
2. `query_workspace_model.go` 的四个 `TableName()` 与 GORM `index:` 标签。
3. `migrations/000037_o4_business_tenant_workspace.up.sql` —— 见下条。

**000037 是最贵的耦合点**。该文件以 `go:embed` 打进二进制（`migration_recovery.go:18`），并在 `BootstrapQueryWorkspaceDevelopment` 中按状态重放：库为 `legacy`/`empty` 时会重新执行它建表。文件内 `obs_*` 出现 **196 次**（含索引名）。因此：

- 若只 `RENAME TABLE` 而不动 000037，则新装/空库场景重放 000037 会重新长出 `obs_*` 表，与改名后的 `biz_*` 并存，schema 分叉；
- 若改写 000037，等于**修改已发布迁移**，违反 `Do Not Touch`（已发布迁移），且已迁移库与新装库的 shape 从此不同源。

结论：这 5 张表的改名必须和「退役 000037 重放路径」同一个包内完成，属 L2+ 工作量，不在本包实施。

**000043 覆盖范围**：`000043_extension_business_tenant_ownership` 为 8 张表（`filedist_*` 4 张 + `obs_alert_*` / `obs_notification_*` 4 张）补 `tenant_id` 与索引。这 8 张表在全仓**没有任何 `CREATE TABLE` 迁移**，只靠 `AutoMigrate` 建表，所以改名迁移必须是「存在才改」的条件式，不能无条件 `RENAME TABLE`。

## 6. 源码有、库没有的表

| 表                         | 原因                                                                                                                       | 处置                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `biz_cicd_webhook_event`   | 000044 新增，本地库停在 41，未应用                                                                                         | 预期内；000044 应用后补齐                                           |
| `biz_cicd_webhook_receipt` | 同上                                                                                                                       | 同上                                                                |
| `biz_velero_drill`         | **真缺口**：`DisasterRecoveryDrill` 声明了表名，但既不在 `Migrate()` 的 `AutoMigrate` 列表，也没有任何迁移建它，全仓零引用 | 记录为待决：要么登记进 `Migrate()` + 迁移，要么删除该模型；本包不改 |

## 7. 变更成本清单

按耦合度分三档，供 `2026-11-27-ops-business-table-prefix` 评审时选择实施顺序。

| 档      | 范围                                                                                                                           | 代码触点                                                                                                                                                       | 迁移复杂度                                                             | 风险                                                                      | 建议                       |
| ------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------- |
| A：低   | `filedist_*` 4 张 + `obs_alert_*`/`obs_notification_*` 4 张，共 8 张                                                           | 生产 Go **4 个文件、22 行**（8 个 `TableName()` + 8 组 `index:` 标签）；测试 19 行；SQL/文档 108 行                                                            | 条件式 `RENAME TABLE` + `ALTER TABLE ... RENAME INDEX`，表不存在时跳过 | 低。无内嵌重放，无视图，无外键，无前端引用                                | **先做**                   |
| B：中   | `obs_query_history`、`obs_saved_view`、`obs_query_owner_budget`、`obs_schema_capability`、`obs_prometheus_datasource`，共 5 张 | 生产 Go **6 个文件、26 行**（5 个 `TableName()` + `queryWorkspaceShapes()` 5 个 key 及其索引名名单 + GORM 标签）；测试 11 行；SQL/文档 412 行（集中在 000037） | 需同时退役 000037 重放路径并重建 shape 校验口径                        | 中高。任何遗漏都表现为 `observability.schema_unavailable`，功能整体不可用 | **与 000037 退役同包**     |
| C：不做 | `biz_velero_drill`                                                                                                             | —                                                                                                                                                              | —                                                                      | —                                                                         | 先补建表或删模型，再谈命名 |

累计触点：生产 Go **10 个文件、48 行**，测试 30 行，SQL/文档 520 行；前端 0 行。B 档另涉 1 个 `go:embed` 迁移与 1 处 shape 名单，A 档不涉任何内嵌资源 —— 这是两档成本差距的真正来源，与表的数量无关。

## 8. 功能开关与停写条件

- 库内 `system_setting` 中**没有** `observ%` / `query%` / `filedist%` 相关键 —— 这 13 张表没有运行时功能开关。
- `observability-query-workspace` 不是开关，是小时级维护任务（`maintenance.Registry`），会删除过期查询历史。改名窗口内必须让它静默，否则会与 `RENAME TABLE` 抢表。
- `obs_schema_capability` 里的 `observability-business-tenant-v2`(version=2) 是**就绪标记**，不是开关：`QueryWorkspaceReady` 要求 shape 完全匹配且该行恰好一条。
- 有利性质：改名若与代码不同步，系统**失败关闭**（`ErrQuerySchema`），不会带着错误表名继续读写。这是可以接受的中断方式。
- 停写条件（B 档）：进入维护模式 → 停 sweep → 停写 → 改名 → 改代码 → 迁移应用 → 校验 shape → 恢复写。

## 9. 未验证

- 生产/远端库未访问（本包只授权本地验收库），生产实际表集合未验证。
- `biz_velero_drill` 是否有生产残留数据未验证（本地无此表）。
- 远端是否存在手工建的同名旧表未验证。
