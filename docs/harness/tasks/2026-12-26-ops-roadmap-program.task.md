---
title: Pantheon 路线图执行总任务（S0–S8 + BASE-M）
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-26
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-26-ops-roadmap-program/intake-card.md
---

# Task Packet: 2026-12-26-ops-roadmap-program

## Goal

将工作区路线图 `Pantheon-Base-Ops-总体任务规划与完整执行路线图.md` 的 S0–S8 与 BASE-M 全部任务 ID 纳入可追踪执行计划；当前完成 S0/S1 只读审查与 backlog 映射；维护者确认后按顺序为每个后续任务建立独立 harness 任务包并实施、验收、留证。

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
- `.harness/tasks/2026-12-26-ops-roadmap-program/intake-card.md`

## Scope

### In

- 建立全量 S0–S8 + BASE-M 任务 ID 的优先级、依赖、状态映射与执行顺序。
- 完成第一轮 S0/S1 只读审查策划、收尾与证据归档。
- 维护总计划/执行队列，监督后续阶段逐项建包、真实验收与独立评审。

### Out

- 本总任务不直接改产品代码、API、数据库、权限、菜单或 i18n；后续实现由独立任务包执行。
- 不重写 GraphStage、Deploy DAG 或既有工作流；不拆微服务；不复制 Base 私有实现；不降低 CI/Sonar 门禁。
- 不在 ops 仓修改 pantheon-base 文件。

## Expected Files

### Create

- `docs/reviews/roadmap-2026-12/S0-BASELINE-AUDIT.md`
- `docs/reviews/roadmap-2026-12/S1-ARCHITECTURE-AUDIT.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`
- `.harness/tasks/2026-12-26-ops-roadmap-program/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-26-ops-roadmap-program.task.md`
- `.harness/evidence/2026-12-26-ops-roadmap-program/summary.md`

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

- 规划状态词映射到 harness 允许状态：planned/in-progress/completed/abandoned；不得批量修改历史任务状态。
- 每个实现任务启动前创建独立任务包（manifest + plan + intake-card + task doc + evidence/review），共享 API/数据模型变更串行审查。
- Base 维护任务在 `pantheon-base` 分支与 PR 独立执行；BASE-M-006 包含恢复 Base main 分支保护。
- 不声称未执行的验收；未验证能力登记显式 gap 与风险接受人。

## Verification Plan

- `npm run check:intake -- --card .harness/tasks/2026-12-26-ops-roadmap-program/intake-card.md --profile pantheon`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-26-ops-roadmap-program.task.md`
- `node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`

## Linkage

- Task ID: `2026-12-26-ops-roadmap-program`
- Task Manifest: `.harness/tasks/2026-12-26-ops-roadmap-program/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-26-ops-roadmap-program/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-26-ops-roadmap-program/`
- Review File: `none`
- Plan References: `.harness/tasks/2026-12-26-ops-roadmap-program/plan.md`, `.harness/tasks/2026-12-26-ops-roadmap-program/EXECUTION_QUEUE.md`

## Evidence Required

- `ROADMAP-BACKLOG.md` 覆盖全部路线图任务 ID（PLAN/ARCH/CMDB/FLOW/MOD/SEC/REL/UX/RC1/BASE-M）。
- S0/S1 子任务证据目录、报告、截图与评审记录。
- `.harness/STATUS.md` 当前工作与计数更新；`TASK_INDEX.md` 重新生成。
- 后续实现任务各自独立证据（本总任务不替代）。

## Human Gates

- 维护者确认 S0/S1 基线报告与 P1/P2 清单后进入 S2。
- ARCH-F-01/02 必须修复或书面接受；ARCH-F-03/F-04 例外或能力化由维护者确认。
- Windows WinRM 真机验收是否继续搁置由维护者确认。
- Base main 分支保护恢复由 BASE-M-006 在 Base 仓执行（跨仓需维护者确认）。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [ ] Review completed
- [ ] S2 起后续任务已按维护者批准顺序完成
