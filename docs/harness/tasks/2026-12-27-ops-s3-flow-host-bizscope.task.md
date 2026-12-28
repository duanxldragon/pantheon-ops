---
title: S3 FLOW-002 主机到业务域关联闭环任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-002-HOST-BIZSCOPE.md
  - .harness/tasks/2026-12-27-ops-s3-flow-host-bizscope/intake-card.md
---

# Task Packet: 2026-12-27-ops-s3-flow-host-bizscope

## Goal

验证真实主机创建、业务域创建、主机绑定/解绑业务域、业务域成员与服务目录可见、清理的黄金路径起点，并登记验收结果与 gap。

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
- `docs/reviews/roadmap-2026-12/S3-FLOW-002-HOST-BIZSCOPE.md`
- `.harness/tasks/2026-12-27-ops-s3-flow-host-bizscope/intake-card.md`

## Scope

### In

- 真实后端验证主机创建→业务域创建→主机绑定业务域→应用/服务/实例引用业务域→前端服务目录可见→解绑/删除清理。
- 归档 verify-slice --scope service 报告/日志与单测隔离覆盖说明。

### Out

- FLOW-003 及以后任务；修改产品代码/API/DB/权限/i18n/Base；生产写操作。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s3-flow-host-bizscope/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s3-flow-host-bizscope.task.md`
- `.harness/evidence/2026-12-27-ops-s3-flow-host-bizscope/{verify-slice-service-report.json,verify-slice-service.log,commands.json,summary.md,review.md}`
- `docs/reviews/roadmap-2026-12/S3-FLOW-002-HOST-BIZSCOPE.md`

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

- 复用既有真实后端 service smoke 的 catalog lifecycle 用例与 API 清理；不新增测试前缀外的数据。
- 验收只记录真实执行结果，不把历史证据或单测冒充浏览器/真实后端路径。

## Verification Plan

- `node scripts/verify-slice.mjs --infra local --scope service --report .harness/evidence/2026-12-27-ops-s3-flow-host-bizscope/verify-slice-service-report.json`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s3-flow-host-bizscope.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s3-flow-host-bizscope/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s3-flow-host-bizscope/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s3-flow-host-bizscope`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s3-flow-host-bizscope/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s3-flow-host-bizscope/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s3-flow-host-bizscope/`
- Review File: `.harness/evidence/2026-12-27-ops-s3-flow-host-bizscope/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s3-flow-host-bizscope/plan.md`, `.harness/tasks/2026-12-27-ops-s3-flow-host-bizscope/EXECUTION_QUEUE.md`

## Evidence Required

- `verify-slice-service-report.json` / `.log`（17 步含真实后端 smoke 22/22）。
- `S3-FLOW-002-HOST-BIZSCOPE.md`、`commands.json`/`summary.md`/`review.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 无中途 Gate；后续依赖外部数据源/K8s 的任务按 FLOW-001 环境矩阵由维护者确认。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
