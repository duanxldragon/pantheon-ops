# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: pantheon-base（`../pantheon-base/**`）、`foundation-release.lock.json`、`VERSION`、`backend/modules/system/**`（官方脚本生成的 `i18n/builtin_locale_resources.json` 除外）、`business/k8s` 路由/权限码/模块 ID/表名/翻译键名/Go 与 TS 符号、KUB-01-02 的存量 DB 覆盖保护逻辑。

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 完成 KUB-01-01（manifest 已领取为 in-progress，owner=codebuddy-kimi，branch=feat/kub-01-01-k8s-official-name，baseCommit=9fe32d3a064bd2bc4073af28c2b58e923526dc79）：将源 locale JSON（4 组 20 个文件、18 个键）、后端 k8s i18n 种子 20 条 Value、RBAC 角色模板 4 个 DisplayName（前后端默认镜像）及 1 处页面可见 RBAC 漂移 last_error 中的独立短名 K8s 统一替换为 Kubernetes 全称；确定性重生成 5 个 business/{locale}.ts fallback，并用官方 export-i18n-builtin-snapshot.mjs 导出 builtin_locale_resources.json。
- Out of Scope: 不改任何翻译键名、路由、权限码、`business.k8s` 模块 ID、目录名、表名、API 字段或协议标识（如 `k8s.io`）；不改 `seedI18n` 的 DB 写入/覆盖策略（属 KUB-01-02）；不改 `modulegovernance` 目录描述（3 处 K8s 描述登记于审计清单交后续切片核对）；不启动 Kubernetes 新功能。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 复用既有 `frontend/scripts/export-i18n-builtin-snapshot.mjs`（含 `--check`）官方快照导出器；fallback `frontend/src/i18n/resources/business/{locale}.ts` 严格复用 `scripts/business-overlay/rebuild-from-base.mjs` 中 `generateBusinessFallbacks` 的相同递归 JSON 合并与序列化格式（已验证当前文件与该规则逐字节一致）；复用前端既有 `t()` / `businessFallback` 挂载与 `opsCommandPalette.ts` 既有 `searchText`（自带 `k8s` 关键词）不改搜索逻辑；后端复用 `k8s_seed.go` 既有 `i18nSeeds` 切片与 RBAC 既有 `predefinedTemplates`，不新增接口或权限码。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 本切片不新增权限码；K8s 既有受保护接口沿用既有权限码（如 `business:k8s:view` / 集群查看权限，以路由实际 RequirePermission 为准，不放宽）。
- Negative / Boundary Cases: 翻译键名、菜单 `path`/`titleKey`/`component`、权限码字符串逐字不变（自动化测试断言 18 个键集合与改动前完全一致、5 语言值不含 `\bK8s\b`）；命令面板用 `k8s` 搜索集群项仍可命中；在隔离后端实测未授权/受限访问受保护 K8s 接口返回 401/403（受限角色 403 用例复用既有 k8s RBAC/权限测试与 smoke）且无越权副作用。

## 5. UI 六态与交互锚点

- UI States & Prototype: 纯展示文案变更，复用既有页面 loading/empty/error/forbidden/submitting/success 六态，不改变组件状态机；用真实浏览器在桌面 1440 与窄屏 390、Light/Dark 下采集 K8s 相关页面与权限/抽屉标签渲染证据（确认显示 Kubernetes 全称、无原始 key 外露、无横向溢出），五语言值经单测逐键覆盖。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 源 JSON（20 个文件）→ `frontend/src/i18n/resources/business/*.ts`（确定性再生成）→ `backend/modules/system/i18n/builtin_locale_resources.json`（官方导出器再生成并在 `.foundation/allowed-drift.json` 既有 allowlist 内）；后端 `system_i18n` 种子 `i18nSeeds` 同步更新默认 Value（键/Group/Module 不变）；新增前端 vitest 与 Go 单测（含 -race）防回退。
- Verification Command: npm run check:intake -- --card .harness/tasks/2026-12-30-ops-plan-kub-01-01/intake.md ; npm run verify:slice -- --infra local ; npm run check:business-overlay ; npm run check:shared-drift ; node frontend/scripts/export-i18n-builtin-snapshot.mjs --check ; cd backend && go test -race ./modules/business/k8s ./modules/business/k8s/rbac -run "OfficialName|K8sSeed|Template" -count=1 ; cd frontend && npx vitest run tests/unit/business/k8s/official-name.test.ts
- Open Questions: none
