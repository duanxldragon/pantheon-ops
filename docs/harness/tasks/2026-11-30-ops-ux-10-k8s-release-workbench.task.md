---
title: "Kubernetes 发布预览与 rollout 工作台"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-ux-10-k8s-release-workbench

## Goal

从受权的 Kubernetes 对象生成可核对的发布意图，并提供收敛与回滚视图。

## Primary Layer

business/*

## Dependency Layers

业务域拥有本任务。平台层与系统域按 Ops 当前锁定的 Base release 使用，共享变更按正式继承流程处理。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`

## Scope

### In

- 复用发布意图、reconcile 和 rollback。按集群、namespace、workload、容器选择，显示当前/目标镜像和执行状态。页面和文档只把 Helm 表述为登记/快照，不提供 Chart 生命周期操作。

### Out

- Helm Chart install/upgrade/rollback、Helm 市场与通用 Kubernetes 编辑器。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-10-k8s-release-workbench/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-10-k8s-release-workbench/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-10-k8s-release-workbench/review.md`

### Modify

- `frontend/src/modules/business/k8s/release/ReleaseList.tsx`
- `frontend/src/modules/business/k8s/api.ts`
- `backend/modules/business/k8s/release/release_handler.go`
- `backend/modules/business/k8s/release/release_service.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-10、K8S-01、K8S-06。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-ux-16-capability-matrix`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/k8s/release/ReleaseList.tsx`
- `frontend/src/modules/business/k8s/api.ts`
- `backend/modules/business/k8s/release/release_handler.go`
- `backend/modules/business/k8s/release/release_service.go`

## Verification Plan

- backend 运行 go test -count=1 ./modules/business/k8s/release/...；frontend 跑 K8s 发布 smoke 与构建；隔离 K8s 复验。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 发布预览可逐容器核对。目标或版本变化有冲突提示，重复确认有可验证的幂等语义。
- rollout 显示副本和失败条件，支持经授权的 reconcile/回滚，并在真实 K8s 记录终态。
- 页面不把 Helm 登记快照表述为部署管理；能力矩阵记录 Helm 的边界定位。

## Linkage

- Task ID: 2026-11-30-ops-ux-10-k8s-release-workbench
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-10-k8s-release-workbench/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-10-k8s-release-workbench/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录关键状态的桌面/窄屏渲染、业务旅程与控制台观察。
- 记录隔离环境、实际运行场景、provider 和最小角色证据。

## Human Gates

- 维护者按实际候选做最终视觉与功能验收。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
