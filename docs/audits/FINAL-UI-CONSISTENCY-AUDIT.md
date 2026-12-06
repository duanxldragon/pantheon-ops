# Pantheon Ops 全局 UI 一致性与设计门禁审计报告（终版）

> **基线分支 / Commit**：`main` (`741c9ea8`，锁定 `pantheon-base-v0.20.0`，`pantheon-harness` `1.5.0`)
> **最终更新**：2026-12-06（阶段二～七全部整改与静态门禁清零完成）
> **严格门禁结果**：`node scripts/check-business-ui-contract.mjs --strict` → **PASS（125 个业务文件，0 阻断项，0 历史豁免项，0 内联样式超标文件）**

---

## 一、核心根因结论：为什么 CMDB 对齐了 Base，而其他模块存在风格差异？

经 34+ 业务页面代码矩阵盘点、Git 批次溯源与全部 8 项底座/业务门禁逐行审计，六因调查（A–F）结论如下：

| 调查维度                                 | 根因判定                     | 关键证据                                                                                                                                                                                                     |
| ---------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A. 缺少统一规范或规范过期**            | **重要诱因**                 | 整改前 `DESIGN.md:118` 仍推荐已被底座禁用的 `PageHeader` / `FilterPanel`，未收录 `SearchToolbar`、`AppDrawer`、`TableBatchActionBar` 等现行契约。                                                            |
| **B. 规范未充分落实到公共组件**          | **部分原因**                 | 底座缺少面向业务域的 `StatusBadge`、`MetricCardGrid` 以及支持 ECharts `GraphChart`/`TreeChart` 的拓扑图原语。                                                                                                |
| **C. 开发人员绕过公共组件**              | **确凿发生**                 | 整改前存在 6 处裸 Arco `<Modal>`/`<Drawer>`、4 处空壳 `SearchToolbar`、2 处跨模块引入 `cmdb.css`、10 个文件内联 `style={{}}` 超标（最高 `DeployTemplateList` 41 处）、10 个列表页缺失 `system-list__table`。 |
| **D. 验收未检查跨模块视觉一致性**        | **第一根因之一**             | 底座 `visual-baseline.spec.ts` 与 `shell-visual-contract.spec.ts` 仅覆 `/system/*`（**0 业务路由**）；业务 smoke 仅测可打开与无 i18n 原键。                                                                  |
| **E. UI 门禁作用域遗漏 `business/*`**    | **第一根因之一（因果铁证）** | 覆盖全局 `src/` 的 `check-password-toggle.mjs` 在 8/8 业务模块达成 **100% 合规（0 违规）**；其余 6 项门禁均排除了 `business/*` 或仅扫描 `.css`。                                                             |
| **F. 公共组件对多 Tab/上下文条适配不足** | **次要原因**                 | 多 Tab 工作台与粘性上下文条缺少组合规范，且 `K8sContextBar` / `LogExplorer` 曾存在未定义样式类名（孤儿类）。                                                                                                 |

---

## 二、整改闭环与棘轮基线清零对比

### 2.1 零容忍规则（阶段二清零 + CI 硬阻断）

| 缺陷编号 | 整改内容                                                                                                                                                                                     | 最终状态 |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| **U-01** | 修复 `K8sContextBar`（`.ops-context-bar__selectors/__field/__extra`）与 `LogExplorer`（`.ops-log-row` / `.ops-log-row--*` / `.ops-log-row-detail`）孤儿类名                                  | **PASS** |
| **U-02** | 修正 `deploy.css` `--color-text-secondary` → `--text-secondary`、`cmdb.css` 暗色模式 `#fff` → `var(--panel-bg-solid)`、`DeployTemplateList` `rgb(var(--primary-6))` → `var(--brand-primary)` | **PASS** |
| **U-03** | 迁移全部 6 处裸 Arco `<Modal>`/`<Drawer>` 至 `AppModal` / `AppDrawer`（`BackupList`×4、`FiledistList`×1、`ReleaseList`×1）                                                                   | **PASS** |

### 2.2 历史棘轮基线烧毁统计（阶段二 → 阶段五/六清零）

| 规则名称                            |          阶段二基线数 | 阶段五/六最终数 | 说明                                                                                        |
| ----------------------------------- | --------------------: | --------------: | ------------------------------------------------------------------------------------------- |
| `no-vacuous-search-toolbar`         |                2 文件 |           **0** | `MonitoringCenter`（目标/数据源）与 `AlertCenter`（规则/通道）全部接入真实关键字过滤        |
| `no-cross-module-css-import`        |                2 文件 |           **0** | `BizScopeDetail`、`ClusterDetail` 全部移除 `cmdb.css` 跨模块依赖，统一改用 `MetricCardGrid` |
| `require-table-card-class`          |                1 文件 |           **0** | `DeployCredentialList` 补齐 `<Card className="page-panel system-list__table-card">`         |
| `require-system-list-table-class`   |               10 文件 |           **0** | CMDB×3、K8s×5、FileDist×1、ArgoCD×1 及新建页面全部统一 `className="system-list__table"`     |
| `inline-style-budget`（单文件 > 6） | 10 文件（最高 41 处） |           **0** | 全部收敛至 `.ops-*` / `.deploy-dag__*` / `.deploy-template__*` 语义样式类                   |
| **总计历史豁免项**                  |   **15 项 + 10 预算** |       **0 + 0** | `config/business-ui-contract-baseline.json` 已锁定为全零基线                                |

---

## 三、制度化治理与共享原语交付

- **规范文档**：更新 `DESIGN.md`，交付 [FRONTEND-UI-DESIGN-STANDARD.md](../standards/FRONTEND-UI-DESIGN-STANDARD.md) 与 [FRONTEND-COMPONENT-USAGE.md](../standards/FRONTEND-COMPONENT-USAGE.md)。
- **共享业务原语**（位于 `frontend/src/modules/business/shared/`，严守 Base-First，`check:shared-drift` = **0 非法漂移**）：
  - `StatusBadge.tsx`（支持 `tone` 与自动 `status` 语义映射 + 非颜色圆点）
  - `MetricCardGrid.tsx`（统一响应式 KPI 网格）
  - `OpsChartBox.tsx`（注册 ECharts `GraphChart` / `TreeChart` + `onNodeClick`，零新增 npm 依赖）
- **机械门禁**：`scripts/check-business-ui-contract.mjs`（3/3 单测回归 `tests/scripts/check-business-ui-contract.test.mjs`），已接入 `package.json`、`quality.yml` 与 `.github/PULL_REQUEST_TEMPLATE.md`。
