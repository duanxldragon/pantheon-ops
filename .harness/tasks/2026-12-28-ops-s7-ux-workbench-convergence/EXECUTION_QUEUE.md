# Execution Queue：2026-12-28-ops-s7-ux-workbench-convergence

图例：`[x]` 已完成；`[ ]` 未开始；`[~]` 进行中。状态词仅用 harness 允许值。

- [x] UX-001 工作台信息架构审查：复用既有 `/ops/workbench` 入口与深链，服务总览作为只读聚合视图接入；不新增重复菜单/路由/权限码。
- [x] UX-002 服务总览聚合：`ServiceOverviewPanel.tsx` + `serviceOverviewModel.ts` + `api.ts` 只读聚合健康/版本/资源/监控/告警状态，逐字段标注来源与更新时间，支持样本上限与不可用标注。
- [x] UX-003 统一上下文跳转：实例、部署任务、指标、日志、链路、告警、主机、K8s 深链使用稳定 ID/URL 编码并按既有权限码门控；`DeployTaskList.tsx` 支持 `linkedServiceId` → `serviceId` 过滤。
- [x] UX-004 状态模型统一：区分健康/版本/资源/监控/告警与未匹配/不可用/无权限；文本标签与 Status 语义，不靠颜色单独表达。
- [x] UX-005 空态/异常态/权限态：加载、空、列表错误+重试、部分数据源失败、字段无权限不请求、页面无权限不渲染；受限角色隐藏监控/告警且不发起对应请求；长列表截断提示。
- [x] UX-006 工作流交互一致性：复用既有组件/页面/design tokens/权限门控；未重写画布；UI 契约/design tokens/i18n 检查通过。
- [x] UX-007 真实数据浏览器验收：真实 Go 后端 + 本地 MySQL/Redis Playwright service smoke 25/25 PASS，含真数据/空态/暗色移动/en-US/受限长列表/部分失败/错误重试与 6 张截图归档。
- [x] UX-008 交互债务清理：修复旧测试等待超时、生命周期 smoke 定位器非唯一、空入口卡片条件与部署列表链接过滤；保持最小 diff。
- [x] 聚焦检查：单测 11/11（opsinit）、全量单测 613/613（97 文件）、eslint 0 error、tsc/build、静态契约检查与 `verify-slice --scope service --infra local` 17 步全绿。
- [x] harness 校验：intake/task-packet/evidence/review/render-task-index/frontmatter 通过（最终结果见 `commands.json` 与 `summary.md`）。

## 风险与 gap

- UX-007 仅覆盖 service 切片与受限角色反例，未完成全角色逐页 403 浏览器矩阵；真实生产/外部系统（K8s/OBS/ArgoCD/SSH）未在当前候选重跑。
- 未新增菜单/路由/权限码/后端接口；未重写 GraphStage/Deploy DAG 画布；其他模块画布/状态规范仅在报告登记，不在本切片改造。
- 代理未在对话中逐张查看截图，需维护者做最终视觉/功能验收；独立只读 Reviewer 子代理不可用，采用实现代理验收清单并记录 gap。
