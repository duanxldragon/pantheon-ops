# Task Packet: 2026-12-16-ops-design-system-phase8

Design System Phase 8 Ops final acceptance, inheritance closure and Phase 6 removal.

## Goal

Complete Design System Phase 8 sequentially: remove the Phase 6 Figma/Pencil task (DS-05 REMOVED), verify final Ops UI/responsive evidence and inheritance closure, and finalize the acceptance matrix, report, task bookkeeping and independent review.

## Primary Layer

business/*

## Dependency Layers

- `business/*`：Ops Phase 7 页面整改与实景证据闭环。
- `platform`：Base Design System 1.0 验收文档、Token/组件原语与 v0.25.0 Foundation Release 绑定。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Owner Layer: business/*
- Coverage Dimensions:
  - behaviour
  - maintainability
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `foundation-release.lock.json`
- `business-overlay.json`

## Scope

### In

- P8-01 最终验收矩阵（DS-01 ~ DS-06、Phase 0 ~ 8），与 Base `FINAL_ACCEPTANCE.md` 对齐。
- P8-02 复核 Phase 7 48 张实景截图与 manifest（文件齐全、0 横向溢出、0 console error、无重复）。
- P8-03 汇总 Base/Ops Token、对比度、可访问性、UI quality 与结构门禁结果。
- P8-04 产出 Phase 8 总结、验收矩阵，同步 Ops STATUS/TASK_INDEX，并联动 Base 最终验收/完成报告。
- P8-05 复核 Ops 继承闭环：lock/v0.25.0、shared-drift、overlay、overlay 测试、inheritance contract、既有 WIP 保护。
- P8-06 按维护者 2026-12-16 指令删除原 Phase 6 Figma/Pencil 任务（DS-05 REMOVED，不保留任务行与恢复清单）。

### Out

- 产品源码、后端、API、迁移、权限、菜单、i18n、审计、依赖或构建流程变更。
- 创建 Figma/Pencil 资产。
- 新 Foundation Release（文档验收阶段不修改共享运行时源码）。
- 提交或修改既有 Ops WIP（`opsinit/`、两条 overlay 注册表改动、`docs/design-system/`）。

## Expected Files

### Create

- `.harness/tasks/2026-12-16-ops-design-system-phase8/manifest.json`
- `docs/harness/tasks/2026-12-16-ops-design-system-phase8.task.md`
- `.harness/evidence/2026-12-16-ops-design-system-phase8/summary.md`
- `.harness/evidence/2026-12-16-ops-design-system-phase8/commands.json`
- `.harness/evidence/2026-12-16-ops-design-system-phase8/acceptance-matrix.md`
- `.harness/evidence/2026-12-16-ops-design-system-phase8/review.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `.business-overlay-report.json`

### Do Not Touch

- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `frontend/src/modules/businessOverlay.ts`
- `frontend/src/modules/business/opsinit/`
- `docs/design-system/`
- `frontend/src/**`
- `backend/**`

## Implementation Notes

- Phase 6 已按维护者指令删除：Figma 需付费会员；Pencil 禁用避免 token 消耗；DS-05 不再作为 DEFERRED 或恢复任务。
- Phase 8 为文档/验收阶段，不修改 Ops 产品源码；历史 Phase 7 证据只读引用。
- Ops WIP 保持原样且不纳入提交。

## Verification Plan

- Ops：`npm run check:shared-drift`、`check:business-overlay`、`test:business-overlay`、`check:inheritance-contract`、`check:ui-quality-gate`、`check:structure`。
- Base：`tokens:check`、`check:design-tokens`、`check:contrast`、`check:ui-contract`、`check:shell-visual-contract`、`check:ui-quality-gate`、定向设计体系单测、`check:docs-frontmatter`、`check:task-packet`。
- Phase 8 证据：48 张 Phase 7 截图 + manifest 核验；任务包/状态/overlay report 一致性。

### Acceptance Criteria

- A1 DS-01 ~ DS-04、DS-06 PASS；DS-05/Phase 6 REMOVED 且无剩余任务/恢复清单。
- A2 Phase 7 48 张证据复核通过并只读引用。
- A3 Base/Ops Token、对比度、UI quality、结构门禁通过。
- A4 Ops 继承闭环与 WIP 保护通过。
- A5 Ops Phase 8 文档、任务索引、overlay report 与独立评审完成。

## Linkage

- Task ID: 2026-12-16-ops-design-system-phase8
- Task Manifest: `.harness/tasks/2026-12-16-ops-design-system-phase8/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `docs/PROJECT_INHERITANCE.md`
- Evidence Directory: `.harness/evidence/2026-12-16-ops-design-system-phase8/`
- Review File: `.harness/evidence/2026-12-16-ops-design-system-phase8/review.md`

## Evidence Required

- P8-01 ~ P8-06 验收矩阵、命令证据与 Phase 7 截图核验摘要。
- Base/Ops 门禁结果与继承闭环证据。
- 独立只读评审结论。

## Human Gates

- Maintainer instruction 2026-12-16: remove Phase 6 Figma/Pencil task and sequentially complete Phase 8.

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX/overlay report refreshed
