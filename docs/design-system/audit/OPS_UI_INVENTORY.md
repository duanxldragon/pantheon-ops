---
title: P0-04 Ops 业务页面 UI 盘点
doc_type: Assessment
layer: business
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
updated_at: 2026-12-15
task: P0-04
baseline: pantheon-ops main 1af44e6e (VERSION 0.24.2); pantheon-base v0.24.2
scope: read-only inventory, no business code changed
---

# P0-04 Ops 业务页面 UI 盘点

## 1. 盘点范围与方法

- 仓库：`pantheon-ops`（main `1af44e6e`，VERSION 0.24.2），仅盘点 `frontend/src/modules/business/**` 页面与共享组件；读取 `frontend/src/modules/business/**/*.css`、`pantheon-ops/docs/audits/**` 既有审计、`frontend/tests/smoke/business/**`。
- 未触碰工作区既有未提交改动（`businessOverlayComponentRegistry.ts`、`businessOverlay.ts`、`business/opsinit/`）。
- 静态事实：
  - Ops `frontend/src/index.css` 与 Base HEAD `index.css` SHA256 完全相同；Ops `frontend/src/components/**` 与 Base 同为 90 个文件（Base 快照复制 + foundation release 消费，不是 npm 依赖）。
  - Ops 业务模块共 135 个 `.ts/.tsx` 文件；`PageContainer` 用于 34 个业务文件、`SearchToolbar` 26、`AppTable` 38、`AppModal` 33、`AppDrawer` 12、`PageLoading` 44、`PageEmpty` 43、`PageError` 32、`PageForbidden` 3、`PageRequestError` 3、`FormSection` 4、`SubmitBar` 13、`GraphStage` 1、`ChartBox` 3、`TaskLogViewer` 2、`CodeEditor` 4、`CodeDiffViewer` 2、`ChangeDiff` 1、`ExecutionStepRail` 1、`GovernanceSummaryBar` 27、`TableBatchActionBar` 7；`FilterPanel` 与 `PageSplitLayout` 在业务模块中均 0 引用。
  - 业务 CSS 共 11 个文件，硬编码 hex 为 0、全部走 CSS 变量；媒体查询很少：`deploy.css` 6 处、`ops-shared.css` 2 处、`cmdb.css`/`deploy-template-workbench.css`/`filedist.css`/`service-editor.css`/`log-explorer.css`/`ops-workbench.css` 各 1 处、`ArgoCDResourceFlowGraph.css` 0 处。业务模块中未使用 `app-table__col--hide-lg/hide-md` 响应式列类（0 处）。
  - 业务共享组件（`frontend/src/modules/business/shared/`）：`BusinessPageHeader.tsx`、`StatusBadge.tsx`（tone: success/running/warning/danger/neutral + status 映射 + dot）、`MetricCardGrid.tsx`、`BusinessDetailError.tsx`、`BusinessForbiddenNotice.tsx`、`OperationalLogPanel.tsx`、`SecretTextArea.tsx` 等。`StatusBadge` 目前仅 10 个文件使用；大量页面仍直接使用 Arco `Tag` + 页面级 color map（多于 20 个文件存在 `ColorMap`/`Tag color=` 写法）。历史审计提到的 `OpsChartBox` 当前源码中不存在。

## 2. 十个重点页面逐页盘点

### 2.1 CMDB 资源列表（`modules/business/cmdb/host/CmdbHostList.tsx`，775 行）

