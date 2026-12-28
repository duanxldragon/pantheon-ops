---
title: S5 SEC-010 安全复核与风险接受任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-review-risk-acceptance/intake-card.md
---

# Task Packet: 2026-12-27-ops-s5-sec-review-risk-acceptance

## Goal

按路线图 S5 SEC-010 汇总 SEC-001～009 安全验收证据，复跑关键门禁并如实登记结果，建立 S5 风险登记册与维护者正式风险接受事项。

## Primary Layer

business/*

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
- `.harness/tasks/2026-12-27-ops-s5-sec-review-risk-acceptance/intake-card.md`

## Scope

### In

- 汇总 SEC-001～SEC-009 任务证据与开放 gap，形成 S5 全景。
- 复跑边界、安全模式、权限合同、审计覆盖门禁并归档日志（审计覆盖需 workspace 根或 `--root ..`）。
- 建立风险登记册 R-01～R-08，明确处置/接受建议与维护者正式签认事项。

### Out

- 修改产品代码、安全 baseline、权限码、共享契约、Base、系统域、锁文件、已发布迁移、历史证据。
- 代替维护者签署风险接受；重做 SEC-001～009 已交付细节；S6-S8。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s5-sec-review-risk-acceptance/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s5-sec-review-risk-acceptance.task.md`
- `.harness/evidence/2026-12-27-ops-s5-sec-review-risk-acceptance/{commands.json,summary.md,review.md,acceptance-matrix.md,risk-register.md,boundaries.log,security-patterns.log,permission-contract.log,audit-coverage.log}`
- `docs/reviews/roadmap-2026-12/S5-SEC-010-REVIEW-RISK-ACCEPTANCE.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `.harness/tasks/2026-12-26-ops-roadmap-program/EXECUTION_QUEUE.md`
- `.harness/evidence/2026-12-26-ops-roadmap-program/summary.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `已发布迁移文件`
- `历史归档 evidence`
- `.pr-body-sonar2.md`

## Implementation Notes

- 安全模式检查失败必须如实登记，不擅自更新 `config/security-pattern-baseline.json`。
- 审计覆盖脚本需在含 pantheon-base 与 pantheon-ops 的 workspace 根运行，或从 ops 使用 `--root ..`；避免子仓 `--root .` 误报。
- 凭据由 `.tmp/run-with-env.mjs` 按变量名注入，不打印/落盘。

## Verification Plan

- `npm run check:boundaries`
- `npm run check:security-patterns`（failed，29 fresh findings 已 triage 登记）
- `npm run check:harness-permission-contract`
- `node scripts/harness/check-audit-coverage.mjs --root .. --strict`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s5-sec-review-risk-acceptance.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-review-risk-acceptance/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-review-risk-acceptance/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s5-sec-review-risk-acceptance`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s5-sec-review-risk-acceptance/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s5-sec-review-risk-acceptance/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s5-sec-review-risk-acceptance/`
- Review File: `.harness/evidence/2026-12-27-ops-s5-sec-review-risk-acceptance/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s5-sec-review-risk-acceptance/plan.md`, `.harness/tasks/2026-12-27-ops-s5-sec-review-risk-acceptance/EXECUTION_QUEUE.md`

## Evidence Required

- `boundaries.log`、`security-patterns.log`、`permission-contract.log`、`audit-coverage.log`、`risk-register.md`、`commands.json`、`summary.md`、`review.md`、`acceptance-matrix.md`、`S5-SEC-010-REVIEW-RISK-ACCEPTANCE.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 维护者正式风险接受签署；安全评审处理 security-pattern 29 fresh findings；真实外部环境/浏览器/双实例/独立评审补齐。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
