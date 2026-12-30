---
title: Applications 模块全仓引用审计与迁移矩阵
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md
---

# Task Packet: 2026-12-29-ops-next-101-applications-audit

## Goal

建立 Service 到 Applications 的安全迁移矩阵，明确哪些是模块身份可变更项，哪些是旧合同兼容项。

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
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`
- `.harness/tasks/2026-12-29-ops-next-101-applications-audit/intake-card.md`

## Scope

### In

- 审计后端、前端、Overlay、治理、集成、导航、i18n 与文档引用。

### Out

- 明确不触碰 Base、系统域、k8s/service、已发布迁移和表名。

## Expected Files

### Create

- `.harness/evidence/2026-12-29-ops-next-101-applications-audit/audit-matrix.md`

### Modify

- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- 仅记录审计结果与分层迁移边界，不执行产品代码替换。
- 旧权限 key、API group、数据库表名、旧菜单 ID 与兼容路由必须单独列为保留合同。

## Verification Plan

- `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-29-ops-next-101-applications-audit/intake-card.md --profile pantheon`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-29-ops-next-101-applications-audit.task.md`

## Evidence Required

- 审计矩阵、命中路径清单、保留合同清单。

## Human Gates

- NEXT-102 启动前确认迁移矩阵与兼容边界。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-29-ops-next-101-applications-audit`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-101-applications-audit/manifest.json`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-101-applications-audit/`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-29-ops-next-101-applications-audit/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-next-101-applications-audit/plan.md`, `.harness/tasks/2026-12-29-ops-next-101-applications-audit/EXECUTION_QUEUE.md`
