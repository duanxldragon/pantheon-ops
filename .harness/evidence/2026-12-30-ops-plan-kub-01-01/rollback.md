# KUB-01-01 Rollback 说明

1. **代码与展示回退**：通过 `git revert` 本任务 squash merge 提交即可恢复全部源 JSON、`k8s_seed.go`、RBAC 模板/默认值文案、前端 fallback 与内置快照；本任务无 Go/TS 符号改名、无接口/DTO/权限码变更，回退无代码兼容风险。
2. **数据库与迁移**：本任务未新增或修改任何数据库迁移、表结构、索引或菜单 ID/权限码。后端重启时既有 `seedI18n` 会按种子值 upsert 回退后的默认文案；若只需回退存量 `system_i18n` 中仍为旧系统默认值的行，可按 `i18n-display-inventory.json` 中的 `before` 值精确恢复匹配 `seed.Value = after` 的行（客户自定义值本任务也未改策略）。
3. **回退验证**：回退后重新执行 `node frontend/scripts/export-i18n-builtin-snapshot.mjs` 与 `npm run check:business-overlay`、`go test ./modules/business/k8s` 即可验证恢复一致性。
