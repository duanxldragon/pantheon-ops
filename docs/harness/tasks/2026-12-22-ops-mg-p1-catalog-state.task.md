---
title: P1-1~P1-5 Ops 模块治理模型：Catalog、状态、依赖校验、集成配置与存储迁移
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
---

# Task Packet: 2026-12-22-ops-mg-p1-catalog-state

## Goal

建立 Ops 内置模块的唯一稳定描述来源（Module Catalog），区分 desired/runtime 状态，实现保存与启动双校验的依赖校验器、独立模块集成配置模型，并按 P0/ADR 决策完成存储与迁移。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base Business Runtime Settings、权限路由、审计、requestlimits、迁移机制。
- `business/*`：Ops 业务模块治理模型、Catalog、依赖校验与集成配置。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - maintainability
  - runtime-quality
  - method-health

## Contract Anchors

- `docs/reviews/pantheon-ops-module-governance-taskbook.md`
- `docs/PROJECT_INHERITANCE.md`
- `business-overlay.json`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/capability/capability.go`
- P0 产出的 `docs/architecture/module-governance/ADR-001-module-activation.md` / `ADR-002-module-integration.md` / `ADR-004-settings-and-scope.md`（开工前必须存在）

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- P1-1 Module Catalog：模块描述字段（ID/名称/描述/分类/RequiredModules/OptionalModules/Provides/Requires/CanDisable/Scope 等按现有代码风格确定）；ID 稳定唯一、无敏感信息、与真实装配入口一致；仅编译期代码控制入口，不支持数据库记录任意装载或反射加载；依赖可静态校验；内部支撑模块 CanDisable=false 或不进入用户可见 Catalog；路径经 P0/ADR 确认为 Ops-owned。
- P1-2 状态模型：desired state（enabled/disabled）与 runtime state（starting/active/blocked/failed/restart_required 等）分离；字段含 module_id、desired_state、runtime_state、config_version、last_started_at、last_error_code、last_error_message（脱敏）、restart_required、dependency_status、updated_by/updated_at（或复用审计）。
- P1-3 依赖校验器：保存时校验模块 ID 存在、允许停用、必需依赖启用、循环依赖、互斥模块、可选集成前置模块、不可中断任务（如确有需要）、部署模式冲突；启动时再次校验；返回稳定错误 key 与清晰原因。
- P1-4 模块集成配置模型：integration_id、source_module、target_module、capability、enabled、required/optional、config_schema_version、config_scope、validation_status、last_validation_error、changed_by/changed_at；按 P0/ADR 校正集成 ID；不提供含义模糊的 enableIntegration。
- P1-5 配置存储与迁移：优先评估复用 Base 业务运行时设置；仅在 P0 证明不适合时设计 Ops 专用表（期望状态/集成配置/配置版本变更记录），放在真实 Ops-owned migration 目录并登记 business-overlay.json，遵守编号与 up/down 成对规范，不修改 Base migration、不重编号已发布迁移，升级兼容且默认保持现有生产行为。

### Out

- 实现设置入口 UI、组合根改造或模块业务解耦（由后续子任务承接）。
- 运行时热卸载 Go 模块；反射式任意包加载。
- 停用即删表/删数据/删源码。
- 把模块启停写入 Base `system/dynamicmodule` 或复制 Base System Settings CRUD。
- 修改 `pantheon-base` 或 `foundation-release.lock.json`。

## Expected Files

### Create

- `backend/modules/business/<governance-path>/`（以 P0/ADR-003 确认的 Ops-owned 路径为准，含 catalog/state/validator/integration 模型与单元测试）
- `backend/modules/business/<governance-path>/migrations/0000NN_*.{up,down}.sql`（仅当 ADR-004 证明需要 Ops 专用表）
- `backend/pkg/database/migrations/0000NN_*.{up,down}.sql`（对应生成副本，若新增迁移）
- `docs/reviews/module-governance/MODULE-GOVERNANCE-MODEL-DESIGN.md`（或 P0 约定路径）
- `.harness/tasks/2026-12-22-ops-mg-p1-catalog-state/intake-card.md`
- `.harness/evidence/2026-12-22-ops-mg-p1-catalog-state/{summary.md,commands.json,review.md}`

### Modify

- `business-overlay.json`（仅当新增 Ops-owned 路径或迁移）
- `.business-overlay-report.json`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移文件（不修改、不重编号）
- `docs/reviews/pantheon-ops-module-governance-taskbook.md`（只读输入）
- 历史归档 evidence
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 严格按 P0 报告与 ADR 实施；优先复用 Base 业务运行时设置与既有契约；最小新增代码，不造通用插件框架。
- 模块 ID 与 P0 模块清单一致；内部支撑模块不进入用户可停用范围。
- 集成模型与启停状态分离存储/表达，不塞入模块启停 bool。

## Verification Plan

- `npm run check:intake -- --card .harness/tasks/2026-12-22-ops-mg-p1-catalog-state/intake-card.md --profile pantheon`
- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/<governance-path>/...`
- `cd backend && go build ./... && golangci-lint run --new-from-rev=origin/main ./modules/business/<governance-path>/...`
- `npm run test:business-overlay && npm run check:business-overlay && npm run check:inheritance-contract && npm run check:boundaries && npm run check:encoding`
- Harness：`check-task-packet`、`check-evidence --strict`、`check-review --strict`

## Linkage

- Task ID: `2026-12-22-ops-mg-p1-catalog-state`
- Task Manifest: `.harness/tasks/2026-12-22-ops-mg-p1-catalog-state/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-mg-p1-catalog-state/`
- Review File: `.harness/evidence/2026-12-22-ops-mg-p1-catalog-state/review.md`

## Evidence Required

- `summary.md`：Catalog/状态/校验/集成/存储与迁移实现摘要、测试结果、残留项。
- `commands.json`：实际命令与结果。
- `review.md`：独立只读评审与 machine-readable JSON。

## Human Gates

- P0 门禁通过且维护者确认 ADR 后才可开工；开工前准入卡 Open Questions: none 通过 `check:intake`。
- 若需扩展 Base 共享契约，先形成 Base-first 任务并通过正式 Foundation Release 消费，不直接修改 Base。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
