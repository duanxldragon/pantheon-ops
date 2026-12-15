# Summary: 2026-12-08-ops-v021-foundation-and-ui-optimization

## Scope & Implementation Overview

通过官方不可变发行链路（`fetch:base-release` + `rebuild:from-base`）将 `pantheon-ops` 从 `pantheon-base-v0.20.0` 升级至 `pantheon-base-v0.21.0`（`d3f9fc97a93384804132ff2bb4b2f75c719e6248`），零手抄继承紧凑单框壳层（`52px` 品牌区与顶栏齐平、`224px`/`64px` 单焦点侧栏、`36px` 原生 `<button role="tab">` 页签栏）、单行无框 `GovernanceSummaryBar`（`0` `eyebrow` DOM）、4 主题 × 明暗 56 组 WCAG AA 对比度门禁、树摇版扩展 `<ChartBox />`（含 `GraphChart`/`TreeChart`/`onNodeClick`）及 `codemirror-vendor` 独立分包；在此基础上完成业务侧重复克隆 `OpsChartBox` 退役、四大超长业务页面模块化拆分、流程图去套框及单文件内联样式预算收紧（`6 → 2`）。

## Key Changes

- **官方 `pantheon-base-v0.21.0` 底座升级与 Overlay 脚本加固**：
  - `foundation-release.lock.json`、`docs/PROJECT_INHERITANCE.md`、`docs/PROJECT_INHERITANCE.en.md` 与 `VERSION` 锁定 `pantheon-base-v0.21.0`（`d3f9fc97a93384804132ff2bb4b2f75c719e6248`）。
  - 加固 `scripts/business-overlay/rebuild-from-base.mjs`（`opsOnlyScripts` 保留 `check:business-ui-contract` 与 `test:business-ui-contract`）及 `business-overlay.json`（`businessSmokeScripts` 保留 `test:smoke:business:k8s:backup`），确保后续底座重建 100% 幂等无脚本丢失。
- **退役 `OpsChartBox` 重复克隆**：
  - `K8sSyncCenter.tsx` 与 `shared-ui-primitives.test.tsx` 切换至 Base `v0.21.0` 共享 `components/data-display/ChartBox`，删除 `frontend/src/modules/business/shared/OpsChartBox.tsx`，同步更新 `DESIGN.md` 与 `docs/standards/FRONTEND-COMPONENT-USAGE.md`。
- **四大超长业务组件模块化拆分与轮询收敛（零 `react-refresh/only-export-components` 告警）**：
  - `AlertCenter.tsx`（`1,562 → 611` 行）拆分为主页面 + `AlertCenterPanels.tsx` + `alertCenterColumns.tsx`；
  - `DeployTaskDetail.tsx`（`1,748 → 937` 行）拆分为主页面 + `DeployTaskDetailPanels.tsx` + `deployTaskDetailColumns.tsx`，并将手写 `setInterval` 迁移至页面不可见自动暂停的 `useVisibilityPolling`；
  - `ServiceCatalog.tsx`（`1,311 → 959` 行）拆分为主页面 + `ServiceCatalogModals.tsx` + `serviceCatalogHelpers.ts`；
  - `DeployTaskList.tsx`（`1,878 → 1,338` 行）拆分为主页面 + `DeployTaskListParts.tsx` + `deployTaskListHelpers.ts`（采用无线性回溯隐患的分段清洗实现 `buildSafeServiceCode`）+ `useDeployTaskRouteIntents.ts`。
- **业务流程图去套框与内联样式预算收紧（`6 → 2`）**：
  - 消除 `deploy.css`（`.deploy-dag__*`）与 `ops-shared.css`（`.ops-flow-*`）嵌套边框与卡片阴影。
  - 将 `scripts/check-business-ui-contract.mjs` 的 `DEFAULT_INLINE_STYLE_LIMIT` 从 `6` 收紧至 `2`（更新 `tests/scripts/check-business-ui-contract.test.mjs`），清理 `BizScopeDetail`、`CmdbGroupForm`、`CmdbGroupList`、`CmdbHostForm`、`CmdbHostList`、`BackupList`、`ClusterDetail`、`HelmPanel`、`InstallPanel`、`K8sRbacConsole`、`K8sSyncCenter`、`LogExplorer`、`MonitoringCenter`、`QueryWorkspaceHistory`、`ServiceCatalog` 共 15 个业务文件中的静态内联样式。

## Verification & Residual Risks

- `check:shared-drift`：**PASS**（`901 shared files compared, 891 identical to base, 10 allowlisted drift, 457 business-overlay files skipped, 36 derived business migrations verified`）。
- `check:business-overlay`、`check:business-boundaries`、`check:business-ui-contract`（`139` 文件 `0` 阻塞项）、`test:business-overlay`（`61/61`）、`test:business-boundaries`（`4/4`）、`test:business-ui-contract`（`3/3`）：**全部通过**。
- `frontend`：`npm run lint`（`0` errors）、`npm run type-check`（`0` errors）、`npm run build`（全部 15 项 `v0.21.0` `prebuild` 契约含 `check:contrast` 56/56 + `check:ui-contract` 469 文件 0 findings + Vite 构建通过）、`npm run audit:i18n-locales`（5 语言 × 5,796 keys）、Vitest **75/75 文件（522/522 用例）全部通过**。
- 登录页 `frontend/src/modules/auth/login/*` 核验：**0 diff**。
- 任务维持 `in-progress`，等待托管 CI 全量门禁与维护者最终验收（Touchpoint ③）。

## Closeout (2026-12-15)

- Disposition: `completed`.
- Basis: v0.21.0 消费、OpsChartBox 退役、业务大组件拆分与 UI 契约收紧已实现、测试并评审通过；维护者确认接受。
- Evidence: historical implementation, verification, and review artifacts above remain preserved; this closeout only updates task lifecycle disposition.
