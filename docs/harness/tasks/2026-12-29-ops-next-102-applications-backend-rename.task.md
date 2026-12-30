---
title: Applications 后端业务包重命名
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md
---

# Task Packet: 2026-12-29-ops-next-102-applications-backend-rename

## Goal

完成 Ops 后端 Service 业务包到 Applications 的物理目录、Go 包名和内部初始化符号迁移，同时保留现有数据库、权限、API 与错误 key 合同。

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
  - maintainability
  - runtime-quality

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`
- `.harness/tasks/2026-12-29-ops-next-102-applications-backend-rename/intake-card.md`

## Scope

### In

- `backend/modules/business/service/**` → `backend/modules/business/applications/**`
- 更新 opsinit/deploy 的导入与初始化调用。

### Out

- 不修改 `k8s/service/**`，不修改 Base，不做权限/API/表名批量替换。

## Expected Files

### Create

- `backend/modules/business/applications/**`

### Modify

- `backend/modules/business/opsinit/**`
- `backend/modules/business/deploy/**`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/k8s/service/**`
- 已发布迁移文件

## Implementation Notes

- 这是纯后端包/导入重命名；运行时合同 key 保持原值。
- 不把 `business.service` 错误 key、权限 key、API 路径或数据库表名机械改为 applications。

## Verification Plan

- `gofmt -w backend/modules/business/applications backend/modules/business/opsinit backend/modules/business/deploy`
- `go test ./modules/business/applications ./modules/business/opsinit ./modules/business/deploy`

## Evidence Required

- 包路径变更 diff、格式化结果与受影响包测试日志。

## Human Gates

- NEXT-101 审计矩阵通过后启动。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-29-ops-next-102-applications-backend-rename`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-102-applications-backend-rename/manifest.json`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-102-applications-backend-rename/`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-29-ops-next-102-applications-backend-rename/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-next-102-applications-backend-rename/plan.md`, `.harness/tasks/2026-12-29-ops-next-102-applications-backend-rename/EXECUTION_QUEUE.md`
