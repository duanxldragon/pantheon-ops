---
title: "异步任务状态词汇与部分结果展示"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-async-task-status-presentation

## Goal

统一 Deploy、FileDist 和 K8s Release 的任务状态语义，显式展示部分成功/失败计数和远端未知态。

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

- 定义 pending/running/partial/failed/retryable/unknown/stale/succeeded 的统一产品语义，并在 Deploy、FileDist、K8s Release 页面展示总数、成功、失败、未开始和可重试计数；远端 unknown 明确提示需人工确认。

### Out

- 改变后端执行、取消或重试语义，自动终止远端进程，新增 provider 或新增任务状态。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-async-task-status-presentation/summary.md`
- `.harness/evidence/2026-11-30-ops-async-task-status-presentation/commands.json`
- `.harness/evidence/2026-11-30-ops-async-task-status-presentation/review.md`
- `frontend/src/modules/business/shared/taskStatus.ts`

### Modify

- `frontend/src/modules/business/deploy/task/DeployExecutionWorkbench.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`
- `frontend/src/modules/business/filedist/FiledistDetail.tsx`
- `frontend/src/modules/business/k8s/release/ReleaseList.tsx`
- `frontend/src/modules/business/deploy/locales/zh-CN.json`
- `frontend/src/modules/business/deploy/locales/en-US.json`
- `frontend/src/modules/business/k8s/locales/zh-CN.json`
- `frontend/src/modules/business/k8s/locales/en-US.json`
- `frontend/src/modules/business/v12locales/zh-CN.json`
- `frontend/src/modules/business/v12locales/en-US.json`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有状态字段和页面组件，只新增一个共享状态词汇/计数 helper；若现有 DTO 不提供计数，做最小 DTO 扩展，不改变执行语义。
- 交付分级为 L2，审查编号为 5.2 异步任务状态与可恢复性。
- 启动条件：UX-03、UX-06、UX-10 完成后按执行队列推进。
- 硬依赖：`2026-11-30-ops-ux-03-deploy-workbench`、`2026-11-30-ops-ux-06-filedist-workflow`、`2026-11-30-ops-ux-10-k8s-release-workbench`。
- 协调包：`2026-11-30-ops-ux-03-deploy-workbench`、`2026-11-30-ops-ux-06-filedist-workflow`、`2026-11-30-ops-ux-10-k8s-release-workbench`、`2026-11-30-ops-ux-16-capability-matrix`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/deploy/task/DeployExecutionWorkbench.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`
- `frontend/src/modules/business/filedist/FiledistDetail.tsx`
- `frontend/src/modules/business/k8s/release/ReleaseList.tsx`
- `frontend/src/modules/business/shared/OperationalLogPanel.tsx`

## Verification Plan

- frontend 用合成状态覆盖单目标、部分成功、远端 unknown、过期和可重试场景，运行相关单测/smoke、type-check 和 build；如计数字段需扩展，跑对应 backend DTO 测试。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 同一状态词在 Deploy、FileDist 和 K8s Release 中含义一致；部分成功/失败显式显示总数、成功、失败、未开始和可重试计数。
- 远端 unknown 不显示为成功或可直接重试，页面提示远端状态未知和人工确认要求。
- FileDist 与 K8s Release 的错误恢复入口可操作，不再只弹 toast；不改变后端执行或取消语义。

## Linkage

- Task ID: 2026-11-30-ops-async-task-status-presentation
- Task Manifest: .harness/tasks/2026-11-30-ops-async-task-status-presentation/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-async-task-status-presentation/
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
