# Pantheon Ops 全局 UI 规范与视觉一致性验收矩阵（终版）

> **基线分支 / Commit**：`main` (`741c9ea8`，锁定 `pantheon-base-v0.20.0`，`pantheon-harness` `1.5.0`)
> **静态设计门禁**：`node scripts/check-business-ui-contract.mjs --strict` → **PASS（125 个业务文件，0 阻断项，0 历史基线豁免，0 内联样式超标）**
> **底座 UI 质量门禁**：`npm run check:ui-quality-gate` (`--strict`) → **PASS（0 findings）**；`npm run check:shared-drift` → **PASS（900 共享文件，0 非法漂移）**
> **真实浏览器 Playwright 验收**：**25/25 亮色（1440×900）PASS**、**11/11 暗色（1440×900，`bg=rgb(15, 20, 28)`）PASS**、**11/11 移动端（390×844）PASS**（全程 0 页面错误、0 控制台错误、0 未翻译原始 i18n 键、0px 横向溢出）

---

## 一、8 大业务模块全量 UI 契约与真实浏览器验收矩阵

| 业务模块                            | 覆盖页面 / 核心入口                                                                                                                                      | 弹窗/抽屉统一 (`AppModal`/`AppDrawer`) | 列表容器 (`system-list__table` + `SearchToolbar`) | 暗色令牌 & 无硬编码色           | 无跨模块 CSS & 无孤儿类                                              | 内联样式预算合规      | 静态契约总评 | 真实浏览器验收（Light 1440 / Dark 1440 / Mobile 390）                      |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------- | --------------------- | ------------ | -------------------------------------------------------------------------- |
| **1. CMDB 资产管理**                | `HostList`、`HostDetail`、`AssetTypeList`、`AssetInstanceList`                                                                                           | **PASS**                               | **PASS**                                          | **PASS**（`cmdb.css` 暗色令牌） | **PASS**                                                             | **PASS**              | **PASS**     | **PASS**（0 err / 0px overflow）                                           |
| **2. 业务域 (`BizScope`)**          | `BizScopeList`、`BizScopeDetail`、`HostBinding`、`EnvironmentList`                                                                                       | **PASS**                               | **PASS**                                          | **PASS**                        | **PASS**（移除 `cmdb.css`，切至 `MetricCardGrid`）                   | **PASS**              | **PASS**     | **PASS**（3/3 路由全绿）                                                   |
| **3. 服务目录 (`Service Catalog`)** | `ServiceCatalog`（应用/服务/实例三子路由）、`ServiceInstanceDetails`                                                                                     | **PASS**                               | **PASS**                                          | **PASS**                        | **PASS**                                                             | **PASS**              | **PASS**     | **PASS**（3/3 子路由无冗余内嵌 Tab）                                       |
| **4. 安装部署 (`Deploy`)**          | `DeployPackageList`、`DeployTemplateList`、`DeployCredentialList`、`DeployTaskList`、`DeployTaskDetail`                                                  | **PASS**                               | **PASS**                                          | **PASS**（`deploy.css` 令牌化） | **PASS**                                                             | **PASS**（41→0 清零） | **PASS**     | **PASS**（4/4 路由 + DAG 抽屉截图核验）                                    |
| **5. 文件分发 (`FileDist`)**        | `FileLibraryPage`、`DistributionTaskList`、`FiledistDetail`                                                                                              | **PASS**                               | **PASS**                                          | **PASS**                        | **PASS**                                                             | **PASS**              | **PASS**     | **PASS**（双页独立 + 4 步水平向导截图核验）                                |
| **6. Kubernetes 运维**              | `ClusterList`、`ClusterDetail`、`K8sAccessPage`、`K8sSyncPage`、`WorkloadList`、`ServiceList`、`ReleaseList`、`IngressList`、`StorageList`、`BackupList` | **PASS**                               | **PASS**                                          | **PASS**                        | **PASS**（`ClusterDetail` 切至 `MetricCardGrid`；精度规范 `3.8 GB`） | **PASS**              | **PASS**     | **PASS**（6/6 路由含 115 真实集群详情亮/暗主题与 47 节点血缘画布截图核验） |
| **7. CI/CD (ArgoCD)**               | `ArgoCDList`、`ArgoCDAppDetailDrawer`                                                                                                                    | **PASS**                               | **PASS**                                          | **PASS**                        | **PASS**                                                             | **PASS**              | **PASS**     | **PASS**（0 err / 0px overflow）                                           |
| **8. 可观测中心 (`Observability`)** | `MonitoringCenter`、`AlertCenter`、`LogExplorer`、`TraceExplorer`、`TraceWaterfall`                                                                      | **PASS**                               | **PASS**（消除 4 处空壳检索条）                   | **PASS**                        | **PASS**                                                             | **PASS**              | **PASS**     | **PASS**（4/4 路由 0 err / 0px overflow）                                  |

---

## 二、真实浏览器巡检现场拦截并修复的 3 项视觉缺陷

|   # | 发现途径                                    | 真实缺陷                                                                                                        | 修复方案                                                                          | 复测结果                                           |
| --: | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------- |
|   1 | Playwright 25 路由 DOM 巡检                 | `/business/k8s/access` 渲染出 2 个未翻译原始键 `business.k8s.cluster.tab.rbac`、`business.k8s.cluster.tab.oidc` | 在 `zh-CN.ts` / `en-US.ts` 补齐 3 个中英双语键                                    | **PASS**（`rawI18n=0`）                            |
|   2 | `light-k8s-cluster-detail.png` 截图肉眼复核 | 115 真实集群内存显示 `3.824951171875 GB` 过长折行                                                               | `ClusterDetail.tsx` 规范为 `Number(detail.memoryCapacity.toFixed(1))` → `3.8 GB`  | **PASS**（`dark-k8s-cluster-detail.png` 复核清爽） |
|   3 | `ux-filedist-wizard.png` 截图肉眼复核       | Arco `<Steps>` 样式未按需引入导致 4 步向导垂直裸文本堆叠                                                        | `DistributionTaskList.tsx` 引入 `@arco-design/web-react/es/Steps/style/index.css` | **PASS**（复测水平步骤条清晰对齐）                 |

---

## 三、新增公共业务 UI 原语与设计门禁落盘证据

| 维度           | 产物路径                                                                                                                | 校验命令与结果                                                                                   |
| -------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 公共原语       | `frontend/src/modules/business/shared/StatusBadge.tsx`、`MetricCardGrid.tsx`、`OpsChartBox.tsx`                         | `tsc -b` **PASS**；`eslint .` **PASS**                                                           |
| 设计与组件规范 | `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md`、`docs/standards/FRONTEND-COMPONENT-USAGE.md`、`DESIGN.md`（§5.6 更新） | `npm run check:encoding` **PASS**                                                                |
| 静态门禁脚本   | `scripts/check-business-ui-contract.mjs`（9 条核心规则 + 0 基线锁定）                                                   | `node scripts/check-business-ui-contract.mjs --strict` → **PASS (0/125)**                        |
| 门禁单测       | `tests/scripts/check-business-ui-contract.test.mjs`                                                                     | `npm run test:business-ui-contract` → **PASS (3/3)**                                             |
| CI & PR 模板   | `.github/workflows/quality.yml`、`.github/PULL_REQUEST_TEMPLATE.md`、`package.json`、`config/business-overlay.json`     | `npm run check:business-overlay` → **PASS (54 paths)**；`npm run check:pr-governance` → **PASS** |
