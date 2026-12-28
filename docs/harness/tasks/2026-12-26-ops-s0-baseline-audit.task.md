---
title: S0 基线固定与审查准备（PLAN-001～008）任务包
doc_type: Assessment
layer: business/*
status: Archived
updated_at: 2026-12-26
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/S0-BASELINE-AUDIT.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-26-ops-s0-baseline-audit/intake-card.md
---

# Task Packet: 2026-12-26-ops-s0-baseline-audit

## Goal

按路线图 S0 完成 PLAN-001～008 只读审查：固定 Base/Ops 基线、复核 CI/PR/Sonar/Foundation/Overlay、审计 Harness，完成真实浏览器品牌/登录/关键页面验收，输出近期交付盘点、P0/P1/P2 清单与维护者 Gate 输入。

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

- `docs/PROJECT_INHERITANCE.md`
- `docs/README.md`
- `docs/reviews/roadmap-2026-12/S0-BASELINE-AUDIT.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `.harness/tasks/2026-12-26-ops-s0-baseline-audit/intake-card.md`

## Scope

### In

- PLAN-001 固定 Base/Ops SHA/tag/VERSION/分支/工作区/PR/Issue/Foundation 锁定。
- PLAN-002 CI 与质量门禁复核（main/PR、必需检查、绕过/降级、Sonar 分析 SHA 与 Quality Gate）。
- PLAN-003 PR #311/#312 与代码异味/抑制复核。
- PLAN-004 Foundation Release 与 Overlay/shared drift/继承/边界。
- PLAN-005 Harness manifest/STATUS/task doc/evidence/review 审计。
- PLAN-006 真实浏览器 1440×900 与 390×844 验收（品牌、主题、语言、表单错误、键盘焦点、登录/会话/登出），保存截图与结果。
- PLAN-007 近期成果盘点（CMDB Phase 1–4、模块治理、GraphStage、Deploy DAG 等）。
- PLAN-008 输出 P0/P1/P2 清单与维护者 Gate 输入。

### Out

- 修改任何产品代码、API、数据库迁移、权限、菜单、i18n 或 Base 文件。
- 重开 PR #311/#312；恢复 Base 分支保护（归 BASE-M-006）。
- 全量深色主题对比、受限角色完整浏览器矩阵、WinRM 真机验收（登记 gap）。

## Expected Files

### Create

- `docs/reviews/roadmap-2026-12/S0-BASELINE-AUDIT.md`
- `.harness/tasks/2026-12-26-ops-s0-baseline-audit/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-26-ops-s0-baseline-audit.task.md`
- `.harness/evidence/2026-12-26-ops-s0-baseline-audit/{commands.json,summary.md,review.md}`
- `.harness/evidence/2026-12-26-ops-s0-baseline-audit/browser/{result.json,login-1440x900-zh.png,login-390x844-en.png,login-error-1440x900.png,dashboard-1440x900.png,dashboard-390x844.png}`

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

- 只读审查；浏览器验收启动隔离临时 MySQL 库与当前 HEAD 后端、Vite，结束后清理，不打印凭据明文。
- CI/Sonar/PR/分支保护结论以 `gh` 查询输出与报告记录为准；历史证据与本次新证据分开标注。
- S0 报告不把未执行的业务测试声称为已实测。

## Verification Plan

- `npm run check:business-overlay`
- `npm run check:shared-drift`
- `npm run check:inheritance-contract -- --strict`
- `npm run check:boundaries -- --strict`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-26-ops-s0-baseline-audit.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-26-ops-s0-baseline-audit/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-26-ops-s0-baseline-audit/review.md`
- 真实 Chrome 浏览器审计脚本：19/19 checks PASS（证据 `browser/result.json`）。

## Linkage

- Task ID: `2026-12-26-ops-s0-baseline-audit`
- Task Manifest: `.harness/tasks/2026-12-26-ops-s0-baseline-audit/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-26-ops-s0-baseline-audit/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-26-ops-s0-baseline-audit/`
- Review File: `.harness/evidence/2026-12-26-ops-s0-baseline-audit/review.md`
- Plan References: `.harness/tasks/2026-12-26-ops-s0-baseline-audit/plan.md`, `.harness/tasks/2026-12-26-ops-s0-baseline-audit/EXECUTION_QUEUE.md`

## Evidence Required

- `S0-BASELINE-AUDIT.md` 覆盖 PLAN-001～008。
- `commands.json` 记录命令结果；浏览器 `result.json` 与 5 张截图归档。
- `review.md` 含 Machine Readable JSON 与 findings/gaps。
- STATUS/TASK_INDEX 更新。

## Human Gates

- PLAN-008：维护者确认基线报告、P1/P2 清单与进入下一阶段。
- WinRM 真机验收是否继续搁置由维护者确认。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
