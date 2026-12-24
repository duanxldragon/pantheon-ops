---
title: P1-6/P1-7 Ops 业务设置入口：模块管理、模块集成、模块诊断与权限菜单审计
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - DESIGN.md
---

# Task Packet: 2026-12-22-ops-mg-p1-settings-entry

## Goal

在 Ops Business Overlay 建设“运维平台设置”业务入口，展示模块期望/运行状态、模块集成与诊断，复用 Base IAM/RBAC/Casbin/菜单/审计，实现权限隔离、403 反例与全写操作审计。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base IAM/RBAC/Casbin、菜单、审计、requestlimits、permissionroutes、Design System/i18n。
- `business/*`：模块治理模型/状态/集成配置与 Ops 业务设置入口页面。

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
- `DESIGN.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- P1-6 Ops 业务设置入口（归属 Ops Business Overlay，不复制 Base System Settings）：模块管理（名称/描述/分类/期望状态/运行状态/是否需重启/依赖状态/启停操作/停用影响说明）、模块集成（名称/提供方/使用方/能力/开关/依赖校验/关闭影响）、模块诊断（启动失败原因/依赖缺失/配置版本/上次成功启动时间/后台任务必要信息，不暴露敏感参数）、平台业务配置（仅展示 Ops 全局业务配置入口/链接，模块特有配置归各模块页面，密钥凭据走安全配置页面）。
- 交互要求：停用二次确认并说明不删除数据；启用展示依赖检查结果；保存后明确是否需重启；active 与 enabled 清晰区分；失败状态不显示绿色启用；不可停用内部支撑不显示开关；必需依赖不满足禁用并说明原因；页面权限与动作权限分开；全部写操作记录审计。
- P1-7 权限/菜单/审计：复用 Base IAM/RBAC/Casbin/菜单/审计；按现有命名规范定义查看模块治理、修改模块启停、修改模块集成、查看模块诊断权限；菜单仅授权管理员可见；API 独立动作授权（非仅前端隐藏）；记录变更前后状态/操作人/时间/结果/失败原因且不含敏感值；按 P0/ADR 确认作用域，不把实例级启停错设计成普通租户配置。
- 后端治理 API（查询状态/保存 desired/启停/集成开关/诊断）+ 权限路由/requestlimits/审计 + 前端页面/组件/五语言 i18n/fallback/权限隐藏 + 单测与真实后端 Playwright smoke（含 403 反例与 1440/390 渲染证据）。

### Out

- 复制 Base `/system/setting` 为第二套系统设置中心。
- 在设置页堆积所有模块业务参数。
- 仅隐藏前端菜单而不保护 API。
- 运行时动态卸载/热生效。
- 修改 Base 或复制 Base IAM/审计/菜单实现。

## Expected Files

### Create

- `backend/modules/business/<governance-path>/`（治理 API handler/permission routes/审计接入，路径以 P0/ADR 为准）
- `frontend/src/modules/business/<settings-entry-path>/`（模块管理/模块集成/模块诊断/平台业务配置页面与弹窗，路径以 P0/ADR 为准）
- `frontend/tests/unit/business/<settings-entry-path>/*.test.ts`
- `docs/reviews/module-governance/MODULE-GOVERNANCE-SETTINGS-DESIGN.md`（或 P0 约定路径）
- `.harness/tasks/2026-12-22-ops-mg-p1-settings-entry/intake-card.md`
- `.harness/evidence/2026-12-22-ops-mg-p1-settings-entry/{summary.md,commands.json,review.md,ui/*.png}`

### Modify

- `backend/modules/business/<governance-path>/{permission_routes.go,request_limits.go,module.go}`（权限/菜单/seed 接线，以 P0 路径为准）
- `frontend/src/modules/business/index.ts`、模块 locales 五语言 JSON、`frontend/src/i18n/resources/business/*.ts` fallback
- `frontend/src/core/router/businessOverlayComponentRegistry.ts`（仅追加新页面组件键，若 overlay 机制要求）
- `frontend/tests/smoke/business/` 对应 smoke spec
- `business-overlay.json`、`.business-overlay-report.json`（若新增路径）
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`、`docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.en.md`（新错误 key）
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- Base `system/dynamicmodule` 表与接口
- `docs/reviews/pantheon-ops-module-governance-taskbook.md`（只读输入）
- 历史归档 evidence
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 复用 Base 权限/菜单/审计/设计系统与既有治理模型；不新增第二套系统设置或 UI 规范。
- 页面权限与动作权限分离；所有写操作记录前后状态且不落敏感值。
- 设置入口路径与组件白名单以 P0/ADR 与 overlay 机制为准。

## Verification Plan

- `npm run check:intake -- --card .harness/tasks/2026-12-22-ops-mg-p1-settings-entry/intake-card.md --profile pantheon`
- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/<governance-path>/...`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- `npm run verify:slice -- --infra local --scope <scope>` 与真实后端 Playwright smoke（含 403 反例与 1440/390 截图）
- `npm run check:business-overlay && npm run check:inheritance-contract && npm run check:boundaries && npm run check:business-ui-contract && npm run check:harness-encoding`
- Harness：`check-task-packet`、`check-evidence --strict`、`check-review --strict`

## Linkage

- Task ID: `2026-12-22-ops-mg-p1-settings-entry`
- Task Manifest: `.harness/tasks/2026-12-22-ops-mg-p1-settings-entry/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-mg-p1-settings-entry/`
- Review File: `.harness/evidence/2026-12-22-ops-mg-p1-settings-entry/review.md`

## Evidence Required

- `summary.md`：设置入口/权限/审计实现摘要与验证结果。
- `commands.json`：实际命令与结果。
- `review.md`：独立只读评审与 machine-readable JSON。
- `ui/*.png`：1440/390 渲染截图（模块管理/集成/诊断/403/依赖错误）。

## Human Gates

- 依赖 `ops-mg-p1-catalog-state` 完成；开工前准入卡 Open Questions: none 通过 `check:intake`。
- 权限 key 命名、菜单路径与作用域以 P0/ADR 及现有命名规范为准。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
