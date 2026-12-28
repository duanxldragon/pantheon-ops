---
title: RC1-R10 文档缺口收口与空环境安装演练任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-28
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/operations/RC1_TROUBLESHOOTING_RUNBOOK.md
  - docs/operations/RC1_SECURITY_MANUAL.md
  - docs/runbooks/INSTALL_FAILURE_RECOVERY_CHECKLIST.md
  - .harness/tasks/2026-12-28-ops-rc1-docs-and-empty-env-install/intake-card.md
---

# Task Packet: 2026-12-28-ops-rc1-docs-and-empty-env-install

## Goal

补齐 RC1-R10 文档缺口：产出集中运维排障手册、权限与安全手册、安装/失败恢复清单，并在隔离临时空库以 `PANTHEON_ENV=production` 完成空环境安装演练（失败路径 + 迁移/seed/健康/管理员登录），归档脱敏证据。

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
- `docs/operations/RC1_TROUBLESHOOTING_RUNBOOK.md`
- `docs/operations/RC1_SECURITY_MANUAL.md`
- `docs/runbooks/INSTALL_FAILURE_RECOVERY_CHECKLIST.md`
- `.harness/tasks/2026-12-28-ops-rc1-docs-and-empty-env-install/intake-card.md`

## Scope

### In

- 新增集中运维排障手册、权限与安全手册、安装与失败恢复清单。
- 隔离临时空库 production 安装演练并归档脱敏证据。
- 更新 RC1-R10 状态记录。

### Out

- 修改产品代码/API/DB/权限/i18n/Base；生产环境操作。

## Expected Files

### Create

- `docs/operations/RC1_TROUBLESHOOTING_RUNBOOK.md`
- `docs/operations/RC1_SECURITY_MANUAL.md`
- `docs/runbooks/INSTALL_FAILURE_RECOVERY_CHECKLIST.md`
- `.harness/tasks/2026-12-28-ops-rc1-docs-and-empty-env-install/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-28-ops-rc1-docs-and-empty-env-install.task.md`
- `.harness/evidence/2026-12-28-ops-rc1-docs-and-empty-env-install/{install-result.json,empty-env-install.log,commands.json,summary.md,review.md}`

### Modify

- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-009-known-risks.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-012-admission-decision.md`
- `docs/reviews/roadmap-2026-12/S8-RC1-READINESS.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移文件
- 历史归档 evidence

## Implementation Notes

- 演练仅在隔离临时空库 `pantheon_rc1_empty_*` 进行并 DROP；凭据从 `.env.local` 读取并脱敏。
- 生产缺 Redis / 缺安全 secret 必须真实失败。

## Verification Plan

- `node .tmp/rc1-empty-install.mjs`
- `node scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-28-ops-rc1-docs-and-empty-env-install.task.md`
- `node scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-28-ops-rc1-docs-and-empty-env-install/commands.json`
- `node scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-28-ops-rc1-docs-and-empty-env-install/review.md`

## Linkage

- Task ID: `2026-12-28-ops-rc1-docs-and-empty-env-install`
- Task Manifest: `.harness/tasks/2026-12-28-ops-rc1-docs-and-empty-env-install/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-28-ops-rc1-docs-and-empty-env-install/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-28-ops-rc1-docs-and-empty-env-install/`
- Review File: `.harness/evidence/2026-12-28-ops-rc1-docs-and-empty-env-install/review.md`
- Plan References: `.harness/tasks/2026-12-28-ops-rc1-docs-and-empty-env-install/plan.md`, `.harness/tasks/2026-12-28-ops-rc1-docs-and-empty-env-install/EXECUTION_QUEUE.md`

## Evidence Required

- `install-result.json`、`empty-env-install.log`、`commands.json`、`summary.md`、`review.md`。

## Human Gates

- 无中途 Gate。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
