---
title: Pantheon Ops 业务审查计划重排与本地交付对账
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-27
linked_contracts:
  - docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md
  - docs/contracts/TENANT_CONTRACT_V1.md
---

# Task Packet: 2026-11-27-ops-business-audit-replan

## Goal

按最新 GitHub main、本地候选和维护者四项人工发现重排 Ops 业务任务。保留已完成证据和未就绪的交付条件。

## Primary Layer

business/*

## Dependency Layers

平台层与系统域由 Base 正式 release 提供。业务菜单、业务数据、运行态与任务归 Ops。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Workspace Context

- Target Repository: pantheon-ops
- Repository Role: business-consumer
- Upstream Dependencies: pantheon-base
- Downstream Consumers: none
- Sync Expectation: not-required
- Release Requirement: none

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/contracts/TENANT_CONTRACT_V1.md`
- `docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 对账现有代码、历史证据和 GitHub 状态，保全本地已有实现。
- 重定向旧任务目标，归档已替代计划和重复总包。
- 给四项人工发现和报告 OPS-UX-01–13 提供任务、依赖与验收。

### Out

- 新功能代码及生产数据库切换。
- 平台层或系统域覆盖、权限及质量门禁豁免。

## Expected Files

### Create

- 父计划、执行队列、子任务 manifests 和交付对账。

### Modify

- 活跃任务的目标、验收、状态入口及归档索引。

### Do Not Touch

- 原工作树未提交内容、历史证据原件、Base 锁和已发布迁移。

## Implementation Notes

- Minimal Complexity Rung: reuse 现有任务包、运行态证据和业务模型。
- Owner Layer: business/*。
- Quality Profile: none（治理与规划）。各 UI/数据库/API 执行包继承相应专项门禁。
- Required Evidence: 候选 SHA、远端合并记录、任务迁移映射、验证记录。
- Ratchet Decision: no-repeat-observed。
- GitHub Signal: method-gate。

## Verification Plan

- 检查任务 index 重建、frontmatter、task packet、归档来源和依赖。
- 按同候选验证可提交的业务代码。独立实现包按执行队列记录 CGO race、overlay、前端和 smoke。
- 按 Impeccable 提取各 UI 包验收项，本次规划不替代功能与视觉实测。

## Linkage

- Task ID: 2026-11-27-ops-business-audit-replan
- Task Manifest: .harness/tasks/2026-11-27-ops-business-audit-replan/manifest.json
- Evidence Directory: .harness/evidence/2026-11-27-ops-business-audit-replan/
- Review File: none
- Change Ref: none
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-27-ops-business-audit-replan/plan.md, .harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md

## Evidence Required

见[基线及交付对账](../../../.harness/evidence/2026-11-27-ops-business-audit-replan/summary.md)。各实施包另记候选和实际验证结果。

## Human Gates

- 独立评审核对 L2 数据、租户、授权及运行态证据。
- 真实环境最终功能/视觉验收、生产切换与质量豁免按项目规则办理。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [ ] Review completed
