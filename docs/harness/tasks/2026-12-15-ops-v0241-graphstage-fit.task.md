---
title: 消费 pantheon-base-v0.24.1 GraphStage fitView 补丁并移除重挂载 workaround
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-15
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-12-15-ops-v0241-graphstage-fit

## Goal

从官方 Foundation release `pantheon-base-v0.24.1` 重建 Ops overlay，升级 Foundation lock/VERSION；移除模板编辑器为规避 v0.24.0 GraphStage fitView padding 缺陷而添加的“边集合变化重挂载 GraphStage” workaround，改为直接依赖 Base 的 `'5%'` padding 与布局位置变化自动 fit；在真实部署模板画布 Playwright 中验证无需手动缩小即可稳定拖拽连线并刷新视觉证据。

## Primary Layer

business/*

## Dependency Layers

- `business/deploy`
- `inheritance-sync`（官方 Foundation v0.24.1 资产）
- `platform`（共享 GraphStage 行为修复）

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime / i18n
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality
  - maintainability

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` Foundation `pantheon-base-v0.24.1`（patch）
- Downstream Consumers: none
- Sync Expectation: required
- Release Requirement: foundation-release

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`

## Scope

### In

- 通过官方 GitHub release 资产获取并消费 `pantheon-base-v0.24.1`，更新 `foundation-release.lock.json`、`.business-overlay-report.json`、`VERSION`、共享 `GraphStage` 文件和继承锚点。
- 移除 `DeployTemplateList.tsx` 的 GraphStage 重挂载 `key` workaround，保留错误边界 reset key 仅用于只读 fallback 恢复。
- 更新 `template-experience.spec.ts`：移除缩小画布绕过逻辑，改为直接断言 fit 后所有 source/target handles 位于画布内，确认拖拽连线/删边/成环在真实后端可用。
- 重跑 type-check/lint/unit/build、shared drift、overlay、deploy API/pages、template experience，并刷新 1440/1280/390 浅深色与 200% 等效截图证据。
- 记录官方资产校验值与独立 review。

### Out

- 不修改后端 API/数据库/权限/菜单/审计/i18n 合同。
- 不改变部署模板节点/边业务语义、Inspector 表单或 GraphStage 公开 API。
- 不处理本补丁之外的新功能或 `opsinit` in-flight 工作。

## Expected Files

### Create

- `.harness/tasks/2026-12-15-ops-v0241-graphstage-fit/manifest.json`
- `docs/harness/tasks/2026-12-15-ops-v0241-graphstage-fit.task.md`
- `.harness/evidence/2026-12-15-ops-v0241-graphstage-fit/{summary.md,commands.json,review.md}`
- `.harness/evidence/2026-12-15-ops-v0241-graphstage-fit/browser/` 刷新后的模板画布截图

### Modify

- `foundation-release.lock.json`
- `.business-overlay-report.json`
- `VERSION`
- `docs/PROJECT_INHERITANCE.md`
- `frontend/src/components/graph/GraphStage.tsx`（由 Foundation 重建同步）
- `frontend/src/core/layout/index.css`（由 Foundation 重建同步至 Base 快照）
- `frontend/src/i18n/resources/business/{zh-CN,en-US,fr-FR,ja-JP,ko-KR}.ts`（由 overlay 重建同步生成）
- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `frontend/tests/smoke/business/deploy/template-experience.spec.ts`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- 后端 deploy API、migrations、权限码与审计合同
- `opsinit` 未提交工作
- Base 源仓库（仅通过官方 Foundation release 资产消费）

## Implementation Notes

- v0.24.1 修复 Base `GraphStage` 的 `fitView` padding 为 `'5%'` 并基于排序后的节点 id/x/y 签名在布局位置变化时自动 fit；数据-only 更新与节点拖拽落点不会重置视口。
- Ops 不再需要在边集合变化时重挂载 `GraphStage`；移除 `key` 后可保留用户 pan/zoom 状态，并消除每次连线后的整组件重挂载。
- 拖拽连线测试统一通过 `handlesInsideCanvas` 轮询等待 fit 动画稳定，不调用缩小按钮。

## Verification Plan

- `npm run fetch:base-release -- --release pantheon-base-v0.24.1`
- `npm run rebuild:from-base`
- `npm run check:shared-drift`
- `npm run check:business-overlay && npm run test:business-overlay`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- `cd frontend && npm run test:smoke:business:deploy:api`
- `cd frontend && <smoke runner> deploy-pages.spec.ts deploy-credential-pages.spec.ts`
- `cd frontend && <smoke runner> template-experience.spec.ts`
- Visual evidence at 1440×900 / 1280×900 / 390×844 light+dark and 720×450 200%-equivalent.

## Acceptance Criteria

- A1 官方 `pantheon-base-v0.24.1` 资产校验通过，Ops lock/VERSION/rebuild 同步完成且 shared drift 通过。
- A2 GraphStage 重挂载 workaround 已移除，模板编辑器直接使用 Base 自动 fit 与 `'5%'` padding。
- A3 Playwright 无需缩小画布即可拖拽连线/删边并成功保存依赖；所有 handles 位于画布内。
- A4 前端 type-check/lint/unit/build、deploy API/pages、template experience 全通过；五语种 i18n 无回归。
- A5 视觉证据刷新并记录，独立 review 完成，无凭据泄漏。

## Linkage

- Task ID: `2026-12-15-ops-v0241-graphstage-fit`
- Task Manifest: `.harness/tasks/2026-12-15-ops-v0241-graphstage-fit/manifest.json`
- Evidence Directory: `.harness/evidence/2026-12-15-ops-v0241-graphstage-fit/`
- Review File: `.harness/evidence/2026-12-15-ops-v0241-graphstage-fit/review.md`
- Plan References: workspace docs/ui-ux-overhaul-phase0/04-graphstage-technology-selection.md; workspace docs/ui-ux-overhaul-phase0/07-decision-log.md
- OpenSpec Change: none
- Superpowers Plan: none

## Evidence Required

- 官方 Foundation v0.24.1 资产校验/重建结果
- shared drift / overlay / 前端检查 / 真实后端 Playwright / 刷新截图
- findings-first 独立 review

## Human Gates

- 维护者确认 v0.24.1 发布与 Ops 新视觉/拖拽体验验收。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Visual evidence captured
- [x] Maintainer acceptance (recorded 2026-12-15)
