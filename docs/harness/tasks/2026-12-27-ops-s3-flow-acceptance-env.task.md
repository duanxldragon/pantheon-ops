---
title: S3 FLOW-001 黄金路径与业务验收环境定义任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md
  - .harness/tasks/2026-12-27-ops-s3-flow-acceptance-env/intake-card.md
---

# Task Packet: 2026-12-27-ops-s3-flow-acceptance-env

## Goal

定义 Pantheon Ops 四条黄金路径的验收环境、测试租户/角色、测试主机/集群、服务样例、部署包与可观测性数据源，探测当前环境并登记缺失项与清理/隔离规则，作为 FLOW-002～022 的输入。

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
- `.harness/tasks/2026-12-27-ops-s3-flow-acceptance-env/intake-card.md`

## Scope

### In

- 定义主机监控、K8s、Deploy、告警四条黄金路径的验收环境与前置条件。
- 定义测试租户/角色/主机/集群/服务样例/部署包/可观测性数据源与清理规则。
- 只读探测当前环境并输出可用/缺失矩阵。

### Out

- 执行 FLOW-002～022 的实现或 E2E 验收。
- 修改产品代码/API/DB/权限/i18n/Base；写入生产数据或创建外部集群。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s3-flow-acceptance-env/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s3-flow-acceptance-env.task.md`
- `.harness/evidence/2026-12-27-ops-s3-flow-acceptance-env/{commands.json,summary.md,review.md,env-probe.json}`
- `docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md`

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

- 环境探测只输出可用性状态，不输出地址/密码/Token/DSN/密钥。
- 缺失数据源/集群登记为显式 gap；后续验收不得用 Mock/假数据代替。
- 测试数据使用唯一前缀与隔离资源，可清理且不影响生产。

## Verification Plan

- `node .tmp/flow001-env-probe.mjs`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s3-flow-acceptance-env.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s3-flow-acceptance-env/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s3-flow-acceptance-env/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s3-flow-acceptance-env`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s3-flow-acceptance-env/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s3-flow-acceptance-env/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s3-flow-acceptance-env/`
- Review File: `.harness/evidence/2026-12-27-ops-s3-flow-acceptance-env/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s3-flow-acceptance-env/plan.md`, `.harness/tasks/2026-12-27-ops-s3-flow-acceptance-env/EXECUTION_QUEUE.md`

## Evidence Required

- `S3-FLOW-001-ENVIRONMENT.md` 环境矩阵与清理规则。
- `env-probe.json` 只读探测结果。
- `commands.json`/`summary.md`/`review.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 维护者确认外部数据源/K8s 配置是否提供或作为 RC1 限制，并确认后续 FLOW 执行环境。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
