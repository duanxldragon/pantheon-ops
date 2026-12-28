---
title: S3 FLOW-005～022 核心业务闭环真实环境验收任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-28
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-005-022-ACCEPTANCE.md
  - .harness/tasks/2026-12-28-ops-s3-flow-live-acceptance/intake-card.md
---

# Task Packet: 2026-12-28-ops-s3-flow-live-acceptance

## Goal

按维护者决定补齐路线图 S3 FLOW-005～022：在隔离后端 + 115 真实 K8s/ArgoCD/Prometheus/Loki/Tempo 环境验收 Deploy、主机监控、K8s、告警闭环，修复验收发现的真实缺陷并登记产品缺口。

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
- `docs/reviews/roadmap-2026-12/S3-FLOW-005-022-ACCEPTANCE.md`
- `.harness/tasks/2026-12-28-ops-s3-flow-live-acceptance/intake-card.md`

## Scope

### In

- FLOW-005/006/015～020 Deploy 闭环验收。
- FLOW-007/008 主机监控闭环验收。
- FLOW-009～014 K8s/ArgoCD 闭环验收（含异常场景）。
- FLOW-021/022 告警与日志/链路关联验收。
- 修复验收发现的真实缺陷并补回归测试。

### Out

- 修改 pantheon-base；生产写入；新增菜单/权限/迁移/i18n；向 115 写入持久资源。

## Expected Files

### Create

- `.harness/tasks/2026-12-28-ops-s3-flow-live-acceptance/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-28-ops-s3-flow-live-acceptance.task.md`
- `.harness/evidence/2026-12-28-ops-s3-flow-live-acceptance/{commands.json,summary.md,review.md,acceptance-matrix.md,go-targeted-tests.log}`
- `docs/reviews/roadmap-2026-12/S3-FLOW-005-022-ACCEPTANCE.md`

### Modify

- `backend/modules/business/service/state.go`
- `backend/modules/business/service/service_test.go`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移文件
- 历史归档 evidence
- `.pr-body-sonar2.md`

## Implementation Notes

- 真实环境：115 k3s v1.37.2+k3s1、Argo CD v3.1.7、Prometheus/Loki/Tempo（凭据仅从被忽略 `.env.local` 读取）。
- 所有测试数据使用 `flow-extra-*`/`flow-live-*` 前缀并在清理阶段删除；临时 MySQL 库 DROP。
- 诚实登记 Partial/gap：不得用假数据或静默跳过冒充通过。

## Verification Plan

- `node .tmp/flow-live-run.mjs .tmp/flow-live-deploy2 deploy`
- `node .tmp/flow-live-extra.mjs .tmp/flow-live-extra2 deploy --rebuild`
- `node .tmp/flow-live-extra.mjs .tmp/flow-live-extra deploy,alert`
- `node .tmp/flow-live-extra.mjs .tmp/flow-live-extra4 hostflow,k8sneg`
- `go test` 定向回归（见 `go-targeted-tests.log`）
- `check-task-packet` / `check-evidence --strict` / `check-review --strict`

## Linkage

- Task ID: `2026-12-28-ops-s3-flow-live-acceptance`
- Task Manifest: `.harness/tasks/2026-12-28-ops-s3-flow-live-acceptance/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-28-ops-s3-flow-live-acceptance/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-28-ops-s3-flow-live-acceptance/`
- Review File: `.harness/evidence/2026-12-28-ops-s3-flow-live-acceptance/review.md`
- Plan References: `.harness/tasks/2026-12-28-ops-s3-flow-live-acceptance/plan.md`, `.harness/tasks/2026-12-28-ops-s3-flow-live-acceptance/EXECUTION_QUEUE.md`

## Evidence Required

- live result JSON + smoke logs + targeted Go test log + acceptance matrix + summary/review + ROADMAP report。

## Human Gates

- 维护者 intake 已确认范围与决策（见 intake-card Open Questions: none）；最终验收由维护者完成。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
