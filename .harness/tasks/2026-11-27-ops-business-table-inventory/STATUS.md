# Ops 业务表只读清点与 biz_ 名称映射

- 更新于 2026-11-28
- 状态：`completed`。状态、依赖和验收见 [manifest](./manifest.json)。
- 交付：[INVENTORY.md](../../evidence/2026-11-27-ops-business-table-inventory/INVENTORY.md)（映射与成本清单）、[inventory.txt](../../evidence/2026-11-27-ops-business-table-inventory/inventory.txt)（库内实测快照）、[review.md](../../evidence/2026-11-27-ops-business-table-inventory/review.md)。
- 上游：[父任务](../2026-11-27-ops-business-audit-replan/manifest.json)。

## 收口要点

- 53 张业务实表 = 40 张 `biz_*` + 13 张非前缀；13 张的目标名逐个比对全库与源码，零冲突。
- 13 张分两档：8 张（`filedist_*` + `obs_alert_*`/`obs_notification_*`）不触内嵌资源，可独立改；5 张查询工作台表被 `go:embed` 迁移 000037 反向绑定，须与「退役 000037 重放」同包完成。
- 库内零视图、零外键、前端零引用；成本集中在「代码与迁移必须同一步」，不在表的数量。
- `schema_readiness.go:validateQueryTable` 按索引名严格比对，改表名或改索引名漏改此文件即整块功能不可用。
- `biz_velero_drill` 声明但无创建者、无调用方，已记录为待决缺口。
- 全程只读，未执行 DDL、未切库；生产库未访问，记为未验证。
