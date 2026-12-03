# Task Packet: 2026-12-02-ops-ux-audit-synthesis

UX-00-AUDIT-SYNTHESIS 合并全局报告、视觉基线与问题台账

## Goal

为每一项改造候选提供可追溯问题和当前候选证据，建立审查完成分界。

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

- 合并五个审查切片，补全审查任务书的六项交付物，对页面和旅程去重后统计代码与运行态覆盖率。
- 分配并核对问题 ID、证据、P0–P3、能力差距、历史 completed 差异和可测试验收。建立缺口的责任与复验条件。

### Out

- 产品实现和生产操作。已发现的产品缺口进入问题台账。

## Expected Files

### Create

- `.harness/evidence/2026-12-02-ops-ux-audit-synthesis/summary.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-synthesis/commands.json`
- `.harness/evidence/2026-12-02-ops-ux-audit-synthesis/review.md`
- `docs/audits/OPS-UX-GLOBAL-AUDIT.md`
- `docs/audits/OPS-UX-PAGE-INVENTORY.md`
- `docs/audits/OPS-UX-ISSUES.md`
- `docs/audits/OPS-UX-VISUAL-BASELINE.md`
- `docs/audits/OPS-UX-EVIDENCE/`
- `docs/audits/OPS-UX-GAP-MATRIX.md`

### Modify

- 任务状态与证据索引按实际进展更新。

### Do Not Touch

- 业务/共享产品源码、已发布迁移、历史证据原件和现有环境授权。

## Implementation Notes

- 编号 `UX-00-AUDIT-SYNTHESIS`。工作流、证据与状态规则见[父计划](../2026-12-02-ops-ux-overhaul/plan.md)。
- 前置任务 [2026-12-02-ops-ux-audit-shell](../2026-12-02-ops-ux-audit-shell/manifest.json)、[2026-12-02-ops-ux-audit-resources](../2026-12-02-ops-ux-audit-resources/manifest.json)、[2026-12-02-ops-ux-audit-deploy](../2026-12-02-ops-ux-audit-deploy/manifest.json)、[2026-12-02-ops-ux-audit-k8s](../2026-12-02-ops-ux-audit-k8s/manifest.json)、[2026-12-02-ops-ux-audit-obs](../2026-12-02-ops-ux-audit-obs/manifest.json)。
- 优先复用现有组件、API、smoke 和范围相同的历史证据。引用历史结果时说明候选差异及复核范围。
- 对照审查任务书的完成条件判断本包是否可关闭。存在影响审查完成的缺口时保留待复验状态。

### Source References

- `DESIGN.md`
- `docs/designs/FRONTEND_UI_SPEC.md`
- `docs/designs/FRONTEND_COMPONENT_PLAN.md`
- `.harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md`
- `.harness/STATUS.md`

## Verification Plan

- 对照父计划验收表、路由种子和各包证据，核对问题 ID 唯一、覆盖分母及证据目标存在。

### Acceptance Criteria

- 每条规范路由、动态详情、别名和关键子视图都有归属与处置。关键旅程、真实桌面/窄屏、实际断点和支持主题有证据，或在报告中显示仍阻塞的审查条件。
- 六项交付能够相互跳转。独立复核抽查所有 P0/P1 和有争议的基线/覆盖结论，并将 findings 回写同一台账。环境阻塞对应的覆盖率按实际计数。

## Linkage

- Task ID: 2026-12-02-ops-ux-audit-synthesis
- Task Manifest: .harness/tasks/2026-12-02-ops-ux-audit-synthesis/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md, .harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-02-ops-ux-audit-synthesis/
- Review File: .harness/evidence/2026-12-02-ops-ux-audit-synthesis/review.md

## Evidence Required

- 记录实际候选 SHA、环境、命令、结果及可复验缺口。
- 附独立审查及 findings 处置记录。

## Human Gates

- 本包按现有环境授权和父计划验收节点推进。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
