---
title: "服务目录去重与部署实例到监控二轮联动闭环"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-12-08
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_SERVICE_MODULE_DESIGN.md
  - docs/designs/BUSINESS_OBSERVABILITY_MODULE_DESIGN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-12-08-ops-service-catalog-monitoring-linkage

## Goal

承接 `2026-12-07-ops-deploy-operator-workbench` Follow-up #1：以同一服务实例为验收对象，保留服务目录左侧栏三级子菜单结构（`/business/service-catalog/applications`、`/services`、`/instances`）并移除页面内重复的 `<Tabs>` 导航，同时打通「部署结果 → 服务实例详情 → 监控目标状态/指标查询」第二轮真实读取联动，确保链接落到同一实例的监控目标或 PromQL 查询上下文，并正确处理无关联目标、无监控数据及无权限三类边界。

## Primary Layer

business/*

## Dependency Layers

Ops 业务域拥有 `business/service`、`business/deploy` 与 `business/observability` 的页面与深链读取逻辑。平台层布局壳层、系统域权限（`business:service:*`、`business:observability:metric_source:{view,create,update}`、`business:observability:logs:view`、`business:observability:alert_rule:view`）与国际化按锁定 Base 合同消费。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `DESIGN.md`
- `docs/designs/BUSINESS_SERVICE_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_OBSERVABILITY_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`
- `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md`

## Scope

### In

- 保留服务目录左侧栏子菜单结构不变，移除 `ServiceCatalog.tsx` 页内重复的 `<Tabs>` 导航，统一由当前子路由直接渲染唯一主面板，并确保行内下钻（应用→服务、服务→实例）、侧栏切换与清空筛选的 URL/状态严格同步及上级返回入口清晰。
- 在 `ServiceInstanceDetails.tsx`（及服务实例行操作）补齐监控与运行态观测区块，核实并补强 `observabilityDeepLink.ts` 与 `MonitoringCenter.tsx` 对实例标识（`hostId`、`ip`/`host`、K8s `namespace`/`workload`、`serviceInstanceId`/`serviceName`）的真实消费。
- 完整覆盖三类负向与降级边界：①无监控查看权限（零越权请求、显式只读/无权限提示、隐藏未授权跳转）；②实例无有效运行目标绑定；③实例已绑定目标但未纳入监控采集或探活未就绪/无指标数据（支持有权限时一键纳管或立即探活）。
- 同步更新 5 语言业务资源（`zh-CN`、`en-US`、`ja-JP`、`ko-KR`、`fr-FR`）、单测与服务目录/监控联动 Playwright 烟测及 115 真机端到端验收。

### Out

- 共享侧栏父菜单点击/键盘展开与单子项行为排查修复（由下一阶段共享侧栏任务包单独承接）。
- K8s 独立工作区（开发者异常定位、管理员集群/权限核对）与 Argo CD 发布反馈优化（由第三阶段任务包承接）。
- `foundation-release.lock.json`、Base 共享源码、系统域权限模型与已发布数据库迁移。

## Expected Files

### Create

- `docs/harness/tasks/2026-12-08-ops-service-catalog-monitoring-linkage.task.md`
- `.harness/tasks/2026-12-08-ops-service-catalog-monitoring-linkage/manifest.json`
- `frontend/tests/unit/business/service/service-instance-monitoring.test.tsx`
- `.harness/evidence/2026-12-08-ops-service-catalog-monitoring-linkage/summary.md`
- `.harness/evidence/2026-12-08-ops-service-catalog-monitoring-linkage/commands.json`
- `.harness/evidence/2026-12-08-ops-service-catalog-monitoring-linkage/review.md`

### Modify

- `frontend/src/modules/business/service/ServiceCatalog.tsx`
- `frontend/src/modules/business/service/ServiceInstanceDetails.tsx`
- `frontend/src/modules/business/observability/observabilityDeepLink.ts`
- `frontend/src/modules/business/observability/MonitoringCenter.tsx`
- `frontend/src/modules/business/observability/locales/zh-CN.json`
- `frontend/src/modules/business/observability/locales/en-US.json`
- `frontend/src/modules/business/observability/locales/ja-JP.json`
- `frontend/src/modules/business/observability/locales/ko-KR.json`
- `frontend/src/modules/business/observability/locales/fr-FR.json`
- `frontend/src/modules/business/v12locales/zh-CN.json`
- `frontend/src/modules/business/v12locales/en-US.json`
- `frontend/src/modules/business/v12locales/ja-JP.json`
- `frontend/src/modules/business/v12locales/ko-KR.json`
- `frontend/src/modules/business/v12locales/fr-FR.json`
- `frontend/src/i18n/resources/business/zh-CN.ts`
- `frontend/src/i18n/resources/business/en-US.ts`
- `frontend/src/i18n/resources/business/ja-JP.ts`
- `frontend/src/i18n/resources/business/ko-KR.ts`
- `frontend/src/i18n/resources/business/fr-FR.ts`
- `frontend/tests/unit/business/observability/observability-deeplink.test.ts`
- `frontend/tests/smoke/business/service/ServiceCatalog.nav.spec.ts`
- `frontend/tests/smoke/business/service/service-pages.spec.ts`

### Do Not Touch

- `foundation-release.lock.json`、Base 共享源码、系统域权限模型、已发布迁移与生产环境。

## Implementation Notes

- Minimal Complexity Rung：完全复用既有 `/business/observability/targets?hostId=...`、`/business/observability/targets` 创建/探活接口与 `MonitoringCenter` 查询工作台，不新增后端表或冗余接口；保持 `MetricsQueryWorkspace`「深链预填实例查询表达式、由操作者点击运行触发执行」的安全预算契约不变。
- `ServiceInstanceDetails` 通过 `business:observability:metric_source:view` 门控监控目标查询，无权限时不发起 `/business/observability/targets` 请求，避免产生 403 噪音；当操作者无 `business:cmdb:host:detail` 但具备 `metric_source:view` 时，从监控目标回传的 `hostIp`/`hostName`/`endpoint` 回退提取实例深链参数。

## Verification Plan

- Ops 根目录运行 `npm run check:task-packet`、`npm run check:docs-frontmatter`、`npm run check:ui-quality-gate`、`npm run check:business-ui-contract`、`npm run check:business-overlay`、`npm run check:shared-drift` 及方法消费检查。
- `frontend` 运行 `npm run type-check`、`npm run lint`、`npm run build`、`npm run audit:i18n-locales`、`npm run test:unit`、`npm run test:smoke:business:service`、`npm run test:smoke:business:observability`。
- 隔离环境与 115 真机浏览器实测：从已关联服务实例的部署任务结果页点击「查看关联服务实例」进入服务实例抽屉，验证已纳管 `up` 探活与跳转监控目标/指标查询、未纳管一键纳管/无监控数据空态、无关联目标态及无监控权限角色零越权请求，采集 `1440×900` 与 `390×844` 明暗主题截图。

### Acceptance Criteria

- A1 服务目录保留左侧栏三条子菜单路由，主内容区不再渲染重复 `<Tabs>`（`tablist` 数量为 0）；应用→服务→实例下钻、上级返回、侧栏直接切换与清空筛选均保持 URL 与列表查询一致。
- A2 从部署结果页「查看关联服务实例」进入同一服务实例详情抽屉，可查看实例绑定的监控目标健康状态、最近探活时间，并一键跳转至监控中心且自动定位到该实例对应的监控目标或预填实例 PromQL 查询（同时支持 VM 主机与 K8s 工作负载）。
- A3 无关联运行目标、未纳入监控/无采集数据、无 `business:observability:metric_source:view` 权限三类边界均有明确非破损状态反馈；无权限角色对监控目标接口请求数为 0。
- A4 5 语言本地化审计、单测、服务目录与可观测性烟测、UI 契约门禁及桌面/窄屏明暗渲染证据全部通过。

## Linkage

- Task ID: `2026-12-08-ops-service-catalog-monitoring-linkage`
- Task Manifest: `.harness/tasks/2026-12-08-ops-service-catalog-monitoring-linkage/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: none
- Evidence Directory: `.harness/evidence/2026-12-08-ops-service-catalog-monitoring-linkage/`
- Review File: `.harness/evidence/2026-12-08-ops-service-catalog-monitoring-linkage/review.md`

## Evidence Required

- `summary.md` 记录候选状态、导航去重与三类监控边界验证结果及残余缺口；`commands.json` 记录验证命令与浏览器渲染证据。
- `review.md` 记录独立评审结论，重点核查 URL 状态同步、权限门控与跨模块深链读取准确性。

## Human Gates

- 维护者最终视觉与功能验收：确认服务目录侧栏切换无页内重复 Tab，并核验部署结果到服务实例再到监控中心的联动体验。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
