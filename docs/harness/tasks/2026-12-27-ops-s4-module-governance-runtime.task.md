---
title: S4 MOD-001～012 模块治理运行时验收任务包
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - docs/designs/MODULE_GOVERNANCE_DEVELOPMENT_GUIDE.md
  - .harness/tasks/2026-12-27-ops-s4-module-governance-runtime/intake-card.md
---

# Task Packet: 2026-12-27-ops-s4-module-governance-runtime

## Goal

按路线图 S4 验收模块治理运行时（MOD-001～012）：模块启停矩阵、禁用后的后端/菜单/旧 URL/后台任务保护、重新启用只注册一次、硬依赖缺失启动诊断、可选集成关闭稳定错误、后台任务停止策略、多副本 Worker 一致性语义、配置校验与安全降级、运行时健康诊断、前端状态一致性、自动化测试与验收报告；发现真实缺陷时最小修复并留证。

## Primary Layer

business/ops

## Dependency Layers

- platform
- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `docs/designs/MODULE_GOVERNANCE_DEVELOPMENT_GUIDE.md`
- `.harness/tasks/2026-12-27-ops-s4-module-governance-runtime/intake-card.md`

## Scope

### In

- 建立 MOD-001～012 验收矩阵，映射现有单测/集成测试/smoke 与历史模块治理任务证据。
- 真实后端多轮重启验收：默认启用、停用可选模块重启后菜单/路由/后台任务/计划一致、重新启用恢复且后台任务只注册一次、可选集成交互关闭后的稳定错误。
- 运行 modulegovernance/opsinit Go 测试、check:module-governance、test:module-governance、前端 modulegovernance 单测与 verify-slice --scope modulegovernance。
- 记录多副本 Worker 一致性语义、后台任务停止策略、诊断恢复建议等 gap；发现真实 P0/P1 缺陷最小修复并留证。

### Out

- 运行时热卸载 Go 包或路由；新增微服务拆分；新增动态启停能力。
- 修改 Base、共享契约或历史归档 evidence；修改 foundation-release.lock.json。
- 为通过验收而 Mock 外部依赖或降低门禁。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s4-module-governance-runtime/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s4-module-governance-runtime.task.md`
- `.harness/evidence/2026-12-27-ops-s4-module-governance-runtime/{commands.json,summary.md,review.md,acceptance-matrix.md}`
- `docs/reviews/roadmap-2026-12/S4-MODULE-GOVERNANCE-ACCEPTANCE.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移文件
- 历史归档 evidence
- `.pr-body-sonar2.md`

## Implementation Notes

- 真实后端启动脚本从 .env.local 按变量名注入凭据，不打印凭据。
- 多副本 Worker 如实记录当前一致性语义（无 leader 选举/租约的任务列明），不得宣称超出现有实现的一致性。
- 发现真实缺陷时先登记、最小修复并补回归测试；未修复项显式登记 gap。

## Verification Plan

- `node .tmp/s4-module-lifecycle-e2e.mjs`
- `node .tmp/run-with-env.mjs backend go test -count=1 ./modules/business/modulegovernance/... ./modules/business/opsinit/...`
- `npm run check:module-governance`
- `npm run test:module-governance`
- `cd frontend && npx vitest run tests/unit/business/modulegovernance`
- `node scripts/verify-slice.mjs --infra local --scope modulegovernance --report .harness/evidence/2026-12-27-ops-s4-module-governance-runtime/verify-slice-modulegovernance-report.json`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s4-module-governance-runtime.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s4-module-governance-runtime/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s4-module-governance-runtime/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s4-module-governance-runtime`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s4-module-governance-runtime/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s4-module-governance-runtime/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s4-module-governance-runtime/`
- Review File: `.harness/evidence/2026-12-27-ops-s4-module-governance-runtime/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s4-module-governance-runtime/plan.md`, `.harness/tasks/2026-12-27-ops-s4-module-governance-runtime/EXECUTION_QUEUE.md`

## Evidence Required

- `s4-module-lifecycle-result.json`（真实后端多轮重启验收）、Go/前端单测与静态检查输出、`verify-slice` 报告。
- `acceptance-matrix.md`、`S4-MODULE-GOVERNANCE-ACCEPTANCE.md`、`commands.json`/`summary.md`/`review.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 多副本 Worker（MOD-007）当前不引入 leader 选举/租约，如维护者要求新的分布式协调机制需单独排期。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
