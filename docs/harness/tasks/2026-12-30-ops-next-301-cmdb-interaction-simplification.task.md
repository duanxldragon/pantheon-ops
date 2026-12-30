---
title: CMDB 主机列表与详情工作台交互减法收束（NEXT-301）
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - .harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md
---

# Task Packet: 2026-12-30-ops-next-301-cmdb-interaction-simplification

## Goal

在不新增后端功能、不改 API/权限/数据库/i18n 的前提下，减少 CMDB 主机列表页行操作与批量操作按钮密度，统一“主机详情 → 运维工作台”的采集入口，并保持既有 smoke 选择器与受限角色按钮隐藏逻辑。

## Primary Layer

business/*

## Dependency Layers

- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - maintainability
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`

## Scope

### In

- 主机列表行操作列复用 `SystemRowActions`：行内只保留“详情”，编辑/采集配置/删除收进行尾“操作”更多菜单。
- 主机列表批量标签/批量删除收进批量“操作”菜单，批量命令/批量巡检保持行内可见。
- 主机详情页“采集配置”入口统一收进“运维工作台”卡片。
- 同步 `BUSINESS_CMDB_MODULE_DESIGN.md` 交互说明、队列、STATUS 与 evidence。

### Out

- 不修改 CMDB 后端 API、权限码、菜单、数据库迁移、i18n key 集合与 DataScope。
- 不新增 CMDB 功能；不破坏既有 smoke 选择器与受限角色按钮隐藏逻辑。
- 不修改 Base 共享文件，不触碰 `k8s/service`。

## Expected Files

### Create

- `.harness/tasks/2026-12-30-ops-next-301-cmdb-interaction-simplification/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-30-ops-next-301-cmdb-interaction-simplification.task.md`
- `.harness/evidence/2026-12-30-ops-next-301-cmdb-interaction-simplification/{summary.md,review.md,test-log.md}`

### Modify

- `frontend/src/modules/business/cmdb/host/CmdbHostList.tsx`
- `frontend/src/modules/business/cmdb/host/CmdbHostDetail.tsx`
- `frontend/src/modules/business/cmdb/host/CmdbHostWorkbench.tsx`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`
- `.harness/STATUS.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- `SystemRowActions` 复用现有权限隐藏（`hidden`）与确认弹窗；行内 1 个动作超过时自动进入操作更多菜单。
- 批量菜单与行操作菜单均使用既有五语言 `common.actions` 文案，不新增 i18n key。
- 工作台“采集配置”按钮仅在 `canCollect && host.os === 'linux'` 时显示，与旧页头条件一致；工作台整体仍按 `canAnyAction || canHistory` 决定是否渲染。

## Verification Plan

- `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-30-ops-next-301-cmdb-interaction-simplification/intake-card.md --profile pantheon`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs docs/harness/tasks/2026-12-30-ops-next-301-cmdb-interaction-simplification.task.md`
- `node scripts/run-frontend-typecheck.mjs`
- `node frontend/scripts/check-ui-contract.mjs`
- `node scripts/check-business-ui-contract.mjs`
- `npm run verify:slice -- --infra local --scope cmdb`（含 Playwright CMDB smoke；在全部代码任务完成后统一执行）

## Evidence Required

- 前端 type-check、UI contract、search-toolbar、frontend architecture 门禁结果。
- `verify:slice --scope cmdb` 与 Playwright CMDB smoke 日志、1440/390 Light/Dark 截图对比；未执行前显式标记待统一 smoke 阶段。

## Human Gates

- 维护者最终视觉/功能验收（1440/390 Light/Dark 截图）。
- 若最终统一 smoke/E2E 因环境不可达失败，按缺口登记，不伪造通过。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Smoke/E2E and screenshot comparison completed at unified end stage
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-30-ops-next-301-cmdb-interaction-simplification`
- Task Manifest: `.harness/tasks/2026-12-30-ops-next-301-cmdb-interaction-simplification/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-30-ops-next-301-cmdb-interaction-simplification/review.md`
- Plan References: `.harness/tasks/2026-12-30-ops-next-301-cmdb-interaction-simplification/plan.md`, `.harness/tasks/2026-12-30-ops-next-301-cmdb-interaction-simplification/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-30-ops-next-301-cmdb-interaction-simplification/`
