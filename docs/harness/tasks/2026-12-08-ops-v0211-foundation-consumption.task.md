---
title: "升级消费 pantheon-base-v0.21.1 正式发行（同步共享侧栏展开/焦点修复、零问题 SonarCloud 与壳层烟测加固）"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-12-15
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/FOUNDATION_RELEASE_MODEL.md
  - docs/standards/FRONTEND-UI-DESIGN-STANDARD.md
---

# Task Packet: 2026-12-08-ops-v0211-foundation-consumption

## Goal

通过官方 `fetch:base-release` + `rebuild:from-base` 流程将 `pantheon-ops` 锁定底座从 `pantheon-base-v0.21.0` 升级至 `pantheon-base-v0.21.1`（`f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`），零手抄同步平台层共享侧栏可路由父菜单展开、键盘 `Enter`/`Space`/`Arrow` 导航、直达唯一焦点高亮、单有权子项回退与 0 可见子项退化修复（`2026-12-08-base-sidebar-submenu-expansion-and-focus`）、3 项 SonarCloud Code Smell 清零改动与多页签 `SearchToolbar` 烟测就绪加固；同步补齐 `business-overlay.json`（保留 `test:smoke:business:k8s:backup`）与 `scripts/business-overlay/rebuild-from-base.mjs`（剔除 Base 专属发版脚本）确保幂等重建零脚本丢失。

## Primary Layer

