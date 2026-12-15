---
title: 部署模板拖拽画布（GraphStage 消费）
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-15
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-12-14-ops-deploy-template-drag-canvas

## Goal

让部署人员在模板工作台上通过节点面板拖入、拖拽连线、删除依赖、自动布局、缩放/平移来编辑步骤 DAG，同时保持现有后端依赖/校验契约不变。

## Priority

P0 / L2（共享 UI 消费 + 业务交互）

## Primary Layer

business/*

## Dependency Layers

- `business/deploy`
- `inheritance-sync`（消费 Foundation GraphStage）
- `platform`（GraphStage、图 Token）

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality
  - maintainability

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` GraphStage Foundation Release（待发布）
- Downstream Consumers: none
- Sync Expectation: required
- Release Requirement: foundation-release

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md`（步骤/依赖/条件/失败策略）
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`（工作台布局与状态）
- `DESIGN.md`

## Scope

### In

- 消费正式发布的 Base `GraphStage`（不复制 Base 源码、不在 Ops 自研第二套画布）。
- 模板编辑器三栏：左侧步骤面板、中间 GraphStage、右侧 Inspector。
- 节点面板点击/拖入新增步骤；拖拽 source→target 创建依赖；删除边/节点；自动分层布局；缩放/平移/适应。
- 节点卡片只显示识别信息；配置全部在 Inspector。
- 校验复用 `analyzeTemplateDag` + 后端 DAG 校验；错误定位到节点；保存回读一致。
- 键盘等价路径：选择节点、打开 Inspector、新增/删除、上下移动。
- 1440×900 / 1280×900 / 390×844、浅色/深色、200% 缩放、reduced motion。
- Playwright：拖拽连线、删除边、只读禁止连接、保存回读、移动端分段。

### Out

- 自由布局持久化（后端 `DeployTemplateStep` 无坐标字段）。
- 模板发布/版本血缘（后端无版本表/发布态）。
- 灰度批次、节点级重试/跳过、执行进度百分比（后端能力缺口）。
- 部署执行工作台、任务创建向导（各自独立任务）。
- 后端 API/数据库/权限契约变更。

## Expected Files

### Create

- `.harness/evidence/2026-12-14-ops-deploy-template-drag-canvas/`
- `frontend/src/modules/business/deploy/template/DeployGraphAdapter.tsx`（steps ↔ nodes/edges）
- `frontend/src/modules/business/deploy/template/DeployGraphNode.tsx`（节点卡片）
- `frontend/src/modules/business/deploy/template/DeployTemplateInspector.tsx`（可选抽取）
- `frontend/tests/smoke/business/deploy/template-experience.spec.ts`
- `frontend/tests/unit/business/operational/deploy-graph-adapter.test.ts`

### Modify

- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `frontend/src/modules/business/deploy/template/TemplateDagCanvas.tsx`（保留只读回退）
- `frontend/src/modules/business/deploy/template/deploy-template-workbench.css`
- 五语言 `deploy` locales
- `.harness/tasks/2026-12-14-ops-deploy-template-drag-canvas/manifest.json`

### Do Not Touch

- Base 共享源码、Foundation 锁文件（升级由独立消费任务完成）。
- 部署 API、数据库迁移、权限码、审计契约。
- `pantheon-base-ui` / `pantheon-ops-ui` 原型仓。

## Implementation Notes

- 依赖前置：Base GraphStage 已通过 Foundation Release 发布并被 Ops 消费；若未发布，本任务保持 blocked。
- `stepCode` 作为节点 ID；边 ID 用 `source->target`；位置只作为视图状态，不保存。
- 条件不是边：节点显示条件徽标；选中节点/边时在 Inspector 显示条件与失败策略。
- 只读/回退：GraphStage 异常时回退到现有 `TemplateDagCanvas` 只读视图；编辑能力不静默降级。
- 最小复杂度：复用现有模板表单、`analyzeTemplateDag`、`deployComponentStepTypes`、现有 i18n key。

## Verification Plan

- `npm run verify:slice`
- `npm run test:smoke:business:deploy`
- `npm run test:smoke:business:deploy:experience`
- 前端 `type-check` / `lint` / `test:unit` / `build`
- Playwright：拖拽连线、删除边、只读、键盘、移动端、暗色
- 视觉：1440×900、1280×900、390×844、浅/深色、200% 缩放

### Acceptance Criteria

- A1 从左侧面板可拖入新步骤；节点在画布上可选择、删除、调整顺序。
- A2 拖拽 source→target 创建依赖；删除边移除依赖；保存回读与后端顺序一致。
- A3 环/自依赖/未知依赖/重复编码定位到节点并阻止保存。
- A4 节点配置只在 Inspector；节点卡片不堆参数。
- A5 键盘可完成选择、打开 Inspector、新增/删除/上下移动。
- A6 390×844 可用；不出现页面级横向滚动；暗色/200%/reduced motion 通过。
- A7 未复制 Base 源码；`check:shared-drift` / `test:business-overlay` 通过。

## Linkage

- Task ID: `2026-12-14-ops-deploy-template-drag-canvas`
- Task Manifest: `.harness/tasks/2026-12-14-ops-deploy-template-drag-canvas/manifest.json`
- Evidence Directory: `.harness/evidence/2026-12-14-ops-deploy-template-drag-canvas/`
- Review File: `.harness/evidence/2026-12-14-ops-deploy-template-drag-canvas/review.md`
- Plan References: workspace docs/ui-ux-overhaul-phase0/03-deploy-workflow-design.md; workspace docs/ui-ux-overhaul-phase0/04-graphstage-technology-selection.md; workspace docs/ui-ux-overhaul-phase0/07-decision-log.md
- OpenSpec Change: none
- Superpowers Plan: none

## Evidence Required

- 正式 Foundation 版本与共享漂移/overlay 回执。
- 单测、Playwright、构建、type-check/lint 回执。
- 桌面/窄屏/暗色截图与拖拽/键盘交互记录。
- 独立 L2 评审。

## Human Gates

- 维护者验收模板拖拽画布的视觉与交互。
- 维护者确认 Foundation 版本与 Ops 基线切换。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] GraphStage Foundation release consumed
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Visual evidence captured
- [x] Maintainer acceptance (recorded 2026-12-15)
