---
title: "升级消费 pantheon-base-v0.21.0 正式发行并完成业务前端大组件拆分、OpsChartBox 退役与 UI 契约收紧"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-12-08
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
  - docs/standards/FRONTEND-UI-DESIGN-STANDARD.md
  - docs/standards/FRONTEND-COMPONENT-USAGE.md
---

# Task Packet: 2026-12-08-ops-v021-foundation-and-ui-optimization

## Goal

通过官方 `fetch:base-release` + `rebuild:from-base` 流程将 `pantheon-ops` 锁定底座升级至 `pantheon-base-v0.21.0`（`d3f9fc97a93384804132ff2bb4b2f75c719e6248`），零漂移继承紧凑单框壳层、单行 `GovernanceSummaryBar`、4 主题 × 明暗 56 组 WCAG AA 对比度门禁与扩展版树摇 `<ChartBox />`；同步退役业务侧重复克隆 `OpsChartBox`，完成 4 个超大业务页面（`AlertCenter`、`DeployTaskDetail`、`DeployTaskList`、`ServiceCatalog`）的面板/列定义/路由意图拆分与 `useVisibilityPolling` 迁移，消除 `.deploy-dag__*` 与 `.ops-flow-*` 同心套框，并将业务 UI 契约单文件内联 `style={{}}` 上限从 `6` 收紧至 `2`。

## Primary Layer

