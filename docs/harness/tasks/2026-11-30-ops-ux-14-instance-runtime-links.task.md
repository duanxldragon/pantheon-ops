---
title: "服务实例运行态入口与稳定深链"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-ux-14-instance-runtime-links

## Goal

由服务实例在业务上下文中进入真实且有权限的运行态页面。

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

- 保留 VM 部署入口和最近任务。先接 Workload 与可用的 Release，GitOps/监控/备份按稳定关联和已上线的目标页面逐项接入。

### Out

- 全局拓扑、默认开放动作和无稳定对象关系的占位链接。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-14-instance-runtime-links/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-14-instance-runtime-links/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-14-instance-runtime-links/review.md`

### Modify

- `frontend/src/modules/business/service/ServiceInstanceDetails.tsx`
- `frontend/src/modules/business/service/ServiceCatalog.tsx`
- `backend/modules/business/k8s/capability.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-14、SVC-01、SVC-02。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-ux-10-k8s-release-workbench`、`2026-11-30-ops-ux-09-argocd-workspace`、`2026-11-30-ops-ux-11-observability-editing`、`2026-11-30-ops-ux-08-velero-core-ui`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/service/ServiceInstanceDetails.tsx`
- `frontend/src/modules/business/service/ServiceCatalog.tsx`
- `backend/modules/business/k8s/capability.go`

## Verification Plan

- frontend 运行服务目录深链 smoke、最小角色与构建；验证目标页面收到正确稳定标识。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- VM 与 K8s 详情可到达对应的受权对象，跨页保持业务域、目标与实例上下文。
- 权限不足、对象失效及没有已知关联时，入口状态可预期。

## Linkage

- Task ID: 2026-11-30-ops-ux-14-instance-runtime-links
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-14-instance-runtime-links/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-14-instance-runtime-links/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录关键状态的桌面/窄屏渲染、业务旅程与控制台观察。

## Human Gates

- 维护者按实际候选做最终视觉与功能验收。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
