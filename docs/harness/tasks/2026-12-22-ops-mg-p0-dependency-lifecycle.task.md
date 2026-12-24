---
title: P0-3/P0-6 Ops 模块依赖矩阵与后台任务生命周期清单（只读）
doc_type: Assessment
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
---

# Task Packet: 2026-12-22-ops-mg-p0-dependency-lifecycle

## Goal

向下追踪真实调用建立 Ops 业务模块依赖矩阵与调用证据，并枚举所有模块生命周期与后台任务（File Distribution runtime、ArgoCD Reconciler、Deployment Queue Reconciler、Observability 初始化及其他 goroutine/ticker/watch/worker/queue）及 Base Shutdown Hook 顺序。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base Shutdown Hook 与通用契约只读核对。
- `business/*`：跨模块调用、capability 实现与后台任务只读追踪。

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
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/capability/capability.go`
- `backend/modules/business/opsinit/extension_lifecycle.go`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- P0-3：追踪 10 组重点依赖（bizscope↔cmdb、credential↔bizscope/cmdb、k8s↔cmdb/host/bizscope、service↔bizscope/cmdb/k8s、deploy↔cmdb/service/bizscope、observability↔bizscope、filedist↔cmdb/credential/Job Authorization、cicd↔ArgoCD/Credential/Secrets、metrics↔Observability/其他、secrets/shared/credential 所有权与边界），每条记录调用方、被调用方、接口/方法、场景、核心或子功能、替代实现、依赖关闭预期行为、直接内部包引用、已有 capability、证据路径与关键符号。
- P0-6：枚举全部后台任务与生命周期字段（所属模块、启动条件、context 来源、stop/cancel、是否等待退出、超时处理、启动失败清理、停用是否可不启动、多实例重复执行、是否需要分布式锁/leader election）与 Base Shutdown Hook 注册/执行顺序。
- 数据权限、租户隔离、部门范围过滤明确标注为不可当普通可选集成的部分。

### Out

- 实施任何代码改造、解耦或停用后台任务。
- 仅从 `opsinit.Init` 参数列表推断依赖而不追踪调用。
- 修改 Base 或删除现有任务。

## Expected Files

### Create

- `docs/architecture/module-governance/module-dependency-matrix.md`
- `docs/architecture/module-governance/module-lifecycle-inventory.md`
- `.harness/tasks/2026-12-22-ops-mg-p0-dependency-lifecycle/intake-card.md`
- `.harness/evidence/2026-12-22-ops-mg-p0-dependency-lifecycle/{summary.md,commands.json,review.md}`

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

- 所有依赖结论必须附代码路径/符号证据，不凭参数列表推断。
- 对 P0 发现的代码与任务书差异显式列出，供 ADR 校正。
- 生命周期清单同时标注现有任务是否能在模块停用时完全不启动、是否脱离统一 parent context。

## Verification Plan

- rg / codegraph 只读追踪跨模块调用、capability 实现、后台任务启动与 Shutdown Hook。
- Harness 门禁：`check-task-packet`、`check-evidence --strict`、`check-review --strict`、`render-task-index --check`。

## Linkage

- Task ID: `2026-12-22-ops-mg-p0-dependency-lifecycle`
- Task Manifest: `.harness/tasks/2026-12-22-ops-mg-p0-dependency-lifecycle/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-mg-p0-dependency-lifecycle/`
- Review File: `.harness/evidence/2026-12-22-ops-mg-p0-dependency-lifecycle/review.md`

## Evidence Required

- `summary.md`：依赖矩阵与生命周期清单摘要、代码与任务书差异。
- `commands.json`：只读取证命令与结果摘要。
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
