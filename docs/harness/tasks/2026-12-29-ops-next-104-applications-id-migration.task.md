---
title: Applications 模块治理与集成 ID 兼容迁移
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md
---

# Task Packet: 2026-12-29-ops-next-104-applications-id-migration

## Goal

将模块治理和 Service 相关集成标识迁移到 Applications canonical ID，保证旧记录可读、状态不丢失、冲突 fail-closed、迁移可重复。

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
- `.harness/tasks/2026-12-29-ops-next-104-applications-id-migration/intake-card.md`

## Scope

### In

- `business.service` → `business.applications`
- `service.k8s.target` / `service.cmdb.host` / `service.bizscope.scope` / `deploy.service.state` canonical migration.

### Out

- 不修改权限 key、API group、错误码、业务表、Base 或 k8s/service。

## Expected Files

### Create

- `.harness/evidence/2026-12-29-ops-next-104-applications-id-migration/**`

### Modify

- `backend/modules/business/modulegovernance/**`
- `backend/modules/business/applications/**`
- `backend/modules/business/opsinit/**`
- `backend/modules/business/deploy/**`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- canonical 新 ID 只用于新写入；旧 ID 仅用于兼容读取和一次性迁移。
- 旧/新记录状态冲突必须返回错误并中止事务。

## Verification Plan

- `go test ./modules/business/modulegovernance ./modules/business/applications ./modules/business/opsinit ./modules/business/deploy`
- `npm run check:ui-quality-gate`

## Evidence Required

- 迁移回归测试、冲突失败日志、幂等 replay 结果。

## Human Gates

- 维护者确认旧/新 ID 冲突时 fail-closed 策略。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-29-ops-next-104-applications-id-migration`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-104-applications-id-migration/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-29-ops-next-104-applications-id-migration/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-next-104-applications-id-migration/plan.md`, `.harness/tasks/2026-12-29-ops-next-104-applications-id-migration/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-104-applications-id-migration/`
