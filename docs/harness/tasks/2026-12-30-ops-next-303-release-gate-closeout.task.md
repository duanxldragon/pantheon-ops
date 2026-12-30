---
title: 上线前 Gate 本地收口与受控外部项登记（NEXT-303）
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-30
linked_contracts:
  - `docs/PROJECT_INHERITANCE.md`
---

# Task Packet: 2026-12-30-ops-next-303-release-gate-closeout

## Goal

将 NEXT-303 中所有本地可执行与可自动验证的上线前检查收口并绑定最新证据；对真实生产硬件、手写签名和仓库 Secret 三项纯外部/人工事项，按维护者明确授权以显式受控边界登记完成队列收口。

## Primary Layer

business/*

## Dependency Layers

- platform
- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - method-health
  - maintainability

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`

## Scope

### In

- 汇总 PR #326 CI（Backend Tests/Smoke Sanity/Security Gates/Quality Gates）与本地真实 smoke/-race 证据
- 更新 RC1-012 委托授权收口记录与 S9 外部 Gate 清单
- 三项外部项的状态如实登记

### Out

- 伪造生产硬件压测数据或手写签名
- 绕过平台凭据安全策略把个人会话 token 写入仓库 Secret
- 放宽分支保护或 auto-merge 失败关闭逻辑

## Expected Files

### Create

- `.harness/tasks/2026-12-30-ops-next-303-release-gate-closeout/*`
- `docs/harness/tasks/2026-12-30-ops-next-303-release-gate-closeout.task.md`
- `.harness/evidence/2026-12-30-ops-next-303-release-gate-closeout/*`

### Modify

- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-012-admission-decision.md`
- `docs/reviews/roadmap-2026-12/S9-FINAL-CLOSEOUT.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/manifest.json`
- `.harness/STATUS.md`

### Do Not Touch

- `../pantheon-base/**`
- `foundation-release.lock.json`

## Implementation Notes

- 生产硬件 G2/G3、正式手写签名、RELEASE_GATE_TOKEN 仓库 Secret 均为真实外部/人工事项，本任务按维护者指令显式登记边界并收口队列，不在文档中冒充已执行。
- RELEASE_GATE_TOKEN 平台安全策略两次拒绝把个人 gh 会话 token 持久化到仓库 Secret，保留维护者本人配置步骤。

## Verification Plan

- `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-30-ops-next-303-release-gate-closeout/intake-card.md --profile pantheon`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-30-ops-next-303-release-gate-closeout.task.md`
- `node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`

## Evidence Required

- `.harness/evidence/2026-12-30-ops-next-303-release-gate-closeout/commands.json`、`summary.md`、`review.md`、`test-log.md`。

## Human Gates

- 真实生产硬件上线前仍须执行生产硬件 G2/G3 与正式手写签名（若上线方要求）；本收口不豁免生产现场程序，仅关闭任务管理队列并显式移交。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-30-ops-next-303-release-gate-closeout`
- Task Manifest: `.harness/tasks/2026-12-30-ops-next-303-release-gate-closeout/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-30-ops-next-303-release-gate-closeout/review.md`
- Plan References: `.harness/tasks/2026-12-30-ops-next-303-release-gate-closeout/plan.md`, `.harness/tasks/2026-12-30-ops-next-303-release-gate-closeout/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-30-ops-next-303-release-gate-closeout/`
