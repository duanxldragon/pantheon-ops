---
title: P2 K8s 核心模块与 CMDB 子功能解耦
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_K8S_MODULE_DESIGN.md
---

# Task Packet: 2026-12-22-ops-mg-p2-k8s-decoupling

## Goal

按 P0 证据划分 K8s 核心能力（集群/同步/Namespace/Workload/ConfigMap/Secret/Service/Ingress/Storage/Helm 等）与 CMDB 扩展能力（主机安装/远程执行/凭据解析/指纹/安装状态回写），收敛 InitK8sModule 依赖注入，确保 CMDB 关闭时 K8s 核心可运行且子功能状态明确。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base 权限/DataScope/审计/设计系统。
- `business/*`：k8s 模块、opsinit 装配、前端 K8s 页面。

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
- `docs/designs/BUSINESS_K8S_MODULE_DESIGN.md`
- `backend/modules/business/capability/capability.go`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- P2-1 按能力边界区分 K8s 核心能力与 CMDB 扩展能力（最终范围由 P0 代码调用确定），不把 `k8s/` 目录拆成多个新模块。
- P2-2 调整 `InitK8sModule` 依赖注入：HostService 依赖缩小到真正使用的子功能；核心集群/Workload 管理不因 CMDB 未启用整体无法启动；远程安装依赖 CMDB 时标记为 optional integration；关闭集成禁用对应操作并返回清晰错误；BizScope 仅在确需业务归属/范围查询时调用；数据权限仍走 Base 统一机制；不用空实现伪装成功。
- P2-3 子功能状态明确展示：可用、集成未启用、依赖模块未启用、外部连接未配置、初始化失败；不把整个 Kubernetes 模块标为 disabled。
- 前端按模块/集成状态展示子功能可用性与提示；补充后端与前端测试、真实后端 smoke 与 1440/390 渲染证据。

### Out

- 把 `k8s/` 目录拆成多个可启停模块或微服务。
- 用 nil/空实现伪装依赖关闭成功。
- 修改 Base 或 `foundation-release.lock.json`。

## Expected Files

### Create

- `backend/modules/business/k8s/*_test.go`（核心能力无 CMDB 启动、可选集成关闭/开启矩阵）
- `frontend/tests/unit/business/k8s/*.test.ts`（子功能状态映射）
- `docs/reviews/module-governance/K8S-CMDB-DECOUPLING-DESIGN.md`（或 P0 约定路径）
- `.harness/tasks/2026-12-22-ops-mg-p2-k8s-decoupling/intake-card.md`
- `.harness/evidence/2026-12-22-ops-mg-p2-k8s-decoupling/{summary.md,commands.json,review.md,ui/*.png}`

### Modify

- `backend/modules/business/k8s/**`（InitK8sModule 依赖注入与子功能边界）
- `backend/modules/business/opsinit/**`（K8s 装配与可选集成注入）
- `frontend/src/modules/business/k8s/**`、locales、`frontend/src/i18n/resources/business/*.ts`（状态提示）
- `frontend/tests/smoke/business/k8s/*.spec.ts`
- `docs/designs/BUSINESS_K8S_MODULE_DESIGN.md`（如存在）、`docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX*.md`
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `docs/reviews/pantheon-ops-module-governance-taskbook.md`（只读输入）
- 历史归档 evidence
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 按 P0 K8s/CMDB 边界实施；只收敛依赖与状态表达，不拆分目录、不重写核心业务。
- 依赖关闭时返回清晰错误，不用空实现伪装成功。
- 数据权限仍走 Base 统一机制，BizScope 关闭不得破坏数据权限。

## Verification Plan

- `npm run check:intake -- --card .harness/tasks/2026-12-22-ops-mg-p2-k8s-decoupling/intake-card.md --profile pantheon`
- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/k8s/... ./modules/business/opsinit/...`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- `npm run verify:slice -- --infra local --scope k8s`
- `npm run check:business-overlay && npm run check:inheritance-contract && npm run check:boundaries && npm run check:business-ui-contract`
- Harness：`check-task-packet`、`check-evidence --strict`、`check-review --strict`

## Linkage

- Task ID: `2026-12-22-ops-mg-p2-k8s-decoupling`
- Task Manifest: `.harness/tasks/2026-12-22-ops-mg-p2-k8s-decoupling/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-mg-p2-k8s-decoupling/`
- Review File: `.harness/evidence/2026-12-22-ops-mg-p2-k8s-decoupling/review.md`

## Evidence Required

- `summary.md`：K8s 核心/扩展边界实现、验收场景 1–6 结果、残留 gap。
- `commands.json`：实际命令与结果。
- `review.md`：独立只读评审与 machine-readable JSON。
- `ui/*.png`：子功能状态 1440/390 截图。

## Human Gates

- 依赖 P0 边界报告、ADR 与 `ops-mg-p1-cmdb-bizscope`/`composition-root`；开工前准入卡 Open Questions: none 通过 `check:intake`。
- 真实集群/外部 provider 验证按既有隔离环境与授权执行，不操作共享生产集群。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
