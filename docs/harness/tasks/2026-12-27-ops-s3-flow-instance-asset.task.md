---
title: S3 FLOW-004 Service 实例与 CMDB 资产关联闭环任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-004-INSTANCE-ASSET.md
  - .harness/tasks/2026-12-27-ops-s3-flow-instance-asset/intake-card.md
---

# Task Packet: 2026-12-27-ops-s3-flow-instance-asset

## Goal

验证真实后端下 Service 实例绑定 CMDB 主机（hostId）、实例列表/页面显示主机资产、实例重绑与过期版本处理、API 清理，并登记结果与 gap。

## Primary Layer

business/ops

## Dependency Layers

- platform
- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`
- `docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md`
- `docs/reviews/roadmap-2026-12/S3-FLOW-004-INSTANCE-ASSET.md`
- `.harness/tasks/2026-12-27-ops-s3-flow-instance-asset/intake-card.md`

## Scope

### In

- 真实后端验证 VM 实例绑定 CMDB 主机、实例列表/详情显示主机、重绑与过期版本处理、清理。
- 归档 verify-slice --scope service 报告/日志与结论 gap。

### Out

- FLOW-005 及以后任务；修改产品代码/API/DB/权限/i18n/Base；生产写操作。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s3-flow-instance-asset/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s3-flow-instance-asset.task.md`
- `.harness/evidence/2026-12-27-ops-s3-flow-instance-asset/{verify-slice-service-report.json,verify-slice-service.log,commands.json,summary.md,review.md}`
- `docs/reviews/roadmap-2026-12/S3-FLOW-004-INSTANCE-ASSET.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移文件
- 历史归档 evidence
- `.pr-body-sonar2.md`

## Implementation Notes

- 复用 FLOW-002 同一次真实后端 service 验证结果并将其归档到本任务证据目录。
- 只记录真实执行结果，不把单测或历史证据冒充真实后端路径。

## Verification Plan

- `node scripts/verify-slice.mjs --infra local --scope service --report .harness/evidence/2026-12-27-ops-s3-flow-instance-asset/verify-slice-service-report.json`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s3-flow-instance-asset.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s3-flow-instance-asset/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s3-flow-instance-asset/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s3-flow-instance-asset`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s3-flow-instance-asset/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s3-flow-instance-asset/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s3-flow-instance-asset/`
- Review File: `.harness/evidence/2026-12-27-ops-s3-flow-instance-asset/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s3-flow-instance-asset/plan.md`, `.harness/tasks/2026-12-27-ops-s3-flow-instance-asset/EXECUTION_QUEUE.md`

## Evidence Required

- `verify-slice-service-report.json` / `.log`（17 步含真实后端 smoke 22/22）。
- `S3-FLOW-004-INSTANCE-ASSET.md`、`commands.json`/`summary.md`/`review.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 无中途 Gate；后续依赖外部数据源/K8s 的任务按 FLOW-001 环境矩阵由维护者确认。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
