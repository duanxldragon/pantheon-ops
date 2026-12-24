---
title: P1-14~P1-16 CMDB 与 BizScope 解耦：核心资产独立运行与可选业务域关联
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
---

# Task Packet: 2026-12-22-ops-mg-p1-cmdb-bizscope

## Goal

基于 P0 证据把 CMDB 核心 Host 资产管理做成不依赖 BizScope 即可运行，业务域关联封装为可选能力，同步前端适配与数据迁移兼容，并保证租户/部门/数据权限不降级。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base Tenant/DataScope/权限路由/审计/i18n/Design System。
- `business/*`：CMDB host、capability、opsinit 装配、前端 CMDB 页面。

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
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`
- `backend/modules/business/capability/capability.go`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- P1-14 CMDB 核心资产模型支持无 BizScope：按 P0 结论处理 BusinessScopeID 可空/0/NULL 语义、外键/索引约束、查询过滤、历史数据兼容与回填方案、HostRef 投影、绑定/解绑 API 行为；未启用 BizScope 时仍可执行核心资产 CRUD/导入/同步/查询；租户、部门、数据范围和权限校验不失效。
- P1-15 BizScope 关联封装为可选能力：复用/扩展 capability 的 BizScopeReader/CMDBHostReader/CMDBOwnershipCommand，按 P0 决定更细粒度接口；CMDB 核心 Service 不直接依赖 BizScope 实现包；关联能力通过 capability Adapter 注入；未启用关联时核心路径不调用 BizScope；调用未配置能力返回明确 `integration_disabled` 或等价错误；禁止 nil interface panic；关联开启校验 BizScope 已启用；保留绑定/解绑/引用检查的审计与并发保护语义。
- P1-16 CMDB 前端适配：BizScope 集成关闭时主机核心列表/详情/编辑可用，业务域筛选/绑定/解绑按策略隐藏或只读；已有业务域历史值可展示但不提供不可执行操作；不显示错误“未关联”覆盖历史关联；页面按模块/集成状态提示；API 独立校验。
- 按需迁移：遵循编号/overlay/up-down 成对规范，备份/测试库验证迁移，down migration 不删除业务数据。

### Out

- 把权限过滤直接删掉或把所有主机无条件暴露给所有管理员。
- 无数据回填方案直接改 NULL；删除历史业务域关联。
- 未启用 BizScope 时解释为所有数据可见。
- 修改 Base 或 `foundation-release.lock.json`。

## Expected Files

### Create

- `backend/modules/business/cmdb/`（按 P0 设计新增/拆分可选关联能力 Adapter 与测试）
- `backend/modules/business/cmdb/migrations/0000NN_*.{up,down}.sql`（仅当 P0 证明需要；同步 `backend/pkg/database/migrations` 副本与 overlay）
- `frontend/tests/unit/business/cmdb/*.test.ts`（集成状态前端逻辑）
- `docs/reviews/module-governance/CMDB-BIZSCOPE-DECOUPLING-DESIGN.md`（或 P0 约定路径）
- `.harness/tasks/2026-12-22-ops-mg-p1-cmdb-bizscope/intake-card.md`
- `.harness/evidence/2026-12-22-ops-mg-p1-cmdb-bizscope/{summary.md,commands.json,review.md,ui/*.png}`

### Modify

- `backend/modules/business/cmdb/host/**`、`cmdb/module.go`、`cmdb/permission_routes.go` 与相关测试
- `backend/modules/business/capability/capability.go`（仅按 P0 扩展契约）
- `backend/modules/business/opsinit/opsinit.go` 及拆分后的装配文件（可选关联注入）
- `frontend/src/modules/business/cmdb/host/**`、`cmdb/index.ts`、`cmdb/locales/*.json`、`frontend/src/i18n/resources/business/*.ts`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`
- `business-overlay.json`、`.business-overlay-report.json`（若新增迁移/路径）
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN*.md`、`docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX*.md`
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移文件
- `docs/reviews/pantheon-ops-module-governance-taskbook.md`（只读输入）
- 历史归档 evidence
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 严格按 P0 解耦方案与 ADR 实施；数据权限优先，任何可能扩大可见范围的改动必须阻断并回到设计。
- 未配置关联能力时返回明确业务错误，不允许 nil interface 导致 panic。
- 历史 BusinessScopeID 数据保留，不自动清理。

## Verification Plan

- `npm run check:intake -- --card .harness/tasks/2026-12-22-ops-mg-p1-cmdb-bizscope/intake-card.md --profile pantheon`
- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/cmdb/... ./modules/business/capability/... ./modules/business/opsinit/...`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- `npm run verify:slice -- --infra local --scope cmdb`
- `npm run check:business-overlay && npm run check:inheritance-contract && npm run check:boundaries && npm run check:business-ui-contract`
- Harness：`check-task-packet`、`check-evidence --strict`、`check-review --strict`

## Linkage

- Task ID: `2026-12-22-ops-mg-p1-cmdb-bizscope`
- Task Manifest: `.harness/tasks/2026-12-22-ops-mg-p1-cmdb-bizscope/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-mg-p1-cmdb-bizscope/`
- Review File: `.harness/evidence/2026-12-22-ops-mg-p1-cmdb-bizscope/review.md`

## Evidence Required

- `summary.md`：解耦实现、验收场景 1–7 结果、迁移说明、残留 gap。
- `commands.json`：实际命令与结果。
- `review.md`：独立只读评审与 machine-readable JSON。
- `ui/*.png`：集成关闭/开启状态 1440/390 截图。

## Human Gates

- 依赖 P0 解耦报告/ADR 与 `ops-mg-p1-composition-root`；开工前准入卡 Open Questions: none 通过 `check:intake`。
- 任何数据迁移需在备份/测试库验证；生产数据清理/归档不在本任务。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
