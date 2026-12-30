# KUB-01-02 菜单与存量覆盖迁移收口总结

## 交付内容

- 修改 `backend/modules/business/k8s/k8s_seed.go` 的 `seedI18n` 默认文案写入策略（不改任何 `i18nSeeds` 文案字面量、键名、菜单 ID、权限码或表结构，不改 `backend/modules/system/**`）：
  1. **客户覆盖保护**：复用 `SystemI18n.UpdatedBy` 既有语义（admin UI/API/Import 动态写入会记录非空操作者），对 `updated_by` 非空（去空格后）的行一律跳过，不再被启动种子覆盖 `value`、`lifecycle_status` 或 `updated_at`。
  2. **系统默认值平滑升级与去重**：对 `updated_by` 为 NULL/空串的系统持有行，先按 `(module, locale, key)` 做 last-wins 去重（`i18nSeeds` 722 条中有 16 组后定义覆盖前定义的同键项），消除旧实现同一行每次启动被反复覆盖多次的问题；使 KUB-01-01 之前的存量系统默认 `K8s` 行在重启时自动升级为 `Kubernetes` 全称。
  3. **幂等无差异**：系统行仅在 `value`、`group_name`、`lifecycle_status` 确有差异时才 UPDATE，已一致的行不触碰 `updated_at`，重复启动零 UPDATE、零差异（相比原实现每次 722 次无条件 UPDATE，稳态启动写锁大幅减少）。
- 新增真实 MySQL 集成测试 `seed_idempotency_test.go`（`testmysql.Open(t)` 自动独立建删库）：覆盖首次插入全系统持有、旧系统默认值迁移、客户自定义值/owner/状态/时间戳不变、第三次运行所有行 `updated_at` 逐一相等、回退只动系统默认行、回退后重启自愈再升级。
- 菜单/种子/快照/覆盖比对（`menu-seed-override-audit.json`）：66 个菜单 `TitleKey` 在 `i18nSeeds` 或静态模块 JSON 中 100% 覆盖（缺失 0）；官方快照 `--check` 通过（本任务未改默认字面量，快照文件无 diff）。
- 可回退 SQL：`rollback-seed-defaults.sql`（20 组 legacy 默认值回退语句，限定 `module='business.k8s'` + `updated_by IS NULL OR updated_by=''` + `value=after` 三重条件），已在隔离真实 DB 上实际执行验证。

## 验证结果

- `npm run verify:slice -- --infra local`（独立临时库 `pantheon_ops_kub0102_slice` + 本机 Redis 6379，`GOFLAGS=-p=1`）：**12/12 步全部通过**（含静态门禁、前端 type-check/lint/unit/build、Go `-race` 与隔离真实后端 smoke）。
- 定向 CGO `go test -race`：`TestSeedI18nPreservesCustomerOverridesAndIsIdempotent`（3.72s）与 `TestOfficialKubernetesNameInSeedDisplayValues` 全部 PASS；gofmt 干净。
- 端到端真实隔离栈（`ui-evidence.json`，`ok=true`）：
  - **真实后端两次重启**：实例 1 完成首次 seed 后停服，人为写入 1 行系统旧默认 `查看 K8s RBAC 授权`（`updated_by=NULL`）和 1 行客户自定义 `客户自定义授权菜单`（`updated_by='customer-admin'`）；启动实例 2 后旧系统行自动升级为 `查看 Kubernetes RBAC 授权`，客户行值/owner/`updated_at`（前后均为 `1770004800.000`）完全未变，控制行 `updated_at` 时间戳前后不变。
  - **真实浏览器远程 i18n 包渲染**（Chromium `--disable-blink-features=AutomationControlled`，实测 `navigator.webdriver=false` 使远程 DB i18n 包加载生效）：侧栏、面包屑、页签与页面 H1 均显示客户自定义值 `客户自定义授权菜单`，同页系统默认标签 `用户 Kubernetes 授权 (0)` 正常显示全称；4 张截图覆盖桌面 1440 与窄屏 390、Light 与 Dark，全部 `overflow=0`、无原始 i18n key 外露。
  - **回退 SQL 实测**：在真实 DB 执行 `rollback-seed-defaults.sql` 后，被测系统行准确回退为 `查看 K8s RBAC 授权`，客户自定义行仍为 `客户自定义授权菜单`（不受影响）。
  - **受限角色 403 与零副作用**：仅含 `business:cmdb:host:view` 的非 admin 角色 `GET/POST /api/v1/business/k8s/clusters` 均返回业务码 `403 permission.denied`，`biz_k8s_cluster` 表行数前后不变（0 越权写入）。
