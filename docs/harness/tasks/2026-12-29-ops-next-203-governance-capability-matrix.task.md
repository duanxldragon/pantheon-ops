---
title: 模块治理文档与 capability 契约矩阵同步
doc_type: Plan
layer: governance
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - docs/architecture/module-governance/2026-12-29-architecture-corrections.md
  - docs/architecture/module-governance/capability-contract-matrix.md
---

# Task Packet: 2026-12-29-ops-next-203-governance-capability-matrix

## Goal

关闭 ARCH-F-05/07 的文档漂移，提供当前 HEAD 可追溯的模块治理勘误和 capability owner/消费者/错误/租户/兼容矩阵。

## Primary Layer

governance

## Dependency Layers

- business/*
- governance

## Harness Profile

- Template: docs-governance
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `docs/architecture/module-governance/module-dependency-matrix.md`
- `docs/architecture/module-governance/module-inventory.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`

## Scope

### In

- 历史模块治理文档的当前 HEAD 勘误和使用规则。
- `business/capability` 公共接口与 owner-exported dashboard read method 的契约矩阵。
- 任务状态、文档 frontmatter 和证据链接同步。

### Out

- 不修改运行时代码语义、API、权限、迁移或 UI。
- 不修改 Base，不触碰 `k8s/service`。
- 不把 ARCH-F-10 的 Deploy→CMDB 类型别名依赖误标为已关闭。

## Expected Files

### Create

- `docs/architecture/module-governance/2026-12-29-architecture-corrections.md`
- `docs/architecture/module-governance/capability-contract-matrix.md`
- `.harness/evidence/2026-12-29-ops-next-203-governance-capability-matrix/**`

### Modify

- `docs/architecture/module-governance/module-dependency-matrix.md`
- `docs/architecture/module-governance/module-inventory.md`
- `docs/architecture/module-governance/repository-baseline.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`
- `.harness/STATUS.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- 采用追加勘误，不篡改历史审查快照中的事实和行号。
- capability matrix 以当前 Go 接口和 owner method 为准，明确 v1、租户上下文、错误传播、取消/超时、幂等和模块停用降级语义。
- 文档同步不把未验证的生产、浏览器或外部硬件验收写成已完成。

## Verification Plan

- `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-29-ops-next-203-governance-capability-matrix/intake-card.md --profile pantheon`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs docs/harness/tasks/2026-12-29-ops-next-203-governance-capability-matrix.task.md`
- `node ../pantheon-harness/scripts/harness/check-doc-frontmatter.mjs --root docs/harness/tasks`
- `npm run check:business-boundaries`
- `npm run check:boundaries -- --strict`
- `npm run test:module-governance`
- `git diff --check`

## Evidence Required

- 勘误页与 capability matrix 的链接和 frontmatter 校验结果。
- 边界/治理/diff 检查结果与历史全量 checker 缺口说明。

## Human Gates

- 无 UI 或外部生产 Gate；维护者最终验收时确认当前状态勘误与未关闭项边界。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-29-ops-next-203-governance-capability-matrix`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-203-governance-capability-matrix/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-29-ops-next-203-governance-capability-matrix/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-next-203-governance-capability-matrix/plan.md`, `.harness/tasks/2026-12-29-ops-next-203-governance-capability-matrix/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-203-governance-capability-matrix/`
