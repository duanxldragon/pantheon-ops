# 业务表只读清点与 `biz_` 映射 — 小结

## 结论

13 张非 `biz_` 前缀的业务表都能改名，但**不能一次做完**：其中 5 张查询工作台表被内嵌迁移 000037 反向绑定，改名会连带"退役一条已发布迁移的重放路径"，属另一个量级的工作；余下 8 张（`filedist_*` 4 张 + `obs_alert_*` / `obs_notification_*` 4 张）不触碰任何内嵌资源，可以独立、低风险推进。

目标名零冲突，全库无视图、无外键、前端零引用 —— 改名的外部牵连比预期小得多，成本几乎全在"代码与迁移必须同一步"上。

## 三源对账结果

| 项          | 数    | 说明                   |
| ----------- | ----- | ---------------------- |
| 业务实表    | 53    | `biz_*` 40 + 非前缀 13 |
| 源码声明表  | 56    | 比库多 3 张，见下      |
| 视图 / 外键 | 0 / 0 | 改名不牵连任何库对象   |
| 前端引用    | 0     | 表名不外泄到 UI        |

源码多出的 3 张：

- `biz_cicd_webhook_event`、`biz_cicd_webhook_receipt` —— 000044 新增，本地库停在 version 41，未应用，属预期。
- `biz_velero_drill` —— **真缺口**。`DisasterRecoveryDrill` 声明了表名，但既不在 `BackupService.Migrate()` 的 `AutoMigrate` 列表里，也没有任何迁移建它，全仓零引用。本地库没有这张表，说明演练功能从未上线。本包只记录，不改。

## 两档成本差距来自内嵌迁移，不来自表的数量

A 档（8 张）：生产 Go 4 个文件 22 行、测试 19 行、SQL/文档 108 行、迁移只需条件式 `RENAME TABLE` + `RENAME INDEX`。

B 档（5 张）：生产 Go 6 个文件 26 行、测试 11 行、但 SQL/文档 412 行 —— 全部压在 `migrations/000037_o4_business_tenant_workspace.up.sql` 上。该文件以 `go:embed` 打包，`BootstrapQueryWorkspaceDevelopment` 在库为 `legacy`/`empty` 时会重放它建表，文件里 `obs_*` 出现 196 次（含索引名）。于是只有两条路：改写已发布迁移（违反 `Do Not Touch`，且新装库与已迁移库从此不同源），或者与"退役 000037 重放"同一个包内完成改名。

另有第三处硬约束：`schema_readiness.go:validateQueryTable` 按**索引名**逐个比对（`shape.Indexes[name]`）且要求列数完全相等。改表名或改索引名却漏改这个文件，运行时会直接 `observability.schema_unavailable`。

## 三个对实施有利的性质

1. **失败关闭**。改名与代码不同步时系统返回 `ErrQuerySchema`，不会带着错误表名继续读写。中断方式是安全的。
2. **无功能开关**。`system_setting` 里没有 `observ%` / `query%` / `filedist%` 任何键。`observability-query-workspace` 是小时级维护任务（会删过期历史），不是开关 —— 改名窗口里要让它静默，否则与 `RENAME TABLE` 抢表。
3. **8 张表没有 `CREATE TABLE` 迁移**，只有 `AutoMigrate` 建表，所以改名迁移必须写成"表存在才改"，不能无条件 `RENAME TABLE`。

## 边界

只读本地验收库。生产表集合、生产是否存在手工旧表、`biz_velero_drill` 是否有残留数据，均未验证，已记入 `knownGaps`。未执行任何 DDL。