| 维度 | 现状 |
|---|---|
| 页面布局 | `PageContainer` + `GovernanceSummaryBar` + `SearchToolbar` + `AppTable` + `TableBatchActionBar` + 治理侧栏（`GovernanceInsightDrawer`/`GovernanceRail*`/`useGovernanceRail`） |
| Header | 页面标题/hero 通过 `GovernanceSummaryBar` 与业务文案组合；非统一公共 PageHeader 组件 |
| 搜索工具栏 | 使用 Base `SearchToolbar`；筛选/搜索状态由页面维护 |
| Table | Base `AppTable`（`buildStandardPagination`）；列状态/标签/分组 Tag 自行渲染 |
| Form | 新增/编辑走 `CmdbHostForm` + `AppModal`；表单字段未统一 FormField 契约 |
| Drawer / Modal | `AppModal`（增删改确认/编辑）、治理 `GovernanceInsightDrawer`；未用 `AppDrawer` |
| Status | 页面内 `statusColorMap` + Arco `Tag`；未迁移到公共 Status 原语（与 `StatusBadge` 并存） |
| Empty / Loading / Error | `PageLoading`、`PageError`（含 onRetry）、`PageEmpty` 均有 |
| Light / Dark | 走共享 CSS 变量；`cmdb.css` 无硬编码 hex，1 处媒体查询 |
| Responsive | 依赖 Base AppTable 通用响应式（app-table 列类未配置）；`cmdb.css` 仅 1 个断点；移动端列表/批量操作未专项优化 |
| Base 组件使用 | PageContainer、SearchToolbar、AppTable、AppModal、PageEmpty/PageLoading/PageError、GovernanceSummaryBar、TableBatchActionBar、buildStandardPagination 等 |
| 改造建议 | P7-01：接入统一 StandardListPage/表格约定与 Status 规范；保持 CMDB 业务字段与权限规则不变 |

### 2.2 CMDB 资源详情（`modules/business/cmdb/host/CmdbHostDetail.tsx`，1401 行）

| 维度 | 现状 |
|---|---|
| 页面布局 | `PageContainer`；内联多区块（Card/Descriptions/Typography 组合） |
| Header | 页面内自定义返回/标题/状态控件；`IconLeft` 等；未使用统一详情 Header 契约 |
| 搜索工具栏 | N/A（详情页） |
| Table | `AppTable`（详情内关联资源/分组等表格） |
| Form | `FormSection` + `SubmitBar` + Arco Form/Input/InputNumber/Select/Checkbox；含内联编辑与校验 |
| Drawer / Modal | `AppModal`（编辑/确认等） |
| Status | Arco `Tag` + 页面 color map（19 处 status/tag 命中） |
| Empty / Loading / Error | `PageLoading`、`PageError`、`PageEmpty`（局部内容态） |
| Light / Dark | 共享 Token；无硬编码 hex |
| Responsive | 无该页专属媒体查询（依赖全局 768/1280 响应式）；详情内网格/表单宽度在窄屏可能压缩 |
| Base 组件使用 | PageContainer、AppTable、FormSection、SubmitBar、AppModal、PageEmpty/PageLoading/PageError |
| 改造建议 | P7-01/P7-05：统一 DetailPage（Identity Header → Summary → Sections → Activity），减少 Card 嵌套，状态提升到 Header；不改业务校验与接口 |

### 2.3 服务目录（`modules/business/service/ServiceCatalog.tsx`，1955 行）

| 维度 | 现状 |
|---|---|
| 页面布局 | `PageContainer` + `GovernanceSummaryBar` + `Tabs`（applications/services/instances 等页面由路由查询参数切换） + 各 Tab 内 `AppTable`/详情组合；实例详情通过 `ServiceInstanceDetails` 在同 `PageContainer` 内切换；**不是主从 MasterDetail 布局** |
| Header | 页面内组合标题/操作；有 `PageForbidden` 权限拒绝分支 |
| 搜索工具栏 | 业务模块静态扫描未见 `SearchToolbar` 引用（服务目录内部用 Tabs/筛选控件自定义） |
| Table | `AppTable`（由子组件/页面使用）与 `SystemRowActions`、动作列宽常量 |
| Form | 新增/编辑服务/实例走 Arco Form + `ServiceCatalogModals.tsx`（`AppModal` 等） |
| Drawer / Modal | `ServiceCatalogModals.tsx`、实例详情内 `AppDrawer`、`FormSection` |
| Status | Arco `Tag` + 页面状态映射（17 处）；`PageForbidden` 权限态 |
| Empty / Loading / Error | `PageLoading`/`PageError`/`PageRequestError`/`PageForbidden`/`PageEmpty` 组件族齐全（实例详情用 `PageRequestError`/`PageForbidden`） |
| Light / Dark | 共享 Token |
| Responsive | 无页面专属媒体查询；1955 行单文件包含列表、弹窗、详情，窄屏未做主从切换 |
| Base 组件使用 | PageContainer、AppTable、AppModal、AppDrawer、FormSection、SubmitBar、GovernanceSummaryBar、SystemRowActions、PageForbidden、PageEmpty/Loading/Error/RequestError 等 |
| 改造建议 | P7-02：迁移为统一 `MasterDetailLayout`（左服务目录/树、右服务详情，保持选择、窄屏切换、返回），拆分巨型单文件时保持路由与 API 不变 |

