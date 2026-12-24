---
title: P0-1/P0-2 Ops 模块治理仓库基线与真实模块资产清单（只读）
doc_type: Assessment
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
---

# Task Packet: 2026-12-22-ops-mg-p0-baseline-inventory

## Goal

确认 Ops 实际工作区、分支、commit、Foundation 锁定基线、overlay 所有权与质量门禁现状，并从代码而非目录名建立 backend/frontend/迁移/权限/菜单/后台任务/测试的真实模块资产清单，区分用户可启停模块与内部支撑目录。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base 锁定快照、overlay 与质量门禁只读核对。
- `business/*`：`backend/modules/business/*` 与 `frontend/src/modules/business/*` 只读盘点。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - architecture-fitness
  - behaviour
  - method-health

## Contract Anchors

- `docs/reviews/pantheon-ops-module-governance-taskbook.md`
- `docs/PROJECT_INHERITANCE.md`
- `foundation-release.lock.json`
- `business-overlay.json`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/capability/capability.go`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- P0-1：确认工作区/分支/HEAD/工作区状态、Base 锁定 release/commit、Base sibling HEAD（仅参考）、继承文件所有权、overlay 声明的业务路径/迁移/前端注册表/生成文件、变更应落 Ops 还是 Base、当前质量门禁及实际执行状态。
- P0-2：从代码建立全部 business 目录与前端页面的模块资产清单（入口/路由/前端/权限/菜单/迁移/后台任务/提供与依赖能力/disable_safe/open_questions），分开列出内部支撑目录与用户可启停候选模块。
- 只读审查证据：命令输出摘要与代码路径/符号引用。

### Out

- 修改任何业务代码、迁移、overlay 生成文件或 Base 文件。
- 用 Base main 代替 `foundation-release.lock.json` 锁定基线。
- 把目录名直接等同于可启停模块。
- 在 P0-2 得出最终依赖/启停结论（留给 P0-3、P0-4/P0-5 与 ADR）。

## Expected Files

### Create

- `docs/architecture/module-governance/repository-baseline.md`
- `docs/architecture/module-governance/module-inventory.md`
- `.harness/tasks/2026-12-22-ops-mg-p0-baseline-inventory/intake-card.md`
- `.harness/evidence/2026-12-22-ops-mg-p0-baseline-inventory/{summary.md,commands.json,review.md}`

### Modify

- 无（只读盘点，不改产品代码与既有文档）

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/**` 与 `frontend/src/modules/business/**` 业务实现
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `docs/reviews/pantheon-ops-module-governance-taskbook.md`（只读输入）
- 历史归档 evidence
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 严格只读；先核对真实工作区与锁定基线，再逐目录取证；不把任务书示例当结论。
- 清单字段按任务书 P0-2 建议字段：module_id、display_name、source_path、owner、entrypoint、routes、frontend、permissions、menus、migrations、background_tasks、provides、required_dependencies、optional_dependencies、external_dependencies、disable_safe、open_questions。
- 生成文件与 Base-owned 文件必须与 Ops 自有文件区分，避免后续误改。

## Verification Plan

- `git status --short --branch && git rev-parse HEAD && git branch --show-current`
- `cat foundation-release.lock.json && cat VERSION` 与 `business-overlay.json` 解析核对
- `node scripts/business-overlay/check-business-overlay.mjs`
- rg / codegraph 只读取证 `backend/modules/business` 与 `frontend/src/modules/business`
- Harness 门禁：`check-task-packet`、`check-evidence --strict`、`check-review --strict`、`render-task-index --check`

## Linkage

- Task ID: `2026-12-22-ops-mg-p0-baseline-inventory`
- Task Manifest: `.harness/tasks/2026-12-22-ops-mg-p0-baseline-inventory/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-mg-p0-baseline-inventory/`
- Review File: `.harness/evidence/2026-12-22-ops-mg-p0-baseline-inventory/review.md`

## Evidence Required

- `summary.md`：盘点结论、模块清单摘要、未确认项。
- `commands.json`：实际命令与结果摘要。
- `review.md`：独立只读评审与 machine-readable JSON。

## Human Gates

- P0 只读阶段；开工前产出准入卡并通过 `npm run check:intake`（Open Questions: none）。
- P0 全部产出经维护者审查通过后才可启动 P1 代码改造。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
