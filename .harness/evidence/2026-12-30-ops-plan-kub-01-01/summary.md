# KUB-01-01 正式名称与多语言资源收口总结

## 交付内容

- 源 locale JSON（`k8s/locales`、`observability/locales`、`shared/locales`、`v12locales` 各五语言）共 18 个键的 **81 个展示值**由独立短名 `K8s` 改为全称 `Kubernetes`（与交接清单的 81 个候选完全一致；键名、`openK8s` / `openK8sWorkload` 等键字面量、路由、权限码、组件路径均未改动）。
- 后端 `k8s_seed.go` 中 20 条 `system_i18n` 种子 `Value`（10 个键：8 个权限键 + `business.k8s.cluster.hero.eyebrow` + 错误提示 `k8s.kubeconfig_key_missing`）同步改为 `Kubernetes` 默认展示，避免 DB 种子覆盖回短名。
- RBAC 角色模板 4 个 `DisplayName`（`templates.go` 与前端 `DEFAULT_ROLE_TEMPLATES` 镜像）改为 `Kubernetes ...`，`Name` / `ClusterRoleName`（`k8s_viewer` 等）保持不变；页面 Tooltip 可见的 RBAC 漂移 `last_error` 文案同步改为 `managed Kubernetes binding missing in cluster`。
- 按 `generateBusinessFallbacks` 相同确定性合并规则重生成 5 个 `frontend/src/i18n/resources/business/{locale}.ts`（与 clean rebuild 生成规则逐字节一致），并用官方 `export-i18n-builtin-snapshot.mjs` 重导出 `builtin_locale_resources.json`（`--check` 通过，五语言快照中本批 18 个键 `K8s` 残留为 0）。
- 同步更新 `k8s-pages.spec.ts` 与 `ServiceCatalog.nav.spec.ts` 中的集群标题/入口文案断言为 `Kubernetes 集群`；新增前端 vitest 与两个 Go 单测覆盖键名/标识保留、五语言源/fallback/快照一致、命令面板 `k8s` 关键词仍可搜、种子与模板无 `K8s` 短名。
- 审计中发现的 1 处范围外候选（`modulegovernance/catalog.go` 与 `integration.go` 共 3 条模块描述含 `K8s`）已记录在 `i18n-display-inventory.json` 的 `deferredCandidates`，移交 KUB-02 模块边界核对；存量 DB 覆盖保护与自定义翻译保留属 KUB-01-02。

## 验证结果

- `npm run verify:slice -- --infra local`（使用独立临时库 `pantheon_ops_kub01_slice`，跑后自动删库；`GOFLAGS=-p=1` 规避 Windows `ld.exe` 并行链接内存耗尽）：**19/19 步通过**，包含静态门禁 9 项、前端 type-check/lint/audit:i18n-locales/全量 unit/build、`go test -race` 覆盖 `./modules/business/k8s/...`（15 包全部 ok）以及隔离真实后端 smoke `test:smoke:business:k8s`、`test:smoke:system:routes`、`test:smoke:business:observability` 全绿。
- `npm run test:scripts`：**322/322 PASS**（0 fail）。
- `npm run check:shared-drift`：965 共享文件比较，954 一致、11 项既有 allowlisted、0 非法漂移；`export-i18n-builtin-snapshot.mjs --check`：通过。
- 真实隔离后端 + 浏览器（`ui-evidence.json`）：7 组集群页截图覆盖五语言（zh/en/ja/ko/fr）、桌面 1440 与窄屏 390、Light 与 Dark，全部 `overflowPx=0`、无原始 i18n key 外露、页面无 `\bK8s\b` 短名；RBAC 页（`/business/k8s/access`）展示 `用户 Kubernetes 授权 (0)` 页签；临时库 `system_i18n` 权限种子均为 `Kubernetes` 全称。
- 受限角色反例（`ui-evidence.json` 与截图 `cluster-restricted-forbidden-1440.png`）：仅授予 `business:cmdb:host:view` 的非 admin 角色直访 `GET/POST /api/v1/business/k8s/clusters` 均返回业务码 `403 permission.denied`，集群表行数前后不变（零越权副作用），页面直访渲染标准 `403 你没有访问当前页面的权限` 且无越权侧栏菜单。
