---
title: 导航信息架构与菜单分组
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md
---

# Task Packet: 2026-12-29-ops-next-105-navigation-ia

## Goal

使用系统菜单 `M` 目录节点组织资源管理与应用交付场景，同时保留既有菜单 ID、角色授权、权限 key 和页面路由。

## Primary Layer

business/*

## Dependency Layers

- platform
- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`
- `.harness/tasks/2026-12-29-ops-next-105-navigation-ia/intake-card.md`

## Scope

### In

- `business.navigation` 纯菜单装配层。
- `Resource Management` 与 `Application Delivery` 两个 M 目录。
- CMDB/Kubernetes、Applications/Deploy/ArgoCD 既有菜单的父级重挂接。
- 五语言目录标题、幂等 seed、权限祖先和空目录隐藏。

### Out

- 不修改权限 key、API group、业务表、旧应用路由、Base 或 k8s/service。
- 不注册新的模块治理实体，不新增业务 API 或页面。

## Expected Files

### Create

- `backend/modules/business/navigation/**`
- `.harness/evidence/2026-12-29-ops-next-105-navigation-ia/**`

### Modify

- `backend/modules/business/business.go`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- M 节点由 `business.navigation` 持有，不进入模块治理 Catalog，因此目录不会随单个业务模块禁用而错误拥有其他模块。
- 只更新现有子节点的 `parent_id`，不重建或删除 menu row；既有角色绑定和权限值保持不变。
- seed 根据可见非 F 子项刷新目录 `is_visible`，避免空目录出现在导航树；受限角色的祖先补全继续由系统菜单服务处理。

## Verification Plan

- `go test ./modules/business/navigation`
- `go test ./modules/business/...`
- `npm run check:ui-quality-gate`
- `npm run check:business-overlay`
- `git diff --check`

## Evidence Required

- 菜单 seed 幂等、父级重挂接、menu ID/role binding 保留、空目录隐藏测试日志。
- 前端质量门禁结果；未启动浏览器时明确记录未提供截图，不声称视觉验收完成。

## Human Gates

- 维护者确认资源管理与应用交付目录命名；本切片不改变既有权限与 URL 合同。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-29-ops-next-105-navigation-ia`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-105-navigation-ia/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-29-ops-next-105-navigation-ia/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-next-105-navigation-ia/plan.md`, `.harness/tasks/2026-12-29-ops-next-105-navigation-ia/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-105-navigation-ia/`
