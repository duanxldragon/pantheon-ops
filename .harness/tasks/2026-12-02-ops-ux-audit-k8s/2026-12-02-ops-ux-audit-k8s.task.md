# Task Packet: 2026-12-02-ops-ux-audit-k8s

UX-00-AUDIT-K8S Kubernetes 资源排查、发布、备份恢复与 GitOps 审查

## Goal

验证集群上下文可辨、对象状态和诊断入口可追，常见操作能展示前置条件、结果及异常。

## Primary Layer

business/*

## Dependency Layers

业务域负责本任务。平台层和系统域入口按锁定 Base 版本观察，共享问题登记给 Base。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 核对集群、节点、Namespace、工作负载、Pod、Service、Ingress、Storage 和相关深链。审查集群总览、健康、跨集群切换、事件/日志、操作权限和失败反馈。
- 覆盖发布预览与 rollout、Velero 备份/恢复和 Argo CD Application 操作。核对只读、异常、冲突和可执行状态，并注明已实现的数据源。

### Out

- 产品实现和生产操作。已发现的产品缺口进入问题台账。

## Expected Files

### Create

- `.harness/evidence/2026-12-02-ops-ux-audit-k8s/coverage.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-k8s/journeys.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-k8s/findings.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-k8s/commands.json`
- `.harness/evidence/2026-12-02-ops-ux-audit-k8s/summary.md`

### Modify

- 任务状态与证据索引按实际进展更新。

### Do Not Touch

- 业务/共享产品源码、已发布迁移、历史证据原件和现有环境授权。

## Implementation Notes

- 编号 `UX-00-AUDIT-K8S`。工作流、证据与状态规则见[父计划](../2026-12-02-ops-ux-overhaul/plan.md)。
- 前置任务 [2026-12-02-ops-ux-audit-baseline](../2026-12-02-ops-ux-audit-baseline/manifest.json)。
- 优先复用现有组件、API、smoke 和范围相同的历史证据。引用历史结果时说明候选差异及复核范围。

### Source References

- `frontend/src/modules/business/k8s/index.ts`
- `frontend/src/modules/business/k8s/cluster/ClusterDetail.tsx`
- `frontend/src/modules/business/k8s/workload/WorkloadList.tsx`
- `frontend/src/modules/business/k8s/workload/PodLogViewer.tsx`
- `frontend/src/modules/business/k8s/release/ReleaseList.tsx`
- `frontend/src/modules/business/cicd/index.ts`
- `frontend/tests/smoke/business/k8s/k8s-pages.spec.ts`
- `frontend/tests/smoke/business/k8s/backup-workbench.spec.ts`

## Verification Plan

- 复跑适用的 K8s 与 backup-workbench smoke；以已完成的 UX-08/09/10 为基线复查当前候选的页面和旅程。真实 provider 按现有任务和环境条件记录。
- 对适用页保留 1440×900、390×844、实际中间断点、支持主题与关键状态证据。

### Acceptance Criteria

- 逐路由与资源子视图有归账，能在重点旅程观察集群→Namespace→工作负载/Pod→事件/日志的上下文及相关权限。桌面与窄屏能定位主操作或形成可复测问题。
- 对每个发布/恢复/GitOps 操作记录前置检查、确认、执行反馈和因权限、数据或 provider 无法验证的阶段。复用既有真实证据时核对候选；Argo CD provider 搁置期间保留原验收包的归属。

## Linkage

- Task ID: 2026-12-02-ops-ux-audit-k8s
- Task Manifest: .harness/tasks/2026-12-02-ops-ux-audit-k8s/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md, .harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-02-ops-ux-audit-k8s/
- Review File: .harness/evidence/2026-12-02-ops-ux-audit-k8s/review.md

## Evidence Required

- 记录实际候选 SHA、环境、命令、结果及可复验缺口。

## Human Gates

- 本包按现有环境授权和父计划验收节点推进。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
