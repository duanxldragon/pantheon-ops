# Plan：2026-12-28-ops-s7-ux-workbench-convergence

## 目标

在既有 `/ops/workbench` 内收敛服务运维上下文：新增只读服务总览聚合面板与权限门控深链，统一状态/空态/异常态/权限态，补齐 5 语言 i18n、单测与真实后端 Playwright 证据，不新增菜单/路由/权限码/后端接口。

## 步骤

1. 审核既有运维工作台入口、服务目录/实例/部署/K8s/OBS/CMDB 深链与权限码；确认复用现有 API/Hooks/组件/design tokens。
2. 新增 `serviceOverviewModel.ts`（纯聚合：健康、版本、资源、监控、告警状态与来源/时间、风险排序、样本上限）。扩展 `api.ts` 复用既有端点（`skipErrorMessage: true` 以支持部分失败）。
3. 新增 `ServiceOverviewPanel.tsx` 并在 `OpsWorkbench.tsx` 接入：字段/入口权限门控、加载/空/错误/重试/部分失败/字段无权限状态、稳定 ID 深链；`DeployTaskList.tsx` 将 `linkedServiceId` 映射为 `serviceId` 查询过滤。
4. 补充 `ops-workbench.css` 响应式与服务总览样式（仅 design tokens）；5 语言 locale key 并同步生成 i18n 资源。
5. 新增/更新单测与真实后端 Playwright smoke（含受限角色、空态、暗色移动、en-US、长列表截断、部分失败、错误重试、真数据深链与部署请求）。归档截图与日志。
6. 反复运行 `verify-slice --scope service --infra local` 至 17 步全绿，保存失败尝试日志与最终通过日志/报告。
7. 编写任务包、证据（commands/summary/review/acceptance-matrix）与报告；更新 STATUS/TASK_INDEX/父任务/ROADMAP；运行 harness 校验与 frontmatter 检查。

## 验收

- `verify:slice PASS (17 step(s) green)`，单测 97 文件/613 tests、smoke 25/25、Go service `-race`、静态/前端/lint/build 全部通过。
- 仅修改 `business/opsinit`、`business/deploy/task`、相关 i18n/单测/smoke/文档；未触碰 Base、系统域、锁文件、迁移、历史证据。
- 显式记录未做项：全角色逐页 403 矩阵、新菜单、画布重写、真实生产/外部环境验收、独立评审与截图人工视觉验收。
