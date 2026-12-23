---
title: P0-4/P0-5/P0-7/P0-8 解耦边界、前后端注册与设置边界审查（只读）
doc_type: Assessment
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
---

# Task Packet: 2026-12-22-ops-mg-p0-decoupling-boundaries

## Goal

分析 CMDB/BizScope 与 K8s/CMDB 独立运行边界、前端与后端模块注册一致性、配置能力与设置入口边界，回答任务书要求的设计问题并给出代码证据与阻断条件。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base Business Runtime Settings、System Settings、ModuleConfig/菜单/权限契约只读核对。
- `business/*`：CMDB、K8s、前端 overlay/registry、credential/secrets 只读审查。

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
- `business-overlay.json`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- P0-4 CMDB/BizScope：核查 Host Model 的 BusinessScopeID 语义、创建/更新/导入/同步/批量强制情况、列表详情过滤、VisibleIDs 用途、ListByBusinessScope/ListAvailable 调用方、绑定解绑职责、HasBusinessScopeReferences 保护、HostRef 投影可空性、历史数据兼容；回答 5 个设计问题。
- P0-5 K8s/CMDB：检查 cluster/workload/namespace/configmap/secret/release(helm)/ingress/service/storage/sync/install/backup/rbac/pkg，追踪 InitK8sModule 中 HostService/BizScope 实际使用；回答 6 个设计问题。
- P0-7 前后端注册一致性：检查 businessOverlay.ts、businessOverlayComponentRegistry.ts、modules.ts、Ops 菜单/权限注册、Base ModuleConfig/菜单/权限契约、overlay generator；回答 7 个问题。
- P0-8 设置边界：检查 Base `business_runtime_settings.go`、system/config/setting、Ops credential/secrets、现有配置项与环境变量、作用域与加密/脱敏/审计/版本机制；按任务书配置类型表给出归属结论。

### Out

- 实施任何解耦、迁移、设置入口或前端改造。
- 修改 Base 或新增 Base 专属能力。
- 仅凭目录名或任务书示例推断结论。

## Expected Files

### Create

- `docs/architecture/module-governance/cmdb-bizscope-decoupling.md`
- `docs/architecture/module-governance/k8s-cmdb-decoupling.md`
- `docs/architecture/module-governance/frontend-backend-module-registration.md`
- `docs/architecture/module-governance/settings-boundary.md`
- `.harness/tasks/2026-12-22-ops-mg-p0-decoupling-boundaries/intake-card.md`
- `.harness/evidence/2026-12-22-ops-mg-p0-decoupling-boundaries/{summary.md,commands.json,review.md}`

### Modify

- 无（只读审查，不改产品代码与既有文档）

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/**` 与 `frontend/src/modules/business/**` 业务实现
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `docs/reviews/pantheon-ops-module-governance-taskbook.md`（只读输入）
- 历史归档 evidence
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 每个设计问题必须逐一有明确答案和代码证据；对“关闭过滤是否扩大数据可见范围”给出硬阻断结论。
- 设置边界按任务书配置类型表区分 Base 系统配置、Ops 业务运行参数、模块治理状态/集成开关、密钥/Token/私钥、外部连接信息与部署环境变量；记录 Base 契约缺口与 Base-first 建议。
- 结论以锁定 Base 快照为准，不以 Base main 为依据。

## Verification Plan

- rg / codegraph 只读检查 cmdb host 模型与 BizScope 过滤、k8s InitK8sModule 注入、前端 overlay/registry/menu 注册、Base business_runtime_settings 与 setting 能力。
- Harness 门禁：`check-task-packet`、`check-evidence --strict`、`check-review --strict`、`render-task-index --check`。

## Linkage

- Task ID: `2026-12-22-ops-mg-p0-decoupling-boundaries`
- Task Manifest: `.harness/tasks/2026-12-22-ops-mg-p0-decoupling-boundaries/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-mg-p0-decoupling-boundaries/`
- Review File: `.harness/evidence/2026-12-22-ops-mg-p0-decoupling-boundaries/review.md`

## Evidence Required

- `summary.md`：四份报告摘要与关键阻断结论。
- `commands.json`：只读检查命令与结果摘要。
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
