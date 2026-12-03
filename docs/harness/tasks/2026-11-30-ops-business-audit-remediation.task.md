---
title: "11 月 29 日业务审查整改父计划"
doc_type: Remediation
layer: business
status: Active
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-11-30-ops-business-audit-remediation

## Goal

按已复核的业务审查拆解独立交付包，以明确范围、依赖和候选验收证据收口。

## Primary Layer

business/*

## Dependency Layers

业务域拥有本任务。平台层与系统域按 Ops 当前锁定的 Base release 使用，共享变更按正式继承流程处理。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 调度 UX-01 至 UX-16，以及单独登记的扫描、Velero 合同、真实 provider 和发布验收。
- 补充 CMDB 资产生命周期、部署大页面拆分和异步任务状态表现三个包，覆盖原计划未分配的审计项。
- 保留 T13B、T19、T17 与 #236 的适用范围，按验收矩阵核对交付状态。

### Out

- 通用平台或系统域改造、扩大产品范围、对外发布及生产操作。

## Expected Files

### Create

- `.harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md`
- `.harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md`
- `.harness/evidence/2026-11-30-ops-business-audit-remediation/summary.md`
- `.harness/evidence/2026-11-30-ops-business-audit-remediation/commands.json`
- `.harness/evidence/2026-11-30-ops-business-audit-remediation/review.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-01 至 UX-16、CMDB-01/02、PERF-04、K8S-06、5.2 状态词汇及独立验收项。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `.harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md`
- `.harness/TASK_INDEX.md`
- `docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md`

## Verification Plan

- 仓库根运行任务索引、任务包、文档 frontmatter 和结构检查；关闭父包前核对选定范围的子包与候选证据。

### Acceptance Criteria

- 所有 16 项 UX 及三个补充包有独立任务、依赖、验收和证据路径；所有授权或环境条件有归属。
- 当前发布范围和最终结果以验收矩阵记录。按候选区分代码、浏览器、provider、CI 和人工验收。

## Linkage

- Task ID: 2026-11-30-ops-business-audit-remediation
- Task Manifest: .harness/tasks/2026-11-30-ops-business-audit-remediation/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-business-audit-remediation/
- Review File: .harness/evidence/2026-11-30-ops-business-audit-remediation/review.md

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。

## Human Gates

- 权限与发布策略按现行维护者交付契约处理。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