### 2.4 部署模板（`modules/business/deploy/template/DeployTemplateList.tsx` 1912 行 + `TemplateDagCanvas.tsx` 550 行 + `DeployGraphAdapter.tsx`）

| 维度 | 现状 |
|---|---|
| 页面布局 | 列表态：`PageContainer.deploy-template-list` + `SearchToolbar` + `AppTable` + 治理栏/批量栏；编辑态：`PageContainer.deploy-template-workbench` 自建工作台（图编辑区 + Inspector aside + toolbar） |
| Header | 页面内标题/操作；工作台独立 toolbar 通过 GraphStage `toolbar` 插槽传入 |
| 搜索工具栏 | 列表页使用 Base `SearchToolbar` |
| Table | Base `AppTable`（模板列表） |
| Form | 模板设置/步骤编辑在 Inspector 与 `AppModal`/Form 中；`FormSection`/`SubmitBar` 存在使用 |
| Drawer / Modal | `AppModal`、`GovernanceInsightDrawer`；Inspector 为自定义 `<aside>`（非 AppDrawer） |
| Status | Arco `Tag` + DAG 状态/校验展示（25 处） |
| Empty / Loading / Error | `PageLoading`/`PageError`/`PageEmpty`；GraphStage 有 `Suspense` fallback（`TemplateDagCanvas` 只读兜底）与 GraphStage error 插槽 |
| Light / Dark | 走 Token（`deploy-template-workbench.css` 含 44 个 var 引用、0 hex、1 媒体查询）；GraphStage 主题由 Base 提供 |
| Responsive | 工作台三栏布局在窄屏仅少量媒体查询；未验证 768/390；GraphStage 可按需横向浏览但未提供移动上下文返回规范 |
| Base 组件使用 | `GraphStage`（lazy 加载）、`DeployGraphAdapter`（业务数据 → GraphStageNode/Edge）、`AppTable`、`SearchToolbar`、`AppModal`、`PageEmpty/Loading/Error`、`Governance*` |
| 改造建议 | P7-03：保留现有 GraphStage 改造与 Adapter 架构，验证 Node Palette/Inspector/Toolbar/Validation/FitView/拖拽/连线/删除/成环校验；只做缺口修复，禁止重做画布 |

### 2.5 部署任务执行（`modules/business/deploy/task/DeployExecutionWorkbench.tsx`，450 行）

