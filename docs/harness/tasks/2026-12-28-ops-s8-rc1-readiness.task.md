---
title: S8 RC1-001～012 试点准备与准入材料任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-28
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - foundation-release.lock.json
  - .harness/tasks/2026-12-28-ops-s8-rc1-readiness/intake-card.md
---

# Task Packet: 2026-12-28-ops-s8-rc1-readiness

## Goal

按路线图 S8 产出 RC1-001～012 试点准备与准入材料：范围冻结草案、环境矩阵、文档核对索引、自动化测试总报告、真实环境验收汇总、风险登记、独立评审材料包、候选构建校验值与准入结论（blocked/pending），不伪造独立评审或维护者签署。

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
- `foundation-release.lock.json`
- `.harness/tasks/2026-12-28-ops-s8-rc1-readiness/intake-card.md`

## Scope

### In

- 产出 RC1-001 功能范围冻结草案、RC1-002 环境矩阵、RC1-003～006 文档核对/索引与缺口、RC1-007 测试总报告、RC1-008 真实环境验收汇总、RC1-009 风险登记、RC1-010 独立评审材料包、RC1-011 候选构建清单与校验值、RC1-012 准入结论。
- 只读复用 S0～S7 证据、2026-12-03 live acceptance、现有文档与门禁结果，运行文档静态核对与候选事实/构建校验值归档。
- 显式登记未满足的 RC1 准入条件（S3 搁置、治理 P1、安全模式 29 fresh findings、Base 安装漂移、独立评审缺失、维护者未签署、真实生产规模/环境验证缺口）。

### Out

- 修改产品代码/API/DB/权限/菜单/i18n/共享契约/Base/系统域/锁文件/已发布迁移/历史证据。
- 执行生产部署、生产库操作/备份恢复、对外发布，或伪造独立评审结论/维护者签署/RC1 准入通过。

## Expected Files

### Create

- `.harness/tasks/2026-12-28-ops-s8-rc1-readiness/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-28-ops-s8-rc1-readiness.task.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/{commands.json,summary.md,review.md,acceptance-matrix.md}`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-001-scope-freeze.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-002-environment-matrix.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-003-install-init-docs.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-004-runbook-audit.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-005-security-permission-audit.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-006-upgrade-recovery-audit.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-007-test-summary.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-008-real-env-summary.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-009-known-risks.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-010-independent-review-package.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-011-candidate-build.json`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-011-candidate-facts.log`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/rc1-012-admission-decision.md`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/{rc1-003-006-docs-audit.log,rc1-003-install-config-check.log,rc1-docs-audit.json}`
- `docs/reviews/roadmap-2026-12/S8-RC1-READINESS.md`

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

- 本轮是 RC1 准备度汇总，不改产品代码/Base；证据来自既有 S0～S7 报告、live acceptance、文档静态核对和本地构建产物校验值。
- 历史 live acceptance 基线为 Base v0.19.1，早于当前 `pantheon-base-v0.26.8`；当前候选仅本地 MySQL/Redis + Playwright 验证，不能声明真实环境全量复验。
- `rc1-011-candidate-build.json` 为未提交工作树/非发布 tag 候选草案；最终 RC1 必须从冻结提交/tag 干净构建并由维护者签署。
- `rc1-012-admission-decision.md` 保持 `BLOCKED / NOT APPROVED`，因为 S3 搁置项、S0/S1 P1 治理项、S5 R-01 安全模式门禁失败、独立评审未执行、维护者签署未完成等条件未满足。

## Verification Plan

- `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-28-ops-s8-rc1-readiness/intake-card.md --profile pantheon`
- `node .tmp/s6-rel001-docs-check.mjs`（输出归档 `rc1-003-install-config-check.log`）
- `node .tmp/s8-docs-audit.mjs`（输出 `rc1-docs-audit.json` 与 `rc1-003-006-docs-audit.log`）
- `node .tmp/s8-candidate-facts.mjs`（输出 `rc1-011-candidate-build.json` 与 `rc1-011-candidate-facts.log`）
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-28-ops-s8-rc1-readiness.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-28-ops-s8-rc1-readiness/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-28-ops-s8-rc1-readiness/review.md`
- `node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`
- `node scripts/frontmatter-check.mjs`

## Linkage

- Task ID: `2026-12-28-ops-s8-rc1-readiness`
- Task Manifest: `.harness/tasks/2026-12-28-ops-s8-rc1-readiness/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-28-ops-s8-rc1-readiness/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/`
- Review File: `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/review.md`
- Plan References: `.harness/tasks/2026-12-28-ops-s8-rc1-readiness/plan.md`, `.harness/tasks/2026-12-28-ops-s8-rc1-readiness/EXECUTION_QUEUE.md`

## Evidence Required

- `commands.json`、`summary.md`、`review.md`、`acceptance-matrix.md`、RC1-001～012 材料、文档核对日志、候选构建 JSON/日志、`docs/reviews/roadmap-2026-12/S8-RC1-READINESS.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 维护者确认 RC1 范围冻结与环境矩阵（S3 搁置项/ WinRM/CMDB-018 决策）。
- 安全评审处理 S5 R-01 并完成风险接受签署（R-08）。
- 关闭或书面接受 S0/S1 P1 治理项；Base-first 修复 S6 F1 并同步 foundation release。
- 指定独立评审人执行 RC1-010；从冻结提交干净构建最终 RC1 候选；维护者完成 RC1-012 签署。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
