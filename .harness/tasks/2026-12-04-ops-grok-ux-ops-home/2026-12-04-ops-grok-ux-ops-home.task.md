# Task Packet: 2026-12-04-ops-grok-ux-ops-home

运维首页与平台治理边界

## Goal

在运维用户首屏呈现可见异常和可落地的后续动作，保留管理员可达的治理入口。

## Primary Layer

business/*

## Dependency Layers

`business/shared`、`platform`、`system/config`、`system/iam`。平台层与系统域的共享行为按正式 Base release 消费。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/contracts/PLATFORM_CONTRACT.md`

## Scope

### In

- 消费 Base 方案 B 新增的 Dashboard 业务优先布局、`DashboardOperationalWidget` 自定义 `render` 插槽及后端 `DashboardSectionProvider`：用正在触发的待处理告警（替换原先的 `alert-rules error`）、不健康集群/工作负载、失败部署、失败分发与异常 ArgoCD 应用组成运维首屏态势卡片，保留受权直达与各 widget 独立空态/异常状态。
- 对接 Base 方案 B 默认落地页与命令面板业务注册口（支持快速检索主机/集群/服务/任务），管理员仍可展开访问平台治理区块；业务页面按各包改善首屏密度。
- 核验验收环境品牌的 `siteName` 配置来源，若仍显示默认值且属于已授权环境，则记录配置验证和恢复方式。

### Out

- Ops 本地覆盖共享 Dashboard/导航、修改默认角色权限、硬编码品牌、整站改皮肤。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-grok-ux-ops-home/summary.md`
- `.harness/evidence/2026-12-04-ops-grok-ux-ops-home/commands.json`
- `.harness/evidence/2026-12-04-ops-grok-ux-ops-home/review.md`

### Modify

- `frontend/src/modules/business/shared/dashboardWidgets.ts`
- 按任务范围同步该业务模块的 seed、权限、locale、测试与验收文档。

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 覆盖 Grok 报告 UX-10、UX-14、UX-17。以 [开发计划](../2026-12-04-ops-grok-ux-remediation/plan.md)的基线和共同验收为准，开工先核对现有能力与候选差异。
- 前置任务 [2026-12-04-ops-grok-ux-filedist](../2026-12-04-ops-grok-ux-filedist/manifest.json)。
- 前置任务 [2026-12-04-ops-grok-ux-alerting](../2026-12-04-ops-grok-ux-alerting/manifest.json)。
- 先按 `impeccable` 与 Ops DESIGN 核过操作路径、状态和页面结构，收口用浏览器渲染复验。

### Source References

- `docs/reviews/pantheon-ops-grok审查文档.md`
- `frontend/src/modules/business/shared/dashboardWidgets.ts`
- `frontend/src/modules/platform/Dashboard.tsx`
- `frontend/src/modules/platform/OperationalDashboardWidgets.tsx`
- `docs/contracts/SYSTEM_CONFIG_CONTRACT.md`
- `docs/contracts/SYSTEM_IAM_CONTRACT.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`
- `.harness/evidence/2026-12-03-ops-live-acceptance/summary.md`

## Verification Plan

- 前端运行 `npm run test:smoke:platform:surfaces` 和 `npm run test:smoke:business:observability`；补管理员、运维、受限角色的首页和深链同口径断言；仓库根运行 `npm run check:business-overlay`。

### Acceptance Criteria

- 有权运维用户在 1440px 和 390px 上首屏识别异常，点入受权业务页面保持状态、时间筛选；首页告警与事件列表一致，超时、无权限和零结果可区分。
- 管理员仍能打开原有治理入口；受限角色没有未授权治理入口、计数或明细。用现有扩展点达到的结果有证据；需 Base 的壳层差距在同一任务记录承接条件，不以修改 Ops 快照收口。
- 隔离环境验证 `siteName` 设置与刷新后显示一致，保留站点自定义能力；生产和未授权环境只登记配置依赖。

## Linkage

- Task ID: 2026-12-04-ops-grok-ux-ops-home
- Task Manifest: .harness/tasks/2026-12-04-ops-grok-ux-ops-home/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-grok-ux-ops-home/
- Review File: .harness/evidence/2026-12-04-ops-grok-ux-ops-home/review.md

## Evidence Required

- 在任务证据目录保存候选 SHA、命令与退出码、受权角色与状态检查、截图和适用 provider 回执。
- 检查 1440×900、390px、受影响暗色状态和键盘焦点；独立评审按 L2 留回执或显式缺口。

## Human Gates

- 随父计划完成维护者最终视觉与功能验收；质量门禁异常按仓库契约处理。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
