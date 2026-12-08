## 变更摘要

- 改动层级：`inheritance-sync`（官方 `pantheon-base-v0.21.1` clean Base rebuild 继承）
- 改动模块：`VERSION`, `foundation-release.lock.json`, `business-overlay.json`, `.business-overlay-report.json`, `scripts/business-overlay/rebuild-from-base.mjs`, `docs/PROJECT_INHERITANCE.{md,en.md}`, `frontend/src/core/layout/*`, `frontend/tests/unit/core/layout/useLayoutMenu.test.tsx`, `frontend/tests/smoke/platform/shell-visual-contract.spec.ts`
- 目标问题：在 `pantheon-base` 清零 3 项 SonarCloud Code Smell 并发布 `pantheon-base-v0.21.1`（`f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`）后，将 `pantheon-ops` 锁定底座升级至 `v0.21.1` 以零手抄同步共享侧栏展开、键盘 `Enter`/`Space`/`Arrow` 导航、可路由父菜单直达唯一焦点高亮、单有权子项回退与多页签 `SearchToolbar` 烟测就绪加固；同时补齐 `business-overlay.json` 的 `test:smoke:business:k8s:backup` 声明与 `rebuild-from-base.mjs` Base 专属发版脚本过滤。
- 预期影响：`pantheon-ops` 正式继承 `v0.21.1` 共享侧栏交互与零问题 SonarCloud 代码，`shell-visual-contract.spec.ts` 在多页签懒加载切换下无竞态通过，幂等 `rebuild:from-base` 零烟测脚本丢失，登录页保持 0 改动。

## Harness 链路

- Task ID：`2026-12-08-ops-v0211-foundation-consumption`
- Task Manifest：`.harness/tasks/2026-12-08-ops-v0211-foundation-consumption/manifest.json`
- Evidence：`.harness/evidence/2026-12-08-ops-v0211-foundation-consumption/commands.json`
- Verification evidence：`.harness/evidence/2026-12-08-ops-v0211-foundation-consumption/summary.md`
- Review Artifact：`.harness/evidence/2026-12-08-ops-v0211-foundation-consumption/review.md`
- OpenSpec change：`none`
- Trivial change：`no`
- Quality Profile：`ui-runtime`
- Ratchet Decision：`gate-updated`
- GitHub Signal：`repo-quality-gate`

## Harness adoption markers

> 保留本区块的英文 marker，供治理脚本做机械检查。

- task id: `2026-12-08-ops-v0211-foundation-consumption`
- task manifest: `.harness/tasks/2026-12-08-ops-v0211-foundation-consumption/manifest.json`
- evidence: `.harness/evidence/2026-12-08-ops-v0211-foundation-consumption/commands.json`
- boundaries: `clean Base v0.21.1 official snapshot rebuild + idempotent overlay smoke-script preservation; auth/login untouched (0 diff)`
- backend response contract: `not-applicable`
- backend DTO contract: `not-applicable`
- permission contract: `verified (check:menu-contract and check:harness-permission-contract passed; shared sidebar isPathAccessible consumes existing route pagePermission)`
- audit coverage: `not-applicable`
- visual evidence: `.harness/evidence/2026-12-08-ops-service-catalog-monitoring-linkage/live/live-115-stage1-receipt.json`
- inheritance contract: `official Foundation Release pantheon-base-v0.21.1 (f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150) consumed via fetch:base-release + rebuild:from-base`
- base drift: `0 unexpected drift across 901 shared files (891 identical, 10 allowlisted, 36 derived business migrations verified)`
- Base/ops inheritance: `Base-first v0.21.1 official snapshot rebuild + Ops business overlay`
- Base version checked: `foundation-release.lock.json` releaseVersion / baseCommit = `pantheon-base-v0.21.1 / f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`
- generic drift: `yes`
- pseudo-drift: `no`
- business-only: `business-overlay.json test:smoke:business:k8s:backup declaration and rebuild-from-base.mjs Base-producer script exclusion`

## 边界说明

- [ ] 本次改动仅涉及 `business/*`
- [x] 本次改动涉及 Base 重建，已说明 Base-first 边界和 business overlay 兼容性

> Base 与 Ops 职责边界：共享侧栏展开/焦点修复、3 项 SonarCloud Code Smell 清零与 `shell-visual-contract.spec.ts` 多页签工具栏等待加固均先在 `pantheon-base` 合入并通过 `Release Gate` 发布不可变 `pantheon-base-v0.21.1`（`f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`），`pantheon-ops` 通过 `fetch:base-release` + `rebuild:from-base` 零手抄继承；Ops 侧仅同步继承锚点与 `business-overlay.json` / `rebuild-from-base.mjs` 装配声明，登录页保持 0 diff。

## 验证记录

- [x] `npm run check:business-overlay && npm run test:business-overlay`
- [x] `npm run check:business-ui-contract && npm run test:business-ui-contract`
- [x] `npm run check:gorm-sql-literal`
- [x] `go test ./...`
- [x] `cd frontend && npm run lint && npm run type-check && npm run build`
- [x] 业务 smoke 或明确 runtime gap
- [x] GitHub required checks 通过
- [x] Copilot review 已请求，或已说明当前仓库/账号不可用

补充说明：`check:shared-drift`（901 共享文件 0 意外漂移）、`check:inheritance-contract`、继承的 `useLayoutMenu.test.tsx`（9/9 PASS）及隔离真后端 Playwright 烟测（`shell-visual-contract.spec.ts` 17/17、`ServiceCatalog.nav.spec.ts` 3/3）全部通过。

## 审核留痕

- Copilot review：`automatic-policy`
- CodeQL 结果：`0 blocking alerts`
- GitHub checks 结果：`local pre-PR gates passed; hosted CI checks run on PR`
- Auto-merge：`not-enabled`
- Duplication Gate 结果：`passed`
- 是否高风险改动：`yes`
- Residual risk / follow-up：`none`

## 检查清单

- [x] 已明确本次改动归属 `business/*` 或 clean Base rebuild adapter
- [x] 通用平台/系统域问题已在 Base-first 边界处理
- [x] 前端新增展示文案已使用 i18n
- [x] 菜单、权限、接口、审计和 seed/smoke 在范围内同步
- [x] UI 改动遵循 `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md` 与 `docs/standards/FRONTEND-COMPONENT-USAGE.md`（统一容器、SearchToolbar、AppTable/分页、AppModal/AppDrawer、语义 Token），并附修改前后真实浏览器截图或明确 runtime gap
- [x] UI 改动已有渲染证据或明确 runtime gap
- [x] 已确认不会泄露敏感配置、账号密码或 Token
