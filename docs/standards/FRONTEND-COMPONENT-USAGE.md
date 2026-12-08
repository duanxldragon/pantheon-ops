# Pantheon Ops 前端公共 UI 组件使用规范

> 本清单统计并规范 `pantheon-ops` 可复用的 **Base 底座公共组件**（`frontend/src/components/`）与 **Ops 业务共享原语**（`frontend/src/modules/business/shared/`）。遵循最小复杂度阶梯：**先复用 Base → 再复用 `business/shared` → 最后才编写模块专属代码**。

---

## 一、Base 底座公共组件清单（优先复用，严禁本地魔改）

| 分类             | 组件 / Helper                                                                                                                       | 导入路径     | 职责与使用规则                                                                                                                      | 替代/禁止写法                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| **页面容器**     | `PageContainer`                                                                                                                     | `components` | 所有业务主路由页面的统一外层容器                                                                                                    | 禁止自写外层 padding `<div>`                                                                        |
| **摘要与洞察**   | `GovernanceSummaryBar`、`GovernanceInsightDrawer`、`GovernanceRailToggleButton`                                                     | `components` | 顶部标题、描述与摘要指标条；复杂治理页配可收起右侧洞察抽屉                                                                          | 禁止 `<PageHeader>`；禁止在摘要栏放 CRUD/导出按钮                                                   |
| **搜索与筛选**   | `SearchToolbar`、`TimeRangeFilter`                                                                                                  | `components` | 统一列表搜索栏（受控 `keyword` + `inlineFilters` + `advancedFilters` + 真实 `onClearAll`）；时序查询统一时间段选择                  | 禁止 `FilterPanel`；禁止 `onClearAll={() => undefined}` 空壳；禁止把筛选下拉画在 `SearchToolbar` 外 |
| **表格与操作栏** | `AppTable`、`buildStandardPagination`、`TableBatchActionBar`、`ListHeaderActions`、`SystemRowActions`、`PermissionAction`           | `components` | 统一表格（须配 `className="system-list__table"` 与外层 `Card.system-list__table-card`）、标准分页、批量与顶部主动作栏、标准化行操作 | 禁止裸 `<Table>`；禁止漏包表格 Card；禁止在列表随意用 `size="mini"` 描边行按钮                      |
| **弹窗与抽屉**   | `AppModal`、`AppDrawer`、`showAppModalConfirm/Success/Error`                                                                        | `components` | 统一 `.app-dialog`/`.app-drawer` 样式、`maskClosable={false}` 防误关与 z-index 层级                                                 | **严禁**直接使用 Arco `<Modal>` / `<Drawer>`（由 `check:business-ui-contract` 阻断）                |
| **表单控件**     | `FormSection`、`SubmitBar`、`FormModalFooter`、`PasswordInput`                                                                      | `components` | 表单分组、右对齐提交栏、带脱敏切换的密码输入                                                                                        | 禁止裸 `<Input.Password>`（`check:password-toggle` 阻断）；禁止左对齐裸 `<Space>` 弹窗按钮          |
| **状态反馈**     | `PageLoading`、`PageEmpty`、`PageError`、`PageRequestError`、`PageForbidden`                                                        | `components` | 统一加载、空态、可重试错误态与无权限态                                                                                              | 禁止 `.catch(() => [])` 静默吞错不给 `PageError`                                                    |
| **运维专业组件** | `CodeEditor`、`CodeDiffViewer`、`ChangeDiff`、`ExecutionStepRail`、`TaskLogViewer`、`ChartBox`、`ConditionBuilder`、`SensitiveText` | `components` | YAML/脚本编辑、CodeMirror Diff 对比、结构化变更对比、执行步骤轨、流式日志查看器、基础 ECharts 图表                                  | 禁止用普通 `<Input.TextArea>` 承担需要高亮/行号/Diff 的 YAML 与脚本变更对比                         |

---

## 二、Ops 业务域共享组件清单（`frontend/src/modules/business/shared/`）

