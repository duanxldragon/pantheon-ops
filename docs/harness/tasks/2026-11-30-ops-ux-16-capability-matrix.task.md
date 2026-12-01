---
title: "业务能力和验收矩阵"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-11-30-ops-ux-16-capability-matrix

## Goal

让业务能力状态、对应任务和证据在同一候选上可追溯。

## Primary Layer

business/*

## Dependency Layers

业务域拥有本任务。平台层与系统域按 Ops 当前锁定的 Base release 使用，共享变更按正式继承流程处理。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - method-health

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 启动时更新能力与验收矩阵，覆盖 UX-01 至 UX-16、补充包（CMDB 资产生命周期、部署大页面拆分、异步任务状态表现）及独立治理项。每行记录入口、权限、验证类型、SHA 和开放项。

### Out

- Sonar 配置由独立包处置；历史结果保留适用候选。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-16-capability-matrix/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-16-capability-matrix/commands.json`

### Modify

- `docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L1，审查编号为 UX-16、DOC-01、DOC-02、DOC-03、DOC-04。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-cmdb-asset-lifecycle`、`2026-11-30-ops-business-page-decomposition`、`2026-11-30-ops-async-task-status-presentation`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`

## Verification Plan

- 仓库根运行 npm run check:docs-frontmatter 和 npm run check:task-packet；核查任务、候选、证据链接。

### Acceptance Criteria

- UX-01 至 UX-16、补充包、候选验证、代码/CI/浏览器/真实 provider/独立评审/人工终验均可追踪。
- 缺失证据明确标注，T13B 测试范围和 T19 真实环境范围可以从矩阵回查。
- CMDB-01/02、PERF-04、K8S-06 与 5.2 状态词汇的处置状态可从矩阵回查。

## Linkage

- Task ID: 2026-11-30-ops-ux-16-capability-matrix
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-16-capability-matrix/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-16-capability-matrix/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- 根据实际风险记录检查结果与复核结论。

## Human Gates

- 验收矩阵或门禁策略有实质变更时按维护者交付契约处理。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
