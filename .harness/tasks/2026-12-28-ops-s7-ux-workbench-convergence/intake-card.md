# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、后端 Go/API/DB、权限码、菜单与共享契约（本轮不新增菜单、权限码或后端接口）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S7 UX-001～008 统一工作台与交互收敛：审查既有运维工作台信息架构，在 `/ops/workbench` 内补服务总览只读聚合面板（健康、版本、资源、监控、告警状态，逐字段标注来源与更新时间），统一服务到 CMDB/Deploy/K8s/指标/日志/链路/告警的权限门控深链，补充状态模型/空态/加载/部分失败/无权限文案与 5 语言 i18n、单元测试与真实后端+浏览器验收证据，并输出 S7 报告与显式 gap。
- Out of Scope: 新增菜单或重复入口、新增后端接口/权限码/数据库迁移、把服务总览做成专业模块业务执行逻辑、重写 GraphStage/Deploy DAG 画布、视觉偏好重构、Base/系统域改动、S3 FLOW-005～022、S8 RC1。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有 `/ops/workbench` 路由与 `OpsWorkbench.tsx`/`ops-workbench.css`/`ops-workbench.test.tsx`；既有 API `getServiceList`/`getServiceInstanceList`/`getMonitoringTargetList`/`getAlertEventList` 与 `apiRequest`；既有 `PageContainer`/`PageLoading`/`PageEmpty`/`PageRequestError`/`Status`/`usePermission`/`formatDateTime`；既有授权与深链路由（`/business/service-catalog/instances?serviceId=`、`/business/cmdb/host/:hostId`、`/business/k8s/workload?...`、`/business/observability/{monitoring,logs,traces,alerts}`、`/business/deploy/task?linkedServiceId=`）；既有 design tokens CSS 与 i18n 资源生成方式。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 工作台页面继续要求 `business:opsinit:workbench:view`；服务总览仅在具备 `business:service:list` 或 `business:service:view` 时加载并展示；监控、告警、部署、CMDB、K8s、日志、链路深链分别按既有权限码（`business:observability:metric_source:view`、`business:observability:alert_rule:view`、`business:observability:alert_record:view`、`business:deploy:task:view`、`business:cmdb:host:view`、`business:k8s:workload:list`、`business:observability:logs:view`、`business:observability:traces:view`）门控，未授权不请求/不渲染入口；不新增或放宽权限。
- Negative / Boundary Cases: 无服务权限时不请求服务/实例/监控/告警接口且不显示服务总览；只有服务权限时监控/告警显示无权限且不发起对应请求；部分数据源失败保留服务行并标注不可用字段；服务列表失败显示错误态；空服务列表显示空态；告警匹配仅按规则名/标签/注解文本匹配服务编码或名称并显式标注口径；所有深链仅携带稳定资源 ID/编码并做 URL 编码；角色权限反例用浏览器 `/auth/me` 权限裁剪复测。

## 5. UI 六态与交互锚点

- UI States & Prototype: 桌面 1440 与移动 390 宽度，亮色与暗色主题，zh-CN 与 en-US 等 5 语言 key 完整；覆盖加载中、空数据、全部正常、异常/降级、部分数据源失败、无权限（字段级与页面入口级）、服务/失败任务长列表分页或截断提示、告警触发与无触发；状态使用统一 `Status` 组件并以文本标签表达，不靠颜色单独区分；颜色/间距/字体/圆角只用既有 design tokens；新组件放在 `frontend/src/modules/business/opsinit/ServiceOverviewPanel.tsx`（纯聚合逻辑 `serviceOverviewModel.ts`），不新增独立页面或路由。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 在 `frontend/src/modules/business/opsinit/locales/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.json` 新增服务总览 key，并同步重新生成 `frontend/src/i18n/resources/business/*.ts`；不改 Base i18n、菜单契约或权限契约；运行 `check:i18n-hardcode`、`audit:i18n-locales`、`check:ui-contract`、`check:business-ui-contract`。
- Verification Command: `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/intake-card.md --profile pantheon`；`node frontend/node_modules/vitest/vitest.mjs run ...` 等聚焦 unit/type/build/UI 契约检查；`node scripts/verify-slice.mjs --infra local --scope service --report ...` 真后端+浏览器烟测与截图证据；`node ../pantheon-harness/scripts/harness/check-task-packet.mjs`、`check-evidence --strict`、`check-review --strict`、`render-task-index --write/--check`。
- Open Questions: none
