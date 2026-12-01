---
title: "部署执行工作台与失败恢复"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-ux-03-deploy-workbench

## Goal

让操作者从目标和步骤定位失败、恢复日志上下文并完成有权限的后续操作。

## Primary Layer

business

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

- 复用目标、attempt、步骤轨、日志/下载及审计。增加适合宽屏与窄屏的联动布局，补端到端与候选真实 SSH 复验。

### Out

- 终止远端进程需要独立的取消语义决定。现有远端状态未知与人工确认保护适用于本包。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/review.md`
- `.harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/browser/ux03-01-workbench-failure-1440x900.png`
- `.harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/browser/ux03-02-workbench-narrow-390x844.png`
- `.harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/browser/ux03-03-workbench-dark-1440x900.png`
- `.harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/browser/ux03-04-remote-unknown-confirm-1440x900.png`
- `.harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/browser/ux03-05-log-forbidden-1440x900.png`

### Modify

- `frontend/src/modules/business/deploy/task/DeployExecutionWorkbench.tsx`
- `backend/modules/business/deploy/deploy_service_test.go`
- `frontend/src/modules/business/deploy/task/useDeployTaskLogs.ts`
- `frontend/src/modules/business/deploy/task/useDeployTaskStream.ts`
- `backend/modules/business/deploy/remote_state.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-03、DEP-03、T19-REMOTE-CHILD。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-ux-02-deploy-wizard`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/deploy/task/DeployExecutionWorkbench.tsx`
- `frontend/src/modules/business/deploy/task/useDeployTaskLogs.ts`
- `frontend/src/modules/business/deploy/task/useDeployTaskStream.ts`
- `backend/modules/business/deploy/remote_state.go`

## Verification Plan

- frontend 运行部署日志/上下文测试、浏览器用户旅程和构建；按候选记录隔离 SSH 观察。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 多目标失败可定位到正确主机、attempt、步骤和日志；重连不串目标或重复记录。
- 覆盖预览确认后定位失败、仅失败目标重试、终态/回滚关联和权限不足状态。
- 隔离 SSH 复核取消/超时后的未知态、阻止复用和有权确认，保留候选证据。

## Linkage

- Task ID: 2026-11-30-ops-ux-03-deploy-workbench
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-03-deploy-workbench/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/
- Review File: .harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/review.md

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录关键状态的桌面/窄屏渲染、业务旅程与控制台观察。
- 记录隔离环境、实际运行场景、provider 和最小角色证据。

## Human Gates

- 维护者按实际候选做最终视觉与功能验收。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
