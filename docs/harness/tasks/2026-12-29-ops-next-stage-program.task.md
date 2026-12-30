---
title: Pantheon Ops 下一阶段执行总任务（N0–N3）
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/S9-FINAL-CLOSEOUT.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-29-ops-next-stage-program/intake-card.md
---

# Task Packet: 2026-12-29-ops-next-stage-program

## Goal

在 S0–S8 与 BASE-M 主线收口基础上，以可追踪的 Harness 任务包形式管理 `pantheon-ops` 下一阶段 N0–N3 全部任务（`NEXT-001`～`NEXT-303`）：先完成残余收口和 RC1 候选治理；再按实施任务书将 Service 业务模块规范化为 Applications/应用管理，完成后端、前端、治理/集成 ID、导航 IA 与跨模块回归；随后清理残余架构/文档债务、做 CMDB 交互减法并跟踪上线前外部 Gate。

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
- `docs/reviews/roadmap-2026-12/S9-FINAL-CLOSEOUT.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`
- `docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/intake-card.md`

## Scope

### In

- 管理 N0（基线落盘）、N1（Applications/应用管理模块身份、治理/集成 ID、导航 IA 与关联回归）、N2（`ARCH-F-03/04/05/07/10`）、N3（CMDB 减法、warning triage、上线前外部 Gate）的执行顺序与依赖。
- 明确每个子任务开工前独立建包、纯重命名与功能变更拆分 PR、以及不误伤 `k8s/service/` 的保护规则。

### Out

- 本总任务不直接修改产品代码、API、数据库、权限、菜单或 i18n。
- 不扩展 K8s/ArgoCD 新功能；不在 CMDB 新增后端功能；不在 Ops 修改 Base 锁定共享文件。

## Expected Files

### Create

- `.harness/tasks/2026-12-29-ops-next-stage-program/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-29-ops-next-stage-program.task.md`

### Modify

- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移文件
- 历史归档 evidence
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- 每个子任务开工前创建独立 `.harness/tasks/<task-id>/` 与 `docs/harness/tasks/<task-id>.task.md`，并先运行 `check-intake-card.mjs`。
- `NEXT-102`（纯重命名）与 `NEXT-103`（新字段 + 迁移 `000063`）必须分 PR 执行。
- 原 `service` 模块的 i18n 资源位于 `frontend/src/i18n/resources/business/*.ts` 与 `frontend/src/modules/business/v12locales/*.json`。
- 完整规格与每个任务的具体代码路径/测试要求见工作区 `docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`。

## Verification Plan

- `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-29-ops-next-stage-program/intake-card.md --profile pantheon`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-29-ops-next-stage-program.task.md`
- `node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`

## Linkage

- Task ID: `2026-12-29-ops-next-stage-program`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-stage-program/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-29-ops-next-stage-program/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-stage-program/`
- Review File: `none`
- Plan References: `.harness/tasks/2026-12-29-ops-next-stage-program/plan.md`, `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`, `docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`

## Evidence Required

- 各子任务独立的 `.harness/evidence/<subtask-id>/` 目录、日志、截图与评审记录。
- `NEXT-001` 补充 `AlertCenter` F7 独立截图；`NEXT-104` 与 `NEXT-301` 补充 Light/Dark 1440/390 截图。

## Human Gates

- `NEXT-101` 完成后、启动 `NEXT-102` 前：维护者确认最终模块命名（推荐 `middleware` /「数据库与中间件」）与物理表/旧路由/权限码兼容策略。
- `NEXT-001` 完成后：维护者视觉确认 `AlertCenter` F7 截图。
- `NEXT-303`：生产硬件规模压测、`RC1-012` 正式人工签署与 `RELEASE_GATE_TOKEN` Secret 配置。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- Verification evidence: `.harness/evidence/2026-12-29-ops-next-stage-program/`
- Review scope: this task-package/queue deliverable
- [x] N0–N3 child tasks remain explicitly queued as separate execution tasks; they are not falsely marked completed by this planning task
