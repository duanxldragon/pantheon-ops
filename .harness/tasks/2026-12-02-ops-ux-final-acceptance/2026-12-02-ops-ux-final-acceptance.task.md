# Task Packet: 2026-12-02-ops-ux-final-acceptance

UX-06-FINAL-ACCEPTANCE 跨模块回归、独立审查与维护者终验

## Goal

用同一真实候选证明跨模块旅程、视觉、功能和业务契约均符合确认的设计与范围。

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

- D0 把确认的全部实现包加入本包依赖。按同一候选复验全局一致性、桌面与窄屏、实际中间断点、支持主题、键盘与核心用户旅程。
- 比对前后截图、Playwright trace、权限/租户/审计和执行语义，由独立审查人复核各设计合同。维护者在真实候选上完成视觉和操作验收。

### Out

- 产品实现和生产操作。已发现的产品缺口进入问题台账。

## Expected Files

### Create

- `.harness/evidence/2026-12-02-ops-ux-final-acceptance/acceptance-matrix.md`
- `.harness/evidence/2026-12-02-ops-ux-final-acceptance/commands.json`
- `.harness/evidence/2026-12-02-ops-ux-final-acceptance/summary.md`
- `.harness/evidence/2026-12-02-ops-ux-final-acceptance/review.md`

### Modify

- `docs/audits/OPS-UX-ISSUES.md`
- `.harness/tasks/2026-12-02-ops-ux-overhaul/manifest.json`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- 业务/共享产品源码、已发布迁移、历史证据原件和现有环境授权。

## Implementation Notes

- 编号 `UX-06-FINAL-ACCEPTANCE`。工作流、证据与状态规则见[父计划](../2026-12-02-ops-ux-overhaul/plan.md)。
- 前置任务 [2026-12-02-ops-ux-design-and-scope](../2026-12-02-ops-ux-design-and-scope/manifest.json)。
- 优先复用现有组件、API、smoke 和范围相同的历史证据。引用历史结果时说明候选差异及复核范围。

### Source References

- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `frontend/playwright.config.ts`
- `.harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md`
- `.harness/tasks/2026-12-02-ops-ux-overhaul/IMPLEMENTATION_TASK_TEMPLATE.md`

## Verification Plan

- 按选定批次跑相关自动化、Playwright、当前候选视口/主题比较，核对本轮变更证据及已完成旅程的回归结果。
- 对适用页保留 1440×900、390×844、实际中间断点、支持主题与关键状态证据。

### Acceptance Criteria

- 各重点改动有改造前及 1440×900/390×844 改造后截图、适用主题和关键状态。核心 Playwright 旅程通过，证据可追到 SHA、角色、数据与无权限/异常等适用状态。
- 所有审查页有处置，P0/P1 修复或维护者书面接受风险，本轮 P2 完成，独立审查无未处理阻断。六维状态和维护者验收记录齐备后关闭 Epic。

## Linkage

- Task ID: 2026-12-02-ops-ux-final-acceptance
- Task Manifest: .harness/tasks/2026-12-02-ops-ux-final-acceptance/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md, .harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-02-ops-ux-final-acceptance/
- Review File: .harness/evidence/2026-12-02-ops-ux-final-acceptance/review.md

## Evidence Required

- 记录实际候选 SHA、环境、命令、结果及可复验缺口。
- 附独立审查及 findings 处置记录。

## Human Gates

- 维护者对同一运行候选进行最终视觉和操作验收，并记录结论。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
