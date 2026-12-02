# Task Packet: 2026-12-02-ops-ux-overhaul

OPS-UX-OVERHAUL 全局视觉与交互改造父计划

## Goal

按同候选审查、设计、分包实施和最终验收改善 Pantheon Ops 现有运维体验。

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

- 覆盖现有业务路由及相关平台层、系统域入口，建立可重放的证据和问题台账。
- 按审查确定页面及旅程任务，设计合同通过后实施，最后按同一真实候选完成跨模块回归与维护者验收。

### Out

- 新增未获批准的业务能力、共享底座在 Ops 本地改写及生产操作。

## Expected Files

### Create

- `.harness/evidence/2026-12-02-ops-ux-overhaul/summary.md`
- `.harness/evidence/2026-12-02-ops-ux-overhaul/commands.json`
- `.harness/evidence/2026-12-02-ops-ux-overhaul/review.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- 业务/共享产品源码、已发布迁移、历史证据原件和现有环境授权。

## Implementation Notes

- 编号 `OPS-UX-OVERHAUL`。工作流、证据与状态规则见[父计划](./plan.md)。
- 本包可作为规划入口。
- 优先复用现有组件、API、smoke 和范围相同的历史证据。引用历史结果时说明候选差异及复核范围。

### Source References

- `.harness/tasks/2026-12-02-ops-ux-overhaul/plan.md`
- `.harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md`
- `.harness/tasks/2026-12-02-ops-ux-overhaul/IMPLEMENTATION_TASK_TEMPLATE.md`
- `.harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md`
- `.harness/evidence/2026-11-30-ops-release-candidate-acceptance/summary.md`

## Verification Plan

- 运行方法消费、任务包和任务索引检查。对照 plan.md 及最终验收包逐项验收。

### Acceptance Criteria

- 所有审查范围内页面有处置。已核实的问题全部有责任归属，纳入批次的任务与证据可追溯，本轮回归证据可定位到上一轮交付基线。
- 审查、设计、代码、浏览器、视觉、独立审查和维护者验收均符合父计划关闭条件。

## Linkage

- Task ID: 2026-12-02-ops-ux-overhaul
- Task Manifest: .harness/tasks/2026-12-02-ops-ux-overhaul/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md, .harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-02-ops-ux-overhaul/
- Review File: .harness/evidence/2026-12-02-ops-ux-overhaul/review.md

## Evidence Required

- 记录实际候选 SHA、环境、命令、结果及可复验缺口。
- 附独立审查及 findings 处置记录。

## Human Gates

- 维护者确认任务树和本轮范围，再于最终真实候选完成视觉和操作验收。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
