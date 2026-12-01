---
title: "部署大页面组件拆分与可维护性收敛"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-business-page-decomposition

## Goal

在不改变 API、状态、DOM 和视觉合同的前提下，把部署任务与模板大页面按领域拆成 hook、列定义、表单和详情区块。

## Primary Layer

business/*

## Dependency Layers

业务域拥有本任务。平台层与系统域按 Ops 当前锁定的 Base release 使用，共享变更按正式继承流程处理。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`

## Scope

### In

- 把 DeployTaskList、DeployTemplateList、DeployTaskDetail 和 DeployExecutionWorkbench 的数据加载、状态、列定义、表单和详情区块按领域拆出，保持现有 API、状态、DOM 和 i18n 合同。

### Out

- 页面重写、行为变更、新增功能、API/DTO 变更、视觉改版和新增依赖。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-business-page-decomposition/summary.md`
- `.harness/evidence/2026-11-30-ops-business-page-decomposition/commands.json`
- `.harness/evidence/2026-11-30-ops-business-page-decomposition/review.md`
- `frontend/src/modules/business/deploy/task/deployTaskListColumns.tsx`
- `frontend/src/modules/business/deploy/task/useDeployTaskList.ts`
- `frontend/src/modules/business/deploy/template/deployTemplateListForm.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetailSections.tsx`

### Modify

- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`
- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`
- `frontend/src/modules/business/deploy/task/DeployExecutionWorkbench.tsx`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 先提取现有逻辑，不新建状态框架、不重写页面；拆分文件名为建议，实施时按现有命名调整。
- 交付分级为 L2，审查编号为 PERF-04。
- 启动条件：部署核心包完成后按执行队列推进。
- 硬依赖：`2026-11-30-ops-ux-01-deploy-dag-editor`、`2026-11-30-ops-ux-02-deploy-wizard`、`2026-11-30-ops-ux-03-deploy-workbench`、`2026-11-30-ops-ux-04-deploy-secrets`、`2026-11-30-ops-ux-05-deploy-template-validation`。
- 协调包：`2026-11-30-ops-ux-16-capability-matrix`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`
- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`
- `frontend/src/modules/business/deploy/task/DeployExecutionWorkbench.tsx`

## Verification Plan

- frontend 运行 type-check、eslint、npm run build 和现有部署页面 smoke/单测；对照拆分前后的 API 调用、状态流和关键 DOM 结构。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 任务/模板页面的数据加载、列定义、表单和详情不再集中在同一个大文件；拆分文件名为建议，实施时可按现有命名调整。
- 拆分后现有部署 smoke、单测和构建结果不变，无 API、状态、DOM 合同变更，无新增依赖。
- 不引入新功能或视觉改版；无法保持契约的拆分回退到只提取纯展示或纯 hook。

## Linkage

- Task ID: 2026-11-30-ops-business-page-decomposition
- Task Manifest: .harness/tasks/2026-11-30-ops-business-page-decomposition/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-business-page-decomposition/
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
