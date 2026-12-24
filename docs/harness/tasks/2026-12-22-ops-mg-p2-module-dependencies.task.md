---
title: P2 Service、Deployment、Observability、File Distribution 与 CICD 依赖治理
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - backend/modules/business/capability/capability.go
---

# Task Packet: 2026-12-22-ops-mg-p2-module-dependencies

## Goal

按 P0 依赖矩阵治理 Service 依赖分层、Deployment 强依赖与队列生命周期、Observability 与 BizScope 集成、File Distribution 与 CMDB 目标选择、CICD/ArgoCD 外部集成状态，实现明确声明、校验与可解释降级。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base 权限/DataScope/审计/契约/Job Authorization。
- `business/*`：service、deploy、observability、filedist、cicd、opsinit 装配。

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
- `backend/modules/business/capability/capability.go`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- Service 依赖分层（任务书 §8 P2-1）：按 VM/主机实例、Kubernetes Workload 实例及其他类型拆分 BizScopeReader/CMDBReader/K8sReader/EnvironmentReader 依赖；非 K8s 实例不强制要求 K8s；非 CMDB 主机实例不强制要求 CMDB；BizScope 必要性按 P0 数据权限结论；状态变更仍由 Service 拥有；复用 ServiceInstanceStateApplier/ServiceInstanceReferenceReader。
- Deployment 依赖治理（§8 P2-2）：保留对 Service 的真实强依赖；启用前校验必需依赖；不同执行目标按类型判断 CMDB/K8s 依赖；跨模块只走 capability；Queue Reconciler 由 Deployment 生命周期管理；停用 Deployment 后不继续执行后台部署任务；正在执行任务停用策略明确（等待完成/拒绝停用/可恢复中断），不直接杀进程；执行历史与审计保留。
- Observability 与 BizScope（§8 P2-3）：核心采集/查询能力不因 BizScope 关闭整体不可用（按 P0 结论）；业务域过滤作为独立集成控制；关闭集成不绕过 tenant/dept/data scope；保留 Query Workspace/Query Policies/Ready/Preflight 启动安全约束。
- File Distribution 与 CMDB（§8 P2-4）：核心任务/记录与 CMDB 目标选择能力分离；CMDB 目标选择为可选集成时关闭后仍允许经过安全校验的其他目标输入方式（仅当现有产品设计支持）；不绕过 Job Authorization；凭据仍走安全能力；后台任务受模块生命周期管理；停用后任务处理策略明确，不遗留无限重试任务。
- CICD / ArgoCD（§8 P2-5）：区分 CICD 模块启停与 ArgoCD 外部集成配置；CICD 启用但 ArgoCD 未配置时明确显示外部连接未配置而非启动崩溃（若架构允许）；ArgoCD Reconciler 仅在相关集成启用且连接有效时启动；关闭集成按明确策略停止 Reconciler；保留 Credential/Secrets 加密与访问控制；日志不输出 Token。

### Out

- 为追求零依赖取消 Deployment→Service 等真实强依赖。
- 直接修改其他模块内部表或绕过 capability。
- 修改 Base 或 `foundation-release.lock.json`。
- 停用模块时删除历史任务、部署记录或服务实例引用。

## Expected Files

### Create

- `backend/modules/business/{service,deploy,observability,filedist,cicd}/**` 相关测试（依赖组合与降级矩阵）
- `docs/reviews/module-governance/MODULE-DEPENDENCIES-GOVERNANCE-DESIGN.md`（或 P0 约定路径）
- `.harness/tasks/2026-12-22-ops-mg-p2-module-dependencies/intake-card.md`
- `.harness/evidence/2026-12-22-ops-mg-p2-module-dependencies/{summary.md,commands.json,review.md}`

### Modify

- `backend/modules/business/service/**`（按实例类型依赖分层与能力注入）
- `backend/modules/business/deploy/**`（依赖校验、队列 Reconciler 生命周期、目标类型依赖）
- `backend/modules/business/observability/**`（BizScope 集成开关与数据范围安全）
- `backend/modules/business/filedist/**`（目标选择集成与后台任务生命周期）
- `backend/modules/business/cicd/**`（外部连接状态与 Reconciler 启停）
- `backend/modules/business/opsinit/**`（按治理配置装配各模块与集成）
- 前端对应模块页面状态提示与五语言 i18n（如需）
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX*.md`（新错误 key）
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `docs/reviews/pantheon-ops-module-governance-taskbook.md`（只读输入）
- 历史归档 evidence
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 按 P0 依赖矩阵逐模块收敛；保留真实强依赖与安全校验，不通过删除能力换取独立。
- 运行中任务停用策略必须明确，不能直接杀进程导致状态不一致。
- 跨模块读写仍通过 capability；不直接修改其他模块表。

## Verification Plan

- `npm run check:intake -- --card .harness/tasks/2026-12-22-ops-mg-p2-module-dependencies/intake-card.md --profile pantheon`
- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/service/... ./modules/business/deploy/... ./modules/business/observability/... ./modules/business/filedist/... ./modules/business/cicd/... ./modules/business/opsinit/...`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- `npm run verify:slice -- --infra local --scope <scope>`
- `npm run check:business-overlay && npm run check:inheritance-contract && npm run check:boundaries && npm run check:harness-encoding`
- Harness：`check-task-packet`、`check-evidence --strict`、`check-review --strict`

## Linkage

- Task ID: `2026-12-22-ops-mg-p2-module-dependencies`
- Task Manifest: `.harness/tasks/2026-12-22-ops-mg-p2-module-dependencies/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-mg-p2-module-dependencies/`
- Review File: `.harness/evidence/2026-12-22-ops-mg-p2-module-dependencies/review.md`

## Evidence Required

- `summary.md`：各模块依赖治理实现与验收结果、残留 gap。
- `commands.json`：实际命令与结果。
- `review.md`：独立只读评审与 machine-readable JSON。

## Human Gates

- 依赖 P0 依赖矩阵/ADR 与 `ops-mg-p1-composition-root`；开工前准入卡 Open Questions: none 通过 `check:intake`。
- 真实外部 provider（ArgoCD/K8s/SSH）验证沿用既有授权与隔离环境，不操作生产。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
