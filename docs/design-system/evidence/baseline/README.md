---
title: P0-06 视觉基线证据（六个典型 Ops 业务页面）
doc_type: Assessment
layer: business
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
updated_at: 2026-12-15
task: P0-06
---

# P0-06 视觉基线证据

## 1. 采集环境与方法

- 基线版本：`pantheon-ops` main `1af44e6e`（VERSION 0.24.2，消费 pantheon-base v0.24.2）。
- 隔离探针：
  - Ops Go 后端：`pantheon-ops/.tmp/preview-server.exe`，工作目录 `pantheon-ops/backend`，环境读取 `pantheon-ops/.env` + `.env.local`，进程端口 `18080`（`PANTHEON_PORT` 覆盖，`PANTHEON_AUTO_MIGRATE=true`、`PANTHEON_ENV=development`）。
  - Ops 前端：Vite dev server `pantheon-ops/frontend/node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5183 --strictPort`，`PANTHEON_API_PROXY_TARGET=http://127.0.0.1:18080`。
- 浏览器：Playwright（`pantheon-ops/frontend/node_modules/playwright`），Chromium 现有缓存 `chromium-1255/chrome-win64/chrome.exe`，headless，`locale=zh-CN`。
- 登录：`admin`（默认 smoke 凭据，来自环境/仓库默认值，不在本文记录明文密码）。
- 固定条件：语言 `zh-CN`、主题品牌 `indigo`、`pantheon_color_mode` 分别为 `light` / `dark`、视口高度桌面 900 / 手机 844。
- 每张截图：`domcontentloaded` → `.app-shell__header` 可见 → 等待 `.page-loading` 隐藏或 8s 超时 → 等待 1.1s → 滚回顶部 → 视口截图（`fullPage=false`）。
- 采集脚本为临时脚本（未提交入库）；生成清单见 `baseline-manifest.json`。

## 2. 页面与路由映射

| 页面 key | 任务书页面 | 路由 | 说明 |
|---|---|---|---|
| `cmdb-resource-list` | CMDB 资源列表 | `/business/cmdb/host` | 有数据（主机总数 1）；使用 Base `PageContainer`/`SearchToolbar`/`AppTable`/`GovernanceSummaryBar`/`TableBatchActionBar` |
| `service-catalog` | 服务目录 | `/business/service-catalog/applications` | 当前数据库无应用/服务/实例数据，呈现初始 Empty 态（`PageEmpty`）；作为现状基线保留 |
| `deploy-template` | 部署模板 | `/business/deploy/template` | 有模板数据（8 个模板），列表页现状基线；工作台编辑器状态见 §4 N/A / 后续 P7-03 专项 |
| `deploy-execution` | 部署任务执行 | `/business/deploy/task/86` | 任务 86（运行中）任务详情页，含 `DeployExecutionWorkbench`、`ExecutionStepRail`、日志/详情上下文；数据为采集时库内真实状态 |
| `k8s-workload` | Kubernetes Workload | `/business/k8s/workload` | 当前数据库无 K8s 集群/工作负载数据，呈现初始 Empty 态；作为现状基线保留 |
| `observability-center` | 可观测中心 | `/business/observability/monitoring` | 当前数据库无监控对象与图表数据（存在 1 个数据源配置，监控对象 0），呈现初始 Empty 态；作为现状基线保留 |

## 3. 文件清单（48 张）

命名规则：`<page-key>/<mode>-<viewport-width>.png`。

- 宽度：`1440`（1440×900）、`1280`（1280×900）、`768`（768×900）、`390`（390×844）。
- 模式：`light`、`dark`。
- 每个页面 8 张，共 6 × 8 = **48 张**。
- 机器可读清单：`baseline-manifest.json`，包含每张截图的 `url`、`colorMode`、`theme`、表格/卡片/空态/加载/错误数量、`overflowX`、控制台错误列表。
- 采集结果摘要：48/48 张成功；所有截图控制台错误 0；所有视口 `overflowX=false`；`colorMode`/`theme` 属性与设置一致。

### 3.1 每页文件

| 页面 | Light | Dark |
|---|---|---|
| cmdb-resource-list | `cmdb-resource-list/light-{1440,1280,768,390}.png` | `cmdb-resource-list/dark-{1440,1280,768,390}.png` |
| service-catalog | `service-catalog/light-{1440,1280,768,390}.png` | `service-catalog/dark-{1440,1280,768,390}.png` |
| deploy-template | `deploy-template/light-{1440,1280,768,390}.png` | `deploy-template/dark-{1440,1280,768,390}.png` |
| deploy-execution | `deploy-execution/light-{1440,1280,768,390}.png` | `deploy-execution/dark-{1440,1280,768,390}.png` |
| k8s-workload | `k8s-workload/light-{1440,1280,768,390}.png` | `k8s-workload/dark-{1440,1280,768,390}.png` |
| observability-center | `observability-center/light-{1440,1280,768,390}.png` | `observability-center/dark-{1440,1280,768,390}.png` |

## 4. 交互状态矩阵与 N/A 说明（禁止用截图替代交互验证）

P0-06 只采集静态视觉基线；以下交互/状态未在本次基线中采集，统一标记 `N/A（P0 未采集，由 P7-10/P8 专项验证）`：

| 状态/交互 | 本任务处理 | 后续归属 |
|---|---|---|
| Hover / Focus / Active | N/A（截图不体现） | P3-09 / P8-03 键盘与 Focus 测试 |
| Loading / Error / Permission Denied | N/A（基线仅当前数据的实际状态；部分页面为 Empty） | P7-10 六页面全状态验收 |
| 部署模板编辑器工作台（Palette/Canvas/Inspector/Toolbar/Validation/FitView） | N/A（本次仅列表落地页；历史验收证据见 `pantheon-ops/.harness/evidence/2026-12-14-ops-deploy-template-drag-canvas/`） | P7-03 |
| 服务目录 MasterDetail（左树右详情/选择保持/窄屏切换） | N/A（现状尚无 MasterDetail 公共布局，页面为 Tabs + Empty） | P7-02 |
| 可观测中心有数据图表/时间范围/日志联动 | N/A（当前无监控对象/图表数据，仅 1 个数据源配置的 Empty 态） | P7-07（需真实指标数据源） |
| K8s Workload 详情 Drawer/Tabs/YAML Diff | N/A（当前无集群/工作负载数据） | P7-05 |
| 移动端行详情、横向浏览、Drawer/Modal 转换 | N/A（仅采集静态视口截图） | P2-08 / P7-10 |
| 四种品牌主题（emerald/violet/slate） | N/A（基线固定 indigo；四种品牌由 P1-08 验证） | P1-08 |

## 5. 已知限制

1. 服务目录、K8s Workload、可观测中心在隔离验证库中无业务数据（历史 smoke 会用 fixture 后清理；可观测中心保留 1 个数据源配置但无监控对象/图表数据），因此基线为 Empty 页面；这不代表页面有数据时的完整视觉，仅冻结当前仓库 + 当前库状态。P7 整改/验收时需使用 fixture 或真实数据补拍有数据态。
2. 部署任务执行基线指向任务 `86`（运行中）；任务状态随时间变化，重跑采集需选取当时可用的运行中任务或记录新 ID。
3. 登录态页面包含真实本地开发库数据（例如 CMDB 主机与部署任务名称），仅存于本地证据目录，未在本文输出任何凭据明文。
4. 该目录是 P0 基线，后续 P7/P8 截图应放在独立目录（如 `evidence/phase7/`、`evidence/final/`）进行对比，不覆盖本基线。