inheritance-sync

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` (`pantheon-base-v0.21.1` @ `f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`)
- Downstream Consumers: `none`
- Sync Expectation: `completed`
- Release Requirement: `foundation-release`

## Dependency Layers

- `platform`（仅通过不可变官方发行包 `pantheon-base-v0.21.1` 零漂移重建继承 `frontend/src/core/layout/*`、`useLayoutMenu.test.tsx`、`shell-visual-contract.spec.ts` 与 `VERSION` `0.21.1`）
- `business/{service,bizscope,k8s}`（验证 `业务域` 与 `服务目录` 可路由父菜单侧栏交互及 `test:smoke:business:k8s:backup` Overlay 脚本保留）

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `DESIGN.md`
- `docs/designs/FOUNDATION_RELEASE_MODEL.md`
- `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md`

## Scope

### In

- **官方 `pantheon-base-v0.21.1` 锁定与暂存验证**：运行 `npm run fetch:base-release -- --release pantheon-base-v0.21.1` 更新 `foundation-release.lock.json` 至 `f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`，在 `.tmp/clean-base-overlay` 完成暂存树重建并通过 `check-business-overlay` 与 `check:shared-drift`（`901` 共享文件 `0` 意外漂移）后同步至工作树。
- **继承锚点与幂等 Overlay 脚本加固**：同步 `VERSION`（`0.21.1`）与 `docs/PROJECT_INHERITANCE.md` / `.en.md` 版本锚点；在 `business-overlay.json` 的 `businessSmokeScripts` 补齐 `test:smoke:business:k8s:backup`，并在 `scripts/business-overlay/rebuild-from-base.mjs` 中过滤 Base 专属发版脚本（`release:tag-and-dispatch`、`check:downstream-ops-compat`），保留既有 Dependabot 依赖与锁文件一致性。
- **继承侧栏单测与真实后端浏览器烟测回归**：在 `pantheon-ops` 复跑继承的 `useLayoutMenu.test.tsx`（9/9）、阶段一/三业务单测、15 项 `prebuild` 契约 + `vite build` 以及真实后端隔离 Playwright 烟测（`shell-visual-contract.spec.ts` 与 `ServiceCatalog.nav.spec.ts`）。

### Out

- 登录页（`frontend/src/modules/auth/login/*`，保持 0 diff）。
- 后端数据库迁移、业务 API 契约或系统域权限模型变更。

## Expected Files

### Create

- `docs/harness/tasks/2026-12-08-ops-v0211-foundation-consumption.task.md`
- `.harness/tasks/2026-12-08-ops-v0211-foundation-consumption/manifest.json`
- `.harness/evidence/2026-12-08-ops-v0211-foundation-consumption/summary.md`
- `.harness/evidence/2026-12-08-ops-v0211-foundation-consumption/commands.json`
- `.harness/evidence/2026-12-08-ops-v0211-foundation-consumption/review.md`
- `.harness/evidence/2026-12-08-ops-v0211-foundation-consumption/pr-body.md`
- `docs/release-notes/RELEASE_NOTES_v0.21.0.md`
- `docs/release-notes/RELEASE_NOTES_v0.21.1.md`

### Modify

- `VERSION`
- `foundation-release.lock.json`
- `business-overlay.json`
- `.business-overlay-report.json`
- `scripts/business-overlay/rebuild-from-base.mjs`
- `docs/PROJECT_INHERITANCE.md`
- `docs/PROJECT_INHERITANCE.en.md`
- `docs/release-notes/README.md`
- `docs/release-notes/README.en.md`
- `frontend/src/core/layout/AppLayout.tsx`
- `frontend/src/core/layout/LayoutSideMenu.tsx`
- `frontend/src/core/layout/index.css`
- `frontend/src/core/layout/useLayoutMenu.tsx`
- `frontend/tests/unit/core/layout/useLayoutMenu.test.tsx`
- `frontend/tests/smoke/platform/shell-visual-contract.spec.ts`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `frontend/src/modules/auth/login/*`
- 已发布历史数据库迁移与生产环境

## Implementation Notes

- 严格遵循 `Base-first` 继承契约，先在 `pantheon-base` 合入 PR #551 清零全部 3 个 SonarCloud Code Smell 并发布不可变 GitHub 正式发行包 `pantheon-base-v0.21.1`（`f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`），再在 `pantheon-ops` 通过 `fetch:base-release` + `.tmp/clean-base-overlay` 暂存重建零手抄消费。
- 保留 `pantheon-ops` 既有 Dependabot 依赖与锁文件一致性（`package.json`、`package-lock.json`、`frontend/package.json`、`frontend/package-lock.json`），同时在 `business-overlay.json` 补齐 `test:smoke:business:k8s:backup` 并在 `scripts/business-overlay/rebuild-from-base.mjs` 剔除 Base 专属发版脚本（`release:tag-and-dispatch`、`check:downstream-ops-compat`）。

## Verification Plan

- Ops 根目录运行 `npm run check:shared-drift`、`npm run check:business-foundation`、`npm run check:inheritance-contract`、`npm run check:docs-frontmatter`、`npm run check:task-packet`、`npm run check:ui-quality-gate` 及 `check:harness-{evidence,visual,review,runtime-evidence}`。
- `frontend` 运行 `npm run audit:i18n-locales`、`npm run type-check`、`npm run lint`、`useLayoutMenu.test.tsx` + 业务单测及 `npm run build`（15 项 prebuild 契约 + Vite 生产构建）。
- 独立临时隔离库 + 最新编译 Go 后端运行真实浏览器 Playwright 烟测（`shell-visual-contract.spec.ts` 17/17 与 `ServiceCatalog.nav.spec.ts` 3/3，覆盖 desktop `1440×900` 与 mobile `390×844` 明暗视口及 loading/empty/error/forbidden 状态）。

### Acceptance Criteria

- A1 `foundation-release.lock.json` 与 `VERSION` 严格锁定 `pantheon-base-v0.21.1`（`f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`），`check:shared-drift` 901 个共享文件 0 意外漂移，`check:inheritance-contract` 通过。
- A2 共享侧栏展开、键盘导航、直达单焦点高亮与权限降级改动由官方发行完整同步至 `pantheon-ops`，`useLayoutMenu.test.tsx` 9/9 通过，零 SonarCloud 新增问题。
- A3 `shell-visual-contract.spec.ts`（含 `/system/i18n` 多页签工具栏断言）17/17 与 `ServiceCatalog.nav.spec.ts` 3/3 在真实后端隔离栈全部通过。

## Linkage

- Task ID: `2026-12-08-ops-v0211-foundation-consumption`
- Task Manifest: `.harness/tasks/2026-12-08-ops-v0211-foundation-consumption/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: none
- Evidence Directory: `.harness/evidence/2026-12-08-ops-v0211-foundation-consumption/`
- Review File: `.harness/evidence/2026-12-08-ops-v0211-foundation-consumption/review.md`

## Evidence Required

- `summary.md` 与 `commands.json` 记录 `v0.21.1` 资产锁定、暂存重建零漂移校验、继承单测/构建及隔离栈浏览器烟测回执。
- `review.md` 记录独立只读子代理 L2 评审结论。

## Human Gates

- 维护者最终视觉与功能验收。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
