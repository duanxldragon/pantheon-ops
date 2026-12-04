# Task Packet: 2026-12-02-ops-ux-audit-obs

UX-00-AUDIT-OBS 监控、告警、日志与链路追踪审查

## Goal

验证已启用的观测能力能帮助用户从异常定位到对象和上下文，并清楚表达无数据或数据源错误。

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

- 以当前开关和角色核对监控、告警、日志、追踪入口及可见条件。对数据源、规则和通知配置使用已有 UI 和合同。
- 审查趋势、时间范围、单位、告警级别与处理状态、图表可读性，以及异常→详情/日志/资源/业务域或服务的旅程。

### Out

- 产品实现和生产操作。已发现的产品缺口进入问题台账。

## Expected Files

### Create

- `.harness/evidence/2026-12-02-ops-ux-audit-obs/coverage.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-obs/journeys.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-obs/findings.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-obs/commands.json`
- `.harness/evidence/2026-12-02-ops-ux-audit-obs/summary.md`

### Modify

- 任务状态与证据索引按实际进展更新。

### Do Not Touch

- 业务/共享产品源码、已发布迁移、历史证据原件和现有环境授权。

## Implementation Notes

- 编号 `UX-00-AUDIT-OBS`。工作流、证据与状态规则见[父计划](../2026-12-02-ops-ux-overhaul/plan.md)。
- 前置任务 [2026-12-02-ops-ux-audit-baseline](../2026-12-02-ops-ux-audit-baseline/manifest.json)。
- 优先复用现有组件、API、smoke 和范围相同的历史证据。引用历史结果时说明候选差异及复核范围。

### Source References

- `frontend/src/modules/business/observability/index.ts`
- `frontend/src/modules/business/observability/MonitoringCenter.tsx`
- `frontend/src/modules/business/observability/AlertCenter.tsx`
- `frontend/src/modules/business/observability/LogExplorer.tsx`
- `frontend/src/modules/business/observability/TraceExplorer.tsx`
- `frontend/tests/smoke/business/observability-menu.spec.ts`
- `frontend/tests/smoke/business/observability-filedist-pages.spec.ts`

## Verification Plan

- 按现有观测菜单与联动 smoke 采证，核对 UX-11、UX-16 与 OBS provider 状态，记录是否有真实样本。
- 对适用页保留 1440×900、390×844、实际中间断点、支持主题与关键状态证据。

### Acceptance Criteria

- 每个入口有启用与不可用条件、角色、数据事实与定位路径。区分查询空、数据源缺失、错误、无权限和部分数据。
- 已具备样本的路径有 1440×900 与 390×844 截图，趋势单位和时间范围可核对。四类真实 provider 沿原验收包记录，未完成则标范围、归属和复验条件。

## Linkage

- Task ID: 2026-12-02-ops-ux-audit-obs
- Task Manifest: .harness/tasks/2026-12-02-ops-ux-audit-obs/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md, .harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-02-ops-ux-audit-obs/
- Review File: .harness/evidence/2026-12-02-ops-ux-audit-obs/review.md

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
