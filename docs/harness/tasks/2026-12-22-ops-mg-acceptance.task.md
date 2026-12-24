---
title: 模块化治理同候选验收矩阵、独立评审与收口
doc_type: Acceptance
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-12-22-ops-mg-acceptance

## Goal

在选定同候选上执行任务书 §11 测试计划与 §14 最终验收标准，产出验收矩阵、独立只读评审与残留 gap 清单，刷新 STATUS/TASK_INDEX 并提交维护者终验。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base 质量门禁、overlay/继承契约、设计系统。
- `business/*`：全部模块治理实现子任务的集成验收。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - maintainability
  - runtime-quality
  - method-health

## Contract Anchors

- `docs/reviews/pantheon-ops-module-governance-taskbook.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `DESIGN.md`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- 同候选验收矩阵覆盖任务书 §11.1 单元测试、§11.2 后端集成测试场景表、§11.3 生命周期测试、§11.4 前端测试、§11.5 质量门禁与 §14 架构/模块治理/业务解耦/生命周期/平台集成/工程质量标准。
- 执行并报告真实命令：`npm run test:business-overlay`、`npm run check:business-overlay`、`npm run check:shared-design-contract`、`go list -buildvcs=false -mod=readonly -deps -test ./...`、Go 单元/集成测试、目标环境 CGO `-race`、前端 lint/type-check/build、相关 Playwright smoke、SonarCloud/CI 质量门禁（命令名以当前 package.json/Makefile/CI workflow 为准，差异先报告）。
- 独立只读评审（无未解决 P0/P1），登记残留 gap 与未执行项，刷新 `.harness/STATUS.md`、`TASK_INDEX.md` 与父任务 summary。

### Out

- 修改未授权范围或跳过失败门禁。
- 声称未执行测试已通过。
- 在生产环境执行验收或清理。

## Expected Files

### Create

- `.harness/evidence/2026-12-22-ops-mg-acceptance/{summary.md,commands.json,review.md,acceptance-matrix.md}`
- `.harness/tasks/2026-12-22-ops-mg-acceptance/intake-card.md`
- `.harness/evidence/2026-12-22-ops-module-governance/{summary.md,commands.json,review.md,acceptance-matrix.md}`
- `docs/reviews/module-governance/FINAL-ACCEPTANCE.md`（或 P0 约定路径）

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `docs/reviews/pantheon-ops-module-governance-taskbook.md`（只读输入）
- 历史归档 evidence
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 按真实命令执行并如实记录；不伪造通过；对失败定位修复或登记显式 gap。
- 验收矩阵逐项对应任务书 §14 六组标准与 §11 场景表。
- 同候选身份（commit + 工作树状态）记录在 summary/acceptance-matrix 中。

## Verification Plan

- `npm run check:intake -- --card .harness/tasks/2026-12-22-ops-mg-acceptance/intake-card.md --profile pantheon`
- `npm run test:business-overlay && npm run check:business-overlay && npm run check:shared-design-contract`
- `cd backend && go list -buildvcs=false -mod=readonly -deps -test ./... && go build ./...`
- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./...`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- 相关 Playwright smoke 套件（按改动范围选择）
- Harness：`check-task-packet`、`check-evidence --strict`、`check-review --strict`、`render-task-index --check`

## Linkage

- Task ID: `2026-12-22-ops-mg-acceptance`
- Task Manifest: `.harness/tasks/2026-12-22-ops-mg-acceptance/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-mg-acceptance/`
- Review File: `.harness/evidence/2026-12-22-ops-mg-acceptance/review.md`

## Evidence Required

- `acceptance-matrix.md`：任务书 §14 逐项结论与 §11 场景结果。
- `summary.md`：同候选身份、命令与结果、残留 gap、维护者验收。
- `commands.json`：实际命令与退出码。
- `review.md`：独立只读评审与 machine-readable JSON。

## Human Gates

- 全部实现子任务完成；开工前准入卡 Open Questions: none 通过 `check:intake`。
- 最终同候选视觉/功能验收与残留 gap 由维护者确认。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