| 组件 / 文件                                       | 职责                                                                                   | 适用场景                                                                                | 备注                                                                    |
| ------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `BusinessPageHeader.tsx`                          | 详情页顶部栏（标题 + 副标题 + 返回/操作按钮）                                          | 全部业务详情页（CMDB 主机、业务域、集群、部署任务、分发任务）                           | 与下方 `MetricCardGrid` 配合时不得重复主标题                            |
| `BusinessDetailError.tsx`                         | 详情页统一 403 / 404 / 请求失败恢复页                                                  | 全部业务详情页                                                                          | 含返回列表与重试动作                                                    |
| `StatusBadge.tsx` _(阶段二新增)_                  | 统一语义状态徽标（`success` / `running` / `warning` / `danger` / `neutral`）           | 替代各模块分散手写的 `statusColorMap` + 无圆点 `<Tag>`                                  | 内置 `.ops-status-badge__dot` 满足非颜色冗余可访问性                    |
| `MetricCardGrid.tsx` _(阶段二新增)_               | 统一响应式 KPI 卡片网格（2/3/4 列，复用 `.ops-kpi-grid`）                              | 替代 `cmdb.css` / `deploy.css` / `filedist.css` 三套重复 hero-grid，消除跨模块 CSS 引入 | 自动在 `<=1280px` 折 2 列、`<=640px` 折 1 列                            |
| `BusinessForbiddenNotice.tsx`                     | 组件级 403 无权空态卡片（避免子区块 403 伪装为整页无权）                               | 可观测查询工作台、K8s 多接口聚合页、服务实例关联详情                                    | 整页路由级 403 仍使用 Base `PageForbidden`                              |
| `useVisibilityPolling.ts`                         | 页面可见性感知轮询 Hook（后台标签页自动暂停，恢复可见刷新，支持 `maxTicks`）           | 部署详情/列表、文件分发、K8s 同步等轮询场景                                             | 替代裸 `setInterval` 轮询                                               |
| `OperationalLogPanel.tsx`                         | 业务日志面板封装（全屏、流切换、复制、脱敏下载）                                       | 部署执行工作台、任务日志查看                                                            | 复用 Base `TaskLogViewer`                                               |
| `SecretTextArea.tsx`                              | 多行密钥/私钥/Kubeconfig 脱敏输入域                                                    | CMDB / Deploy / FileDist / K8s 凭据与密钥表单                                           | 与 Base `PasswordInput` 互补                                            |
| `ops-shared.css`                                  | 业务共享样式（主页小部件、K8s 上下文栏、日志级别行、Trace 瀑布图、KPI 网格、状态徽标） | 所有业务模块共用基础视觉样式                                                            | 全部间距使用 `--space-*`，色彩使用 Pantheon 语义 Token                  |
| `K8sContextBar.tsx`（`business/k8s/components/`） | K8s 集群/命名空间粘性上下文栏                                                          | 所有集群内部资源列表页                                                                  | 必须使用 `.ops-context-bar__selectors` / `__field` / `__extra` 规范类名 |

---

## 三、选型决策指南（防过度抽象）

1. **何时直接复用**：标准列表页、筛选栏、分页、弹窗、抽屉、密码框、状态标签、KPI 指标卡片、日志查看、Diff 预览 → **必须直接复用上表组件**。
2. **何时保留模块专属交互**：部署模板交互式 DAG 画布、Trace 瀑布图、文件分发指纹批量核验、K8s Pod 终端/日志流 → 保留在对应业务模块内部实现，但外层壳体、弹窗、按钮、Token 与状态反馈仍须遵守 [FRONTEND-UI-DESIGN-STANDARD.md](./FRONTEND-UI-DESIGN-STANDARD.md)。
3. **何时回馈 `pantheon-base`**：若某个能力同时被 `system/*` 与 `business/*` 需要（例如增强 `ChartBox` 内置 `GraphChart` 或 `ExecutionStepRail` 语义色），在 Ops 先用 `business/shared/` 轻量封装避免共享漂移，并将通用需求登记到 Base 跟进清单。
