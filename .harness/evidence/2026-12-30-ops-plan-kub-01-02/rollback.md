# KUB-01-02 Rollback 说明

## 1. 代码回退

- `git revert` 本任务合并提交即可将 `seedI18n` 恢复为原 upsert 行为（回退代码本身不影响已落库的客户行数据）。

## 2. 数据库系统默认值回退（无需代码回退即可单独执行）

- 随附 `rollback-seed-defaults.sql` 将 20 条 KUB-01-01 调整过的系统默认文案从 `Kubernetes` 恢复为原 `K8s` 字面量。
- 安全约束：每条 UPDATE 同时限定 `module='business.k8s'`、精确 `key` + `locale`、当前 `value` 等于升级后默认值、且 `(updated_by IS NULL OR updated_by='')`。已被客户自定义或管理员改过的行不会匹配，客户数据零影响。
- 本 SQL 已在隔离真实 MySQL 库上实际执行并通过断言（见 `ui-evidence.json` `rollbackExecution`）。执行后若再次重启新代码后端，系统持有行会按种子自愈回 `Kubernetes`（符合幂等默认同步设计）；若需长期保留回退值，应同时 revert 代码。

## 3. 回退验证

- 回退后执行 `SELECT key, locale, value, updated_by FROM system_i18n WHERE module='business.k8s' AND locale='zh-CN' AND `key` IN (...)` 核对值；并复跑 `go test -race -run TestSeedI18nPreservesCustomerOverridesAndIsIdempotent ./modules/business/k8s`。
