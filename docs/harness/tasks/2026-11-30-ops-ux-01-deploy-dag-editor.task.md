---
title: "部署模板 DAG 编排编辑器"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-ux-01-deploy-dag-editor

## Goal

让操作者编辑和验证现有后端支持的部署步骤及依赖。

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

- 复用步骤、条件与失败策略契约，实现图形编排和可键盘操作的节点/依赖编辑。

### Out

- 新增执行节点、流程引擎或工作流平台。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-01-deploy-dag-editor/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-01-deploy-dag-editor/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-01-deploy-dag-editor/review.md`
- `frontend/tests/unit/business/operational/deploy-template-dag.test.ts`
- `frontend/src/modules/business/deploy/template/dag.ts`

### Modify

- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `backend/modules/business/deploy/deploy_template_service.go`
- `backend/modules/business/deploy/deploy_orchestration_contract_test.go`
- `frontend/src/i18n/resources/business/zh-CN.ts`
- `frontend/src/i18n/resources/business/en-US.ts`
- `frontend/src/modules/business/v12locales/zh-CN.json`
- `frontend/src/modules/business/v12locales/en-US.json`
- `frontend/src/modules/business/deploy/locales/zh-CN.json`
- `frontend/src/modules/business/deploy/locales/en-US.json`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-01、DEP-01、DEP-06、DEP-07。
- 启动条件：按执行队列推进。
- 硬依赖：`2026-11-30-ops-ux-05-deploy-template-validation`
- 协调包：`2026-11-30-ops-ux-04-deploy-secrets`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `backend/modules/business/deploy/deploy_template_service.go`
- `backend/modules/business/deploy/deploy_orchestration_contract_test.go`

## Verification Plan

- backend 复跑 deploy/orchestrator 测试；frontend 跑 template-experience、键盘 smoke 与构建。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 能创建并回读分支 DAG、重排及删除节点，合法旧模板顺序保持。
- 环和无效依赖定位到节点；保存回读与任务预览执行顺序一致。
- 主要编辑动作键盘可达，窄屏能完成等价操作。

## Linkage

- Task ID: 2026-11-30-ops-ux-01-deploy-dag-editor
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-01-deploy-dag-editor/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-01-deploy-dag-editor/
- Review File: .harness/evidence/2026-11-30-ops-ux-01-deploy-dag-editor/review.md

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
