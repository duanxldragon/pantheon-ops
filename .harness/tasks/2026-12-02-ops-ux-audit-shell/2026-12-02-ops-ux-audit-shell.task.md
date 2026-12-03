# Task Packet: 2026-12-02-ops-ux-audit-shell

UX-00-AUDIT-SHELL 首页、导航、普通用户入口与审计追溯审查

## Goal

验证登录后能识别当前模块和租户，经合适入口定位任务、操作记录或个人设置。

## Primary Layer

business/*

## Dependency Layers

业务域负责本任务。平台层和系统域入口按锁定 Base 版本观察，共享问题登记给 Base。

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
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 核对首页/工作台/仪表盘、菜单、面包屑、当前租户、页容器、全局搜索与通知的实际可用性。标记普通用户能访问的 IAM/个人入口、任务中心、事件/操作审计和关联深链。
- 观察共享表格、筛选、弹窗、抽屉、危险确认，记录加载、初始空、筛选空、错误、无权限、成功和执行反馈。Base 层的问题标明 owner 与依据。

### Out

- 产品实现和生产操作。已发现的产品缺口进入问题台账。

## Expected Files

### Create

- `.harness/evidence/2026-12-02-ops-ux-audit-shell/coverage.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-shell/journeys.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-shell/findings.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-shell/commands.json`
- `.harness/evidence/2026-12-02-ops-ux-audit-shell/summary.md`

### Modify

- 任务状态与证据索引按实际进展更新。

### Do Not Touch

- 业务/共享产品源码、已发布迁移、历史证据原件和现有环境授权。

## Implementation Notes

- 编号 `UX-00-AUDIT-SHELL`。工作流、证据与状态规则见[父计划](../2026-12-02-ops-ux-overhaul/plan.md)。
- 前置任务 [2026-12-02-ops-ux-audit-baseline](../2026-12-02-ops-ux-audit-baseline/manifest.json)。
- 优先复用现有组件、API、smoke 和范围相同的历史证据。引用历史结果时说明候选差异及复核范围。

### Source References

- `frontend/src/core/layout/AppLayout.tsx`
- `frontend/src/core/layout/LayoutBreadcrumb.tsx`
- `frontend/src/core/router/RoutePermissionGuard.tsx`
- `frontend/src/core/theme/theme.ts`
- `frontend/src/modules/platform/index.ts`
- `frontend/src/modules/system/audit/index.ts`
- `frontend/src/modules/system/profile/index.ts`

## Verification Plan

- 运行适用的首页/导航、正常及受限角色深链和查找操作记录的 Playwright 检查，保留视口与关键状态截图。
- 对适用页保留 1440×900、390×844、实际中间断点、支持主题与关键状态证据。

### Acceptance Criteria

- 清单能按角色解释菜单可见、可直达及拒绝状态。对可见任务与审计入口检查类型、操作者、目标、时间、结果、时间线及下一步。缺失入口附路由/能力证据。
- 真实两档视口、支持主题和代表性中间断点检查首屏主操作、菜单层级、键盘焦点及弹层。每个共享异常附组件与 token 位置。

## Linkage

- Task ID: 2026-12-02-ops-ux-audit-shell
- Task Manifest: .harness/tasks/2026-12-02-ops-ux-audit-shell/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md, .harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-02-ops-ux-audit-shell/
- Review File: .harness/evidence/2026-12-02-ops-ux-audit-shell/review.md

## Evidence Required

- 记录实际候选 SHA、环境、命令、结果及可复验缺口。

## Human Gates

- 本包按现有环境授权和父计划验收节点推进。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
