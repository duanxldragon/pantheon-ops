# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: pantheon-base（`../pantheon-base/**`）、`foundation-release.lock.json`、`VERSION`、`backend/modules/system/**` 全部文件（包括 system_i18n 模型与 handler）、权限码/菜单 ID/路由/表结构；本任务也不改 KUB-01-01 已统一的 i18n 默认文案字面量。

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 完成 KUB-01-02（manifest 领取为 in-progress，owner=codebuddy-kimi，branch=feat/kub-01-02-seed-override-migration，baseCommit=5243a3778a6cf5053d478d3ea9034b0c18e07155）：收敛 `backend/modules/business/k8s/k8s_seed.go` 中 `seedI18n` 的存量 DB 覆盖迁移策略——仅对系统持有行（`updated_by` 为 NULL 或空串）在值/分组/生命周期状态确有差异时做默认文案更新（使历史 K8s 短名系统默认行平滑升级且下次启动可自愈），对 `updated_by` 非空的客户动态修改行（`SystemI18n.UpdatedBy` 字段语义）永不覆盖，并对已一致行跳过 UPDATE 保证 `updated_at` 不变（重复执行无差异）；附带可回退对照表与集成测试、桌面/窄屏截图。
- Out of Scope: 不改 `seedMenus` 结构/可见性字段策略（避免影响既有模块菜单启停与父级迁移）；不改 `system_i18n` 表结构（不加列、不加索引、不写 Base 迁移）；不改权限码、菜单路由、菜单 titleKey 或任何 i18n 键名；不清理或删除客户自定义行。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 复用 `SystemI18n` 既有 `updated_by` 列语义（`i18n_model.go` 注释明确其记录 admin UI/API 动态写入操作者，系统种子不写该字段）而无需新增任何 schema 字段；复用 `i18nSeeds` 既有默认文案表与事务写法 `db.Transaction(...)`；测试复用仓库标准 `backend/pkg/testmysql.Open(t)` 自动创建/回收独立临时 MySQL 库，以及 GORM 参数化查询（不用 SQL 字符串拼接）；桌面/窄屏截图复用本机真实后端 + 官方 `start-smoke-vite.mjs` + Playwright 采集流程（复用 KUB-01-01 已验证的隔离脚本结构）。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 不新增或修改任何权限码；K8s 菜单/接口既有权限码保持不变。
- Negative / Boundary Cases: 客户经管理员界面/接口修改翻译后 `updated_by` 非空，重启多次 seed 也不得被覆盖或重置 lifecycle_status；系统默认旧 K8s 行（`updated_by` 为空）升级为新默认；第二次运行零 UPDATE、`updated_at` 不变；回退 SQL 只回退当前值仍等于新系统默认值的行，不碰客户自定义值；受限角色直访受保护 K8s 接口仍返回 403（复用既有权限中间件无改动，并在集成/浏览器证据中保留 403 实测）。

## 5. UI 六态与交互锚点

- UI States & Prototype: 无新组件与状态机；在隔离环境浏览器实测系统默认升级后标签渲染，并验证客户自定义覆盖在重启/二次 seed 后仍按 DB 值优先显示（复用 Base 运行时 i18n 合并顺序），覆盖桌面 1440 与窄屏 390、Light/Dark 截图，0 横向溢出。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 多源顺序不变——官方静态内置资源（JSON/fallback/builtin snapshot）+ 后端 `system_i18n` 默认种子（系统持有行幂等同步）+ 客户自定义覆盖（`updated_by` 非空行保护）。KUB-01-01 已保证默认字面量全部为 Kubernetes 全称，本任务不改 `i18nSeeds` 文本故 `builtin_locale_resources.json` 无需变动（仍用 `--check` 校验）。
- Verification Command: npm run check:intake -- --card .harness/tasks/2026-12-30-ops-plan-kub-01-02/intake.md ; cd backend && go test -race ./modules/business/k8s -run "SeedI18n|OfficialKubernetes" -count=1 ; npm run check:business-overlay ; npm run check:shared-drift ; node frontend/scripts/export-i18n-builtin-snapshot.mjs --check ; npm run verify:slice -- --infra local
- Open Questions: none