business/*

## Dependency Layers

- `platform`（仅通过不可变官方发行包 `pantheon-base-v0.21.0` 重建继承紧凑壳层、`GovernanceSummaryBar`、`ChartBox`、`check-contrast.mjs` 与 `vite.config.ts` 分包契约，零手抄覆写）
- `business/{cmdb,bizscope,service,deploy,k8s,cicd,observability,shared}`（Ops 业务域大文件拆分、`OpsChartBox` 退役、DAG/流程图去套框与内联样式收紧）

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
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`
- `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md`
- `docs/standards/FRONTEND-COMPONENT-USAGE.md`

## Scope

### In

- **官方 Base `v0.21.0` 升级与 Overlay 脚本加固**：更新 `foundation-release.lock.json` 至 `pantheon-base-v0.21.0`（`d3f9fc97a93384804132ff2bb4b2f75c719e6248`），同步 `docs/PROJECT_INHERITANCE.md` / `.en.md` 版本锚点，补齐 `scripts/business-overlay/rebuild-from-base.mjs`（`opsOnlyScripts` 保留 `check:business-ui-contract`、`test:business-ui-contract`）与 `business-overlay.json`（`businessSmokeScripts` 保留 `test:smoke:business:k8s:backup`）确保幂等重建零脚本丢失。
- **退役 `OpsChartBox` 重复克隆**：将 `K8sSyncCenter.tsx` 与 `shared-ui-primitives.test.tsx` 切换至 Base `v0.21.0` 共享 `components/data-display/ChartBox`，删除 `OpsChartBox.tsx`，同步更新 `DESIGN.md` 与 `docs/standards/FRONTEND-COMPONENT-USAGE.md`。
- **四大超长业务页面模块化拆分与轮询收敛**：
  - `AlertCenter.tsx`（`1,562 → 611` 行）拆出 `alertCenterPanels.tsx` 与 `alertCenterColumns.tsx`；
  - `DeployTaskDetail.tsx`（`1,748 → 937` 行）拆出 `DeployTaskDetailPanels.tsx` 与 `deployTaskDetailColumns.tsx`，并将手写 `setInterval` 迁移至共享 `useVisibilityPolling`；
  - `ServiceCatalog.tsx`（`1,311 → 959` 行）拆出 `serviceCatalogModals.tsx` 与 `serviceCatalogHelpers.ts`；
  - `DeployTaskList.tsx`（`1,878 → 1,338` 行）拆出 `deployTaskListParts.tsx`、`deployTaskListHelpers.ts` 与 `useDeployTaskRouteIntents.ts`。
- **业务流程图去套框与内联样式预算收紧（`6 → 2`）**：拍平 `deploy.css`（`.deploy-dag__*`）与 `ops-shared.css`（`.ops-flow-*`）多层嵌套边框与阴影；将 `scripts/check-business-ui-contract.mjs` 中 `DEFAULT_INLINE_STYLE_LIMIT` 从 `6` 收紧至 `2` 并清理 15 个业务组件中的静态布局内联样式。

### Out

- 登录页（`frontend/src/modules/auth/login/*`，严格保持 0 diff）。
- 后端数据库 schema、新增业务 API 端点或系统域权限模型变更。

## Expected Files

### Create

- `docs/harness/tasks/2026-12-08-ops-v021-foundation-and-ui-optimization.task.md`
- `.harness/tasks/2026-12-08-ops-v021-foundation-and-ui-optimization/manifest.json`
- `.harness/evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/summary.md`
- `.harness/evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/commands.json`
- `.harness/evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/review.md`
- `frontend/src/modules/business/observability/alertCenterPanels.tsx`
- `frontend/src/modules/business/observability/alertCenterColumns.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetailPanels.tsx`
- `frontend/src/modules/business/deploy/task/deployTaskDetailColumns.tsx`
- `frontend/src/modules/business/deploy/task/deployTaskListParts.tsx`
- `frontend/src/modules/business/deploy/task/deployTaskListHelpers.ts`
- `frontend/src/modules/business/deploy/task/useDeployTaskRouteIntents.ts`
- `frontend/src/modules/business/service/serviceCatalogModals.tsx`
- `frontend/src/modules/business/service/serviceCatalogHelpers.ts`

### Modify

- `foundation-release.lock.json`
- `business-overlay.json`
- `.business-overlay-report.json`
- `scripts/business-overlay/rebuild-from-base.mjs`
- `scripts/check-business-ui-contract.mjs`
- `tests/scripts/check-business-ui-contract.test.mjs`
- `docs/PROJECT_INHERITANCE.md`
- `docs/PROJECT_INHERITANCE.en.md`
- `DESIGN.md`
- `docs/standards/FRONTEND-COMPONENT-USAGE.md`
- `frontend/src/modules/business/observability/AlertCenter.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`
- `frontend/src/modules/business/deploy/deploy.css`
- `frontend/src/modules/business/service/ServiceCatalog.tsx`
- `frontend/src/modules/business/k8s/sync/K8sSyncCenter.tsx`
- `frontend/src/modules/business/shared/ops-shared.css`
- `frontend/tests/unit/business/shared/shared-ui-primitives.test.tsx`

### Do Not Touch

- `frontend/src/modules/auth/login/*`
- 已发布历史数据库迁移与生产环境

## Implementation Notes

- 严格遵守 `react-refresh/only-export-components`：`.tsx` 面板模块仅导出 React 组件，纯函数与表格列构造器拆入独立 `*Columns.tsx` / `*Helpers.ts`，并直接从 `components/patterns/table/{tableColumnWidth,tableAction}` 导入常量以保持部分 mock `src/components` 的既有单测 100% 兼容。
- `buildSafeServiceCode` 采用分段过滤替代易产生线性回溯告警的复合正则（消除 SonarCloud `typescript:S8786` 隐患）。

## Verification Plan

- Ops 根目录运行 `npm run check:shared-drift`、`npm run check:business-overlay`、`npm run check:business-boundaries`、`npm run check:business-ui-contract`、`npm run check:docs-frontmatter`、`npm run check:task-packet`、`npm run check:ui-quality-gate` 及对应脚本单测。
- `frontend` 运行 `npm run lint`、`npm run type-check`、`npm run build`（含 `check:contrast` 56/56 与 `check:ui-contract` 469 文件 0 findings）、`npm run audit:i18n-locales` 与全量 Vitest 单测（75/75 文件 522/522 用例）。
- `backend` 运行 `go list -deps -test ./...` 与托管 CI 全量 Go `-race` + Playwright 烟测 + SonarCloud 质量门禁。

### Acceptance Criteria

- A1 `foundation-release.lock.json` 锁定官方 `pantheon-base-v0.21.0`（`d3f9fc97a93384804132ff2bb4b2f75c719e6248`），`check:shared-drift` 901 个共享文件 0 意外漂移，幂等 `rebuild:from-base` 零脚本丢失。
- A2 `OpsChartBox` 完全退役且零残留引用，`K8sSyncCenter` 拓扑/血缘图通过共享 `ChartBox` 正常渲染与交互。
- A3 四大超长业务组件均完成清晰模块化拆分，`DeployTaskDetail` 轮询迁移至 `useVisibilityPolling`，`check:business-ui-contract` 在 `DEFAULT_INLINE_STYLE_LIMIT = 2` 下 0 阻塞项。
- A4 登录页保持 0 diff，前端全量 75 文件 522 条单测、15 项 prebuild 契约 + Vite 生产构建及 CI 全部门禁通过，SonarCloud 0 新增问题。

## Linkage

- Task ID: `2026-12-08-ops-v021-foundation-and-ui-optimization`
- Task Manifest: `.harness/tasks/2026-12-08-ops-v021-foundation-and-ui-optimization/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: none
- Evidence Directory: `.harness/evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/`
- Review File: `.harness/evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/review.md`

## Evidence Required

- `summary.md` 与 `commands.json` 记录 `v0.21.0` 重建漂移校验、组件拆分行数变化、单测/构建结果与浏览器视觉证据。
- `review.md` 记录独立只读子代理 L2 评审结论。

## Human Gates

- 维护者最终视觉与功能验收。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
