---
title: "Ops 部署模板工作台与 Foundation v0.22.0"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-12-15
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md
---

# Task Packet: 2026-12-11-ops-v0220-template-workbench

## Goal

部署人员可以在画布上配置、排序和保存模板步骤，返回列表时保留筛选。Ops 暂存树从官方 Foundation `pantheon-base-v0.22.0` 的 `e443f385621e0308f852bd9301b60dcb0e3f9471` 重建。

## Primary Layer

inheritance-sync

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base-v0.22.0` (`e443f385621e0308f852bd9301b60dcb0e3f9471`)
- Downstream Consumers: `none`
- Sync Expectation: `required`
- Release Requirement: `foundation-release`

## Dependency Layers

- `business/deploy`
- `platform`

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md`
- `DESIGN.md`

## Scope

### In

- 部署模板列表、新建与编辑工作台、画布和步骤配置。
- 模板与软件组件权限分离。目录不可读时保留已保存的组件绑定和步骤参数。
- 五种语言的业务文案和浏览器回归。共享 UI 从官方 Base 快照继承。

### Out

- 其他业务页改版、生产资源、权限码、数据库迁移和部署 API 变更。
- **拖拽连线画布**：本任务交付的是“列表 + 全屏工作台 + 自动分层画布 + Inspector 表单”，不包含节点面板拖入、拖拽连线、缩放/平移。维护者 2026-12-14 确认拖拽为硬需求，由后续任务 `2026-12-14-ops-deploy-template-drag-canvas` 承接；本任务保持为基线，不因后续任务改写已完成范围。

## Expected Files

### Create

- `frontend/src/modules/business/deploy/template/deploy-template-workbench.css`
- `.harness/tasks/2026-12-11-ops-v0220-template-workbench/manifest.json`
- `.harness/evidence/2026-12-11-ops-v0220-template-workbench/`

### Modify

- `foundation-release.lock.json`、`VERSION` 和继承文档。
- `frontend/src/modules/business/deploy/template/`、部署本地化资源与部署烟测。

### Do Not Touch

- 业务权限策略、部署 API、生产数据库以及 UI 原型仓库。

## Implementation Notes

复用 `PageContainer`、`TemplateDagCanvas`、已有 DAG 校验、部署模板表单及 API。沿用 `business-overlay.json` 声明的装配路径和生成注册表。

## Verification Plan

- 通过官方发布资产重建，校验 overlay 契约、共享漂移和只读 Go 依赖图。
- 执行 `npm run verify:slice`、完整 Windows CGO `-race`、前端 lint / type-check / unit / build。
- 在隔离后端验证部署 API 和页面，覆盖加载、空列表、失败重试、只读角色、提交中、保存回读和键盘重排。复核 1440×900、1280×900、390×844 及暗色。
- 复核键盘焦点、控件名称、文字状态、减少动态效果及 200% 放大布局。
- 独立复核检查模板权限边界、组件目录不可用时的保存载荷和回读。

## Linkage

- Task ID: `2026-12-11-ops-v0220-template-workbench`
- Task Manifest: `.harness/tasks/2026-12-11-ops-v0220-template-workbench/manifest.json`
- Evidence Directory: `.harness/evidence/2026-12-11-ops-v0220-template-workbench/`
- Review File: `.harness/evidence/2026-12-11-ops-v0220-template-workbench/review.md`
- Change Ref: `none`
- OpenSpec Change: `none`
- Superpowers Plan: `none`
- Plan References: `none`

## Evidence Required

- 官方发行与资产校验、重建及漂移回执。
- Windows CGO `-race`、前端门禁和隔离浏览器测试回执。
- 桌面、窄屏和暗色截图，独立复核记录及待终验项。

## Human Gates

维护者验收部署模板工作台的视觉与交互，并授权切换 Ops 基线。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Maintainer disposition recorded 2026-12-15: abandoned/superseded by newer tasks; no separate baseline switch acceptance required.
