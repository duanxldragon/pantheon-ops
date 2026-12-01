---
title: "业务列表分页与 Kubernetes 游标"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-ux-12-business-pagination

## Goal

让用户能访问当前列表首批之外的可见对象，并区分服务端分页和 provider 游标。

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

- 接入 Workload 单类型、Pod、ConfigMap、Secret 游标，并在 Workload 列表与集群详情消费；补业务域环境、告警规则及事件服务端分页。

### Out

- Namespace 暂无游标合同，按实测规模单独评估；混合类型 Workload 以受限结果与按类型入口呈现。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-12-business-pagination/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-12-business-pagination/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-12-business-pagination/review.md`

### Modify

- `frontend/src/modules/business/k8s/api.ts`
- `frontend/src/modules/business/k8s/workload/WorkloadList.tsx`
- `frontend/src/modules/business/k8s/cluster/ClusterDetail.tsx`
- `backend/modules/business/k8s/workload/workload_service.go`
- `frontend/src/modules/business/bizscope/BizScopeDetail.tsx`
- `frontend/src/modules/business/observability/AlertCenter.tsx`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-12、BIZ-02、K8S-02、K8S-03、OBS-04、PERF-02、PERF-03、PERF-05。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-ux-11-observability-editing`、`2026-11-30-ops-ux-13-instance-environment`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/k8s/api.ts`
- `frontend/src/modules/business/k8s/workload/WorkloadList.tsx`
- `frontend/src/modules/business/k8s/cluster/ClusterDetail.tsx`
- `backend/modules/business/k8s/workload/workload_service.go`
- `frontend/src/modules/business/bizscope/BizScopeDetail.tsx`
- `frontend/src/modules/business/observability/AlertCenter.tsx`

## Verification Plan

- frontend 运行业务列表单测/浏览器 smoke、npm run build；覆盖空页继续、游标过期和分页切换。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 样本超过 100 条可到达第 101 条；切换范围、过滤条件或资源类型后重置游标或页码。
- 受限用户当页筛空但仍有游标时可继续；过期游标可重新加载，混合视图不把当页条数标成全量。

## Linkage

- Task ID: 2026-11-30-ops-ux-12-business-pagination
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-12-business-pagination/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-12-business-pagination/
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
