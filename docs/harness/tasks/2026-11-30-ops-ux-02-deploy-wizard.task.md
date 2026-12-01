---
title: "部署任务向导与预览确认"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-ux-02-deploy-wizard

## Goal

从服务实例或独立入口分步创建任务，确认最终执行意图。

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

- 复用服务实例深链、模板/包、目标选择、参数与凭据、安全预览票据。按来源、配置、目标/策略、预览与确认组织流程。

### Out

- DAG 编辑和执行视图各由独立包交付。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/review.md`
- `.harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/browser/deploy-task-wizard-step-source.png`
- `.harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/browser/deploy-task-wizard-review-1440.png`
- `.harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/browser/deploy-task-wizard-review-390.png`
- `.harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/browser/deploy-task-wizard-deep-link.png`

### Modify

- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`
- `frontend/src/modules/business/deploy/deploy.css`
- `frontend/src/modules/business/deploy/locales/zh-CN.json`
- `frontend/src/modules/business/deploy/locales/en-US.json`
- `frontend/src/i18n/resources/business/zh-CN.ts`
- `frontend/src/i18n/resources/business/en-US.ts`
- `frontend/tests/smoke/business/deploy/deploy-pages.spec.ts`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-02、DEP-02。
- 启动条件：按执行队列推进。
- 硬依赖：`2026-11-30-ops-ux-04-deploy-secrets`
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskPreview.tsx`
- `backend/modules/business/deploy/task_preview.go`

## Verification Plan

- frontend 运行部署向导及实例深链 Playwright smoke、预览单测和 npm run build。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 实例入口自动带入业务域和目标。分步可回退或前进，切换上下文时清除已失效选择。
- 修改预览输入后旧票据不得启动。过期与超时可重试，重复确认只产生预期执行。

## Linkage

- Task ID: 2026-11-30-ops-ux-02-deploy-wizard
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-02-deploy-wizard/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/
- Review File: .harness/evidence/2026-11-30-ops-ux-02-deploy-wizard/review.md

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录关键状态的桌面/窄屏渲染、业务旅程与控制台观察。

## Human Gates

- 维护者按实际候选做最终视觉与功能验收。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