| 维度 | 现状 |
|---|---|
| 页面布局 | `DeployExecutionWorkbench` 自建 `section.deploy-execution-workbench`：步骤轨（`ExecutionStepRail`）+ 主机/Attempt/步骤选择 + 日志（`OperationalLogPanel`/`TaskLogViewer`）+ 失败跳转/重连/下载；外层 `DeployTaskDetail` 页面仍为 `PageContainer` + `AppTable` + Descriptions/Timeline |
| Header | 任务详情页头部自定义；执行区头部包含主机/Attempt 选择与操作按钮 |
| 搜索工具栏 | 日志区含主机/Attempt/步骤筛选、搜索/等级/来源过滤（TaskLogViewer）；不是列表搜索工具栏 |
| Table | `DeployTaskDetail` 内 `AppTable` |
| Form | N/A（执行只读与操作） |
| Drawer / Modal | 任务详情/预览有 `AppModal`/`DeployTaskWorkbenchModal` 等 |
| Status | 任务/步骤状态通过 `ExecutionStepRail` 与 `Tag`；存在 pending/running/pause_requested/cancel_requested 业务状态机，属于 Ops 领域，不应迁入 Base |
| Empty / Loading / Error | 日志面板有 loading/empty/error/forbidden/stale/partial 状态标签体系；`PageRequestError`/`PageForbidden` 分支存在于任务详情列/服务 |
| Light / Dark | `deploy.css` 161 个变量引用、0 hex、6 媒体查询 |
| Responsive | 有少量媒体查询，但执行工作台步骤栏+日志区在 768/390 下的折叠/切换未专项验证 |
| Base 组件使用 | `ExecutionStepRail`、`PageContainer`、`AppTable`、`TaskLogViewer`/OperationalLogPanel、`ChangeDiff`（任务预览）等；但页面工作台壳层为 Ops 自建（非 Base FullscreenWorkbench） |
| 改造建议 | P7-04：对齐 ExecutionWorkbench 结构（Header/Target-Attempt/Steps/Logs-Details/Retry-Cancel），复用 Base 工作台壳；保留 Ops 状态机与接口；补齐受理/运行/成功/失败差异反馈 |

### 2.6 Kubernetes Workload（`modules/business/k8s/workload/WorkloadList.tsx` 571 行 + `WorkloadDetailDrawer.tsx` 817 行）

| 维度 | 现状 |
|---|---|
| 页面布局 | 列表：`PageContainer` + `SearchToolbar` + `AppTable` + `GovernanceSummaryBar` + `K8sContextBar`（集群/命名空间上下文）；详情：`AppDrawer` 内 Tabs（overview/pods/events/logs/yaml） |
| Header | 列表页自定义标题/刷新；详情 Drawer 标题/状态/操作在 Drawer 内 |
| 搜索工具栏 | 列表使用 Base `SearchToolbar`；K8sContextBar 提供集群上下文选择 |
| Table | `AppTable`（Workload 列表、Pod 列表） |
| Form | 详情 YAML 通过 `CodeEditor` 编辑/保存；Arco Form/Select 用于配置项 |
| Drawer / Modal | `AppDrawer`（`WorkloadDetailDrawer`）、`AppModal`、`PodLogViewer`（内含 `TaskLogViewer`）、`CodeDiffViewer`、`CodeEditor` |
| Status | 列表/详情使用 `StatusBadge`/Arco `Tag` 混合；Pod/Workload 异常状态有专门判断逻辑（业务语义保留在 Ops） |
| Empty / Loading / Error | `PageLoading`、`PageError`、`PageEmpty`、Detail Drawer 局部 Empty/Loading；`PodLogViewer` 日志状态 |
| Light / Dark | 共享 Token；YAML 编辑器主题跟随 Base CodeEditor |
| Responsive | 无该页专项媒体查询；Drawer 固定宽度档位（AppDrawer 默认 xl=1000），移动端全宽未专门验证 |
| Base 组件使用 | PageContainer、SearchToolbar、AppTable、AppDrawer、CodeEditor、CodeDiffViewer、TaskLogViewer、PageEmpty/Loading/Error、StatusBadge/Ops shared |
| 改造建议 | P7-05：统一 DetailPage/Workbench 组合与状态/资源标识格式；保留 K8s 操作语义与权限；验证移动端 Drawer/日志可读性 |

### 2.7 ArgoCD Resource Flow（`modules/business/cicd/argocd/ArgoCDResourceFlowGraph.tsx` 389 行 + `.css`；列表 `ArgoCDList.tsx` 1112 行；`ArgoCDAppDetailDrawer.tsx`）

