# Task Packet: 2026-12-02-ops-ux-design-and-scope

UX-00-DESIGN-AND-SCOPE 确认页面模式、设计合同及实施任务树

## Goal

以已核实的问题和复用证据生成可独立验收的实施任务。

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

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 根据报告产出路由/导航与页面模式地图，确定业务组合组件、主题 token、桌面/窄屏、交互状态及视觉验收规则。共享模式沿用 Base 规范，必要变更登记 Base。
- 逐条问题决定保留、为本轮补充回归证据、为确认的新问题开任务、转 Base/最小后端依赖或延期。为本轮纳入项提交页面结构和设计合同，将任务树与前置条件同步到 manifest 与队列。

### Out

- 产品实现和生产操作。已发现的产品缺口进入问题台账。

## Expected Files

### Create

- `.harness/evidence/2026-12-02-ops-ux-design-and-scope/page-map.md`
- `.harness/evidence/2026-12-02-ops-ux-design-and-scope/scope-decisions.md`
- `.harness/evidence/2026-12-02-ops-ux-design-and-scope/commands.json`
- `.harness/evidence/2026-12-02-ops-ux-design-and-scope/summary.md`
- `.harness/evidence/2026-12-02-ops-ux-design-and-scope/review.md`

### Modify

- `.harness/tasks/2026-12-02-ops-ux-overhaul/manifest.json`
- `.harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md`
- `.harness/tasks/2026-12-02-ops-ux-final-acceptance/manifest.json`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- 业务/共享产品源码、已发布迁移、历史证据原件和现有环境授权。

## Implementation Notes

- 编号 `UX-00-DESIGN-AND-SCOPE`。工作流、证据与状态规则见[父计划](../2026-12-02-ops-ux-overhaul/plan.md)。
- 前置任务 [2026-12-02-ops-ux-audit-synthesis](../2026-12-02-ops-ux-audit-synthesis/manifest.json)。
- 优先复用现有组件、API、smoke 和范围相同的历史证据。引用历史结果时说明候选差异及复核范围。

### Source References

- `DESIGN.md`
- `docs/designs/FRONTEND_UI_SPEC.md`
- `docs/designs/FRONTEND_COMPONENT_PLAN.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `.harness/tasks/2026-12-02-ops-ux-overhaul/IMPLEMENTATION_TASK_TEMPLATE.md`

## Verification Plan

- 按 impeccable 与 Ops DESIGN 审查结构图和状态矩阵，核对台账和既有包。运行任务索引、任务包检查。

### Acceptance Criteria

- 所有 P0/P1 与本轮 P2 有唯一责任任务或明确处置，对照上一轮交付的本轮审查结论可追踪。每个新增实施包有真实问题 ID、代码证据、线框、关键状态、业务旅程、功能与视觉标准。
- 验证依赖无环、关联任务存在、最终验收依赖覆盖已纳入的实现包。批量实施前留维护者对任务树、范围和验收口径的确认记录。

## Linkage

- Task ID: 2026-12-02-ops-ux-design-and-scope
- Task Manifest: .harness/tasks/2026-12-02-ops-ux-design-and-scope/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md, .harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-02-ops-ux-design-and-scope/
- Review File: .harness/evidence/2026-12-02-ops-ux-design-and-scope/review.md

## Evidence Required

- 记录实际候选 SHA、环境、命令、结果及可复验缺口。
- 附独立审查及 findings 处置记录。

## Human Gates

- 由维护者确认任务树、范围及验收口径后进入批量实施。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
