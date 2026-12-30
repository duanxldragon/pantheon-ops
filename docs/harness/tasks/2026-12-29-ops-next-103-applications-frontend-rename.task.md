---
title: Applications 前端模块与 Overlay 重命名
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md
---

# Task Packet: 2026-12-29-ops-next-103-applications-frontend-rename

## Goal

完成前端业务模块目录和导出身份迁移，使模块注册使用 `ApplicationsModule`，同时保留旧页面路径和权限合同。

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
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`
- `.harness/tasks/2026-12-29-ops-next-103-applications-frontend-rename/intake-card.md`

## Scope

### In

- `frontend/src/modules/business/service/**` → `frontend/src/modules/business/applications/**`
- 聚合注册、Overlay 组件路径、前端模块导出。

### Out

- 不修改 Base、后端、权限 key、API group、数据库或模块治理 ID。

## Expected Files

### Create

- `frontend/src/modules/business/applications/**`

### Modify

- `frontend/src/modules/business/index.ts`
- `frontend/src/modules/businessOverlay.ts`
- `business-overlay.json`
- `frontend/tests/**` 中受影响路径引用

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- 这是模块身份重命名，不改变页面视觉布局或交互状态。
- 旧 `/business/service-catalog/**` 路径、`business:service:*` 权限和 `business.service` i18n namespace 保持兼容。

## Verification Plan

- `npm run check:business-overlay`
- `npm run test:business-ui-contract`
- `npm run check:ui-quality-gate`

## Evidence Required

- Overlay 检查、UI 合同检查和视觉门禁日志；若无浏览器渲染环境，记录原因与未验证状态。

## Human Gates

- 前端模块注册和旧路径兼容性复核。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-29-ops-next-103-applications-frontend-rename`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-103-applications-frontend-rename/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-29-ops-next-103-applications-frontend-rename/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-next-103-applications-frontend-rename/plan.md`, `.harness/tasks/2026-12-29-ops-next-103-applications-frontend-rename/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-103-applications-frontend-rename/`