| 维度 | 现状 |
|---|---|
| 页面布局 | 列表：`PageContainer` + `SearchToolbar` + `AppTable` + `GovernanceSummaryBar`；详情：`AppDrawer`（含 Resource Flow Tab） |
| Header | 列表页内组合；Drawer 内 Tab 标题 |
| 搜索工具栏 | 列表使用 Base `SearchToolbar`；Flow 自身无搜索/筛选 |
| Table | `AppTable`（应用列表） |
| Form | `ArgoCDList` 有同步/配置弹窗（AppModal）；Flow 为只读查看 |
| Drawer / Modal | `ArgoCDAppDetailDrawer`（AppDrawer，含 `CodeDiffViewer`）、`AppModal` |
| Status | Sync/Health 状态使用 Arco Tag/页面映射（13–17 处）；业务语义留在 Ops |
| Empty / Loading / Error | 列表页 `PageEmpty/PageLoading/PageError`；Flow 空态由父级处理 |
| Light / Dark | `.css` 仅 3 个 var 引用、0 hex；主题跟随全局 Token |
| Responsive | **无媒体查询**；自建绝对定位节点 + SVG 曲线，`ResizeObserver` 重算曲线；未发现滚轮缩放/拖拽/平移/搜索定位逻辑 |
| Base 组件使用 | 列表页大量复用 Base；Flow 图完全自建（不依赖 GraphStage；节点为按钮+Arco Button/Tag/IconLaunch，回调 `onSelectResource`/`onOpenWorkload`） |
| 改造建议 | P5-04 先出 `ARGOCD_GRAPH_DECISION.md`：比较 Deploy DAG 与 ArgoCD Flow 目标/交互/布局/性能/维护成本；P7-06 按结论实施或明确边界，禁止在证据不足时强迁 |

### 2.8 可观测中心（`modules/business/observability/MonitoringCenter.tsx` 1186 行、`LogExplorer.tsx` 734 行、`AlertCenter.tsx` 679 行、`TraceExplorer.tsx` 等）

| 维度 | 现状 |
|---|---|
| 页面布局 | 监控：`PageContainer` + `Tabs`（查询/采集目标/数据源）+ `SearchToolbar` + `TimeRangeFilter` + `ChartBox` 趋势卡 + `AppTable` 结果/配置；日志：`PageContainer` + `SearchToolbar` + `TimeRangeFilter` + `ChartBox`（直方图）+ `AppTable` 日志结果；告警：`PageContainer` + 列表/面板（含 `AppDrawer` 警报详情）；追踪：TraceExplorer/TraceWaterfall（未见公共图表封装） |
| Header | 页面内组合标题/操作；并非统一 Analysis Workbench 壳 |
| 搜索工具栏 | 使用 Base `SearchToolbar` 与 `TimeRangeFilter` |
| Table | Base `AppTable` |
| Form | 查询编辑/数据源/告警规则通过 Arco Form + `AppModal`/Drawer 面板 |
| Drawer / Modal | `AppDrawer`（AlertCenterPanels/QueryWorkspaceHistory 等）、`AppModal` |
| Status | Arco `Tag`/`Alert`/状态映射（11–15 处）；`Alert` 提示部分失败/恢复/输入变更 |
| Empty / Loading / Error | `PageEmpty`/`PageLoading`/`PageError` + `Alert` 告警提示；缺少统一错误恢复组件编排（部分页有 onRetry） |
| Light / Dark | 共享 Token；`ChartBox` 跟踪暗色/主题；`log-explorer.css` 19 个 var、0 hex、1 媒体查询 |
| Responsive | 媒体查询极少；三栏/时间范围/图表/表格在 768/390 下未系统适配 |
| Base 组件使用 | PageContainer、SearchToolbar、TimeRangeFilter、ChartBox、AppTable、AppModal、AppDrawer、PageEmpty/Loading/Error、GovernanceSummaryBar；`MetricCardGrid`（Ops shared） |
| 改造建议 | P7-07：建设 Analysis Workbench 布局（时间范围/查询区/趋势/图例/刷新/指标详情/日志联动/错误态），优先 JVM/Druid/主机真实指标验证；不为统一新增无业务需求的图表封装 |

