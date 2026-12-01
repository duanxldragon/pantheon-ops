---
title: "同候选部署、安装升级与发布验收"
doc_type: Remediation
layer: business
status: Active
updated_at: 2026-12-01
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-11-30-ops-release-candidate-acceptance

## Goal

对选定发布范围记录同一候选的真实功能、兼容性和交付证据。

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
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 按候选的实际启用范围检查安装、升级、回滚、CGO race、业务 smoke、provider 以及维护者终验。复核 T17 F1/F2 的适用性，并在矩阵记录其 Base 归属与远端终止是否纳入发布。

### Out

- 正式发布、生产迁移、远端进程终止机制和 Base 通用修复。涉及上游缺口时先走 Base 正式 release。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-release-candidate-acceptance/summary.md`
- `.harness/evidence/2026-11-30-ops-release-candidate-acceptance/commands.json`
- `.harness/evidence/2026-11-30-ops-release-candidate-acceptance/review.md`

### Modify

- `foundation-release.lock.json`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 Release、T17、T19、DOC-04。
- 启动条件：维护者按已选候选做终验，发布与生产变更沿用现有授权。
- 硬依赖：`2026-11-30-ops-ux-04-deploy-secrets`、`2026-11-30-ops-ux-16-capability-matrix`
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `.harness/tasks/2026-11-20-ops-review-delivery-and-closeout/STATUS.md`
- `.harness/tasks/2026-11-25-ops-residual-live-acceptance/STATUS.md`
- `.harness/tasks/2026-11-29-ops-deploy-remote-command-boundary/STATUS.md`
- `foundation-release.lock.json`

## Verification Plan

- 执行候选的 overlay 重建、完整 CGO race、frontend build、匹配 smoke 与已选运行场景；提交最终验收矩阵。

### Acceptance Criteria

- 已选范围的任务与证据成对可查，验证候选 SHA 和 Base lock 一致；历史证据的适用范围清楚。
- 清洁安装、升级和回滚有隔离证据，未验证或不启用的 provider、Sonar 及独立评审状态明确列出。
- T17 F1/F2 的 Base 归属和远端进程终止是否纳入发布有明确记录；未纳入项保持显式 gap。

## Linkage

- Task ID: 2026-11-30-ops-release-candidate-acceptance
- Task Manifest: .harness/tasks/2026-11-30-ops-release-candidate-acceptance/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-release-candidate-acceptance/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录隔离环境、实际运行场景、provider 和最小角色证据。

## Human Gates

- 维护者按已选候选做终验，发布与生产变更沿用现有授权。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