### 2.9 日志查询（`modules/business/observability/LogExplorer.tsx` + `LogResultPanels.tsx` + `log-explorer.css` + 业务共享 `OperationalLogPanel.tsx`）

| 维度 | 现状 |
|---|---|
| 页面布局 | 见 2.8：`PageContainer` + `SearchToolbar` + `TimeRangeFilter` + 日志直方图 `ChartBox` + `AppTable`/日志结果面板；日志上下文展开在 `LogResultPanels`/`ops-log-row` 样式实现（历史审计 U-01 已修复） |
| Header / Toolbar | 查询输入（SearchToolbar）、时间范围筛选、告警/部分失败提示（`Alert`）；刷新/恢复提示 |
| Table / Log | `AppTable` 驱动日志结果列表；同时存在 Ops 专属 `ops-log-row*` 日志行样式（业务查询展示需要，非 Base TaskLogViewer） |
| Form | 查询条件/数据源选择 |
| Drawer / Modal | 历史查询 `QueryWorkspaceHistory`（AppDrawer）、查询保存/配置 AppModal |
| Status | `Tag`/`Alert` 提示恢复运行、历史不可用、部分失败等 |
| Empty / Loading / Error | `PageEmpty`、`PageLoading`、`PageError`；输入变化提示 `Alert` |
| Light / Dark | Token 化（0 hex）；`ChartBox` 主题联动 |
| Responsive | 仅 1 个媒体查询；移动端日志行横向溢出/上下文展开未验证 |
| Base 组件使用 | PageContainer、SearchToolbar、TimeRangeFilter、ChartBox、AppTable、AppModal、AppDrawer、GovernanceSummaryBar 等 |
| 改造建议 | P7-08：统一日志搜索/时间范围/内容/上下文展开/脱敏/复制/下载；复用 Base 工具原语，Ops 仅保留查询语言与展示适配 |

### 2.10 Code / Config Diff（`ArgoCDAppDetailDrawer.tsx`、`WorkloadDetailDrawer.tsx`、`DeployTaskPreview.tsx` 中的 `CodeDiffViewer`/`ChangeDiff`；`CodeEditor` 在 HelmPanel/InstallPanel/K8sOidcWorkbench/WorkloadDetailDrawer）

| 维度 | 现状 |
|---|---|
| 页面布局 | 位于 `AppDrawer` Tab 或 `AppModal`/任务预览面板内，作为详情/执行工作台的子区域，不是独立页面 |
| Header | Drawer/Tab 标题；YAML 编辑保存操作在面板头部 |
| 搜索工具栏 | N/A（Diff 查看器内暂无搜索栏；P5-07 评估） |
| Table | 非表格内容，Diff 行由 CodeDiffViewer/ChangeDiff 提供 |
| Form | YAML 编辑通过 CodeEditor（只读/编辑切换、复制） |
| Drawer / Modal | `AppDrawer`、`AppModal`、`WorkloadDetailDrawer` Tabs（yaml/logs 等） |
| Status | 任务/资源状态 Tag 与 Diff kind（added/removed/modified/unchanged/conflict） |
| Empty / Loading / Error | 外层 Drawer 提供 PageLoading/PageEmpty；Diff 组件自身错误/加载态缺失（需 P5-07 核验） |
| Light / Dark | CodeEditor/CodeDiffViewer 跟随主题（CodeMirror 暗色 Compartment）；业务 CSS 0 hex |
| Responsive | Drawer 固定宽度档（默认 xl 1000）；移动端全宽、长行横向滚动/换行未验证 |
| Base 组件使用 | `CodeDiffViewer`、`CodeEditor`、`ChangeDiff`、`SensitiveText`/`SecretTextArea`（敏感信息）、`AppDrawer` |
| 改造建议 | P7-08 + P5-07：统一日志/配置 Diff 的复制、下载、搜索定位、脱敏、大文件虚拟化与错误/加载态；保持 Ops 数据适配 |

## 3. 跨页面共性问题

| 问题 | 证据 | 影响 | 建议 |
|---|---|---|---|
| 状态展示多套实现 | Ops shared `StatusBadge.tsx`（10 个文件使用）与页面级 `statusColorMap`/`Tag color`（20+ 文件）并存 | 同义状态色/文案不一致 | Base P3-05 统一 Status 契约或在 Base 提供后由 Ops 迁移；P7-09 清理重复状态映射 |
| 列表页结构依赖复制 | 34 个文件用 `PageContainer`，26 个用 `SearchToolbar`，但 Title/Hero/操作区各自拼装；`cmdb.css`、`ops-shared.css` 承担大量布局样式 | 列表间距/标题/操作落点不统一 | P2-03 Base 规范 + P7-01/P7-09 |
| 工作台壳层缺失 | Deploy 模板编辑页自建 `deploy-template-workbench` + aside；Deploy 执行自建 `deploy-execution-workbench`；可观测未形成 Analysis Workbench | 全屏/返回/Esc/布局恢复/窄屏行为不一致 | P2-07 Base FullscreenWorkbench + P7-03/04/07 |
| 主从布局缺失 | 服务目录用 Tabs + 同页切换 + 详情组件，不是 MasterDetail | 选择保持/窄屏切换需业务自实现 | P2-05 MasterDetailLayout + P7-02 |
| 响应式弱 | 业务模块 `hide-md/hide-lg` 0 处；多页面 0–1 个媒体查询；Flow 无媒体查询；Drawer 固定像素宽 | 768/390 下溢出、遮挡、不可操作风险 | P2-08 统一策略 + P7-10 全面四档验收 |
| 业务共享组件与 Base 公共组件重叠 | Ops `shared/BusinessPageHeader`、`StatusBadge`、`MetricCardGrid` 为业务私有；Base 缺等价公共 Status/PageHeader | 长期两份实现漂移 | 能在 Base 解决的提升到 Base（按单负责人 + 发版流程），业务专有保留 Ops；不手抄 Base 文件到 Ops |
| 组件直接引用路径不规范 | 多处直接 import `../../../components/...`（如 MonitoringCenter 直接引 `data-display/ChartBox`、patterns/filters/TimeRangeFilter；DeployTemplateList 直接引 `components/graph/GraphStage`；WorkloadDetailDrawer 直接引 `components/operational/CodeEditor`）而非统一 `components` 出口 | P3-08 统一出口后易出现兼容风险 | P3-08 保留兼容导出或提供 codemod；Ops 后续改用统一出口 |
| 测试覆盖 | 有 CMDB/Deploy/K8s/Service/Observability/Menu smoke 与 unit；无系统化的 Light/Dark × 四档宽度 × Loading/Empty/Error/PermissionDenied 视觉矩阵 | 无法客观验收 P7-10/P8 | 在 P0-06 建立基线，P7/P8 按矩阵验收 |
| 既有审计需继承 | `pantheon-ops/docs/audits/FINAL-UI-CONSISTENCY-AUDIT.md` 记录 2026-12-06 基线（Base v0.20.0）已修复 U-01/U-02/U-03 与 15 项历史违规清零，并提到 `check-business-ui-contract.mjs --strict` | 其中引用的 `OpsChartBox` 现已不存在、基线 commit 已过时 | P7 重新以当前 v0.24.2 复核，不直接沿用旧结论 |

## 4. P0-04 结论

1. Ops 业务页面已较充分复用 Base 基础组件（PageContainer/SearchToolbar/AppTable/AppModal/AppDrawer/Feedback/GraphStage/ChartBox/Operational 组件），并遵守 Token（业务 CSS 0 硬编码 hex）。
2. 页面层仍存在明显不一致：状态展示多套、列表/详情/工作台壳层各自实现、响应式薄弱、服务目录未主从、Deploy 工作台未复用 Base Shell、ArgoCD Flow 自建图形且无缩放/搜索。
3. P7 应按任务顺序先做 Base 公共能力（P2/P3/P4/P5），发布稳定 Base 版本并由 Ops 消费后再逐页整改；禁止在 Ops 直接修改 Base 共享文件或复制 Base 组件。
