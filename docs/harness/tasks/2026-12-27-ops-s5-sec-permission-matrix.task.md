---
title: S5 SEC-002 角色与业务权限矩阵验收任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-permission-matrix/intake-card.md
---

# Task Packet: 2026-12-27-ops-s5-sec-permission-matrix

## Goal

按路线图 S5 SEC-002 建立 CMDB、Service、Deploy、K8s、Observability、FileDist 等业务域权限矩阵（读、写、执行、审批、下载、管理），运行权限合同严格检查、12 包 22 项既有 Go 权限测试与前端 `checkPermission` 单测，显式登记 warning 与未覆盖 gap，并产出验收报告与评审。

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
  - maintainability
  - architecture-fitness
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `.harness/tasks/2026-12-27-ops-s5-sec-permission-matrix/intake-card.md`

## Scope

### In

- 盘点并记录 CMDB、Service、Deploy、K8s、Observability、FileDist 及相邻业务域权限键和动作类别。
- 运行 `npm run check:harness-permission-contract`（strict）、权限路由/种子/动作隔离/下载双权限相关 Go 测试、前端 `checkPermission` 单测。
- 记录 22 条权限警告、跨角色全矩阵未实跑、无独立评审等 gap。

### Out

- 新增/修改权限码、角色、菜单、i18n 或共享契约；修改 Base、`backend/modules/system/**`、`foundation-release.lock.json`、已发布迁移、历史归档 evidence、`.pr-body-sonar2.md`。
- 替代 SEC-003～SEC-010 的 DataScope/远程执行/秘密治理/文件录屏/输入安全/审计完整性/负向无副作用/风险接受。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s5-sec-permission-matrix/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s5-sec-permission-matrix.task.md`
- `.harness/evidence/2026-12-27-ops-s5-sec-permission-matrix/{commands.json,summary.md,review.md,permission-matrix.md,go-test.log,permission-contract.log,frontend-checkPermission.log}`
- `docs/reviews/roadmap-2026-12/S5-SEC-002-PERMISSION-MATRIX.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `.harness/tasks/2026-12-26-ops-roadmap-program/EXECUTION_QUEUE.md`
- `.harness/evidence/2026-12-26-ops-roadmap-program/summary.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移文件
- 历史归档 evidence
- `.pr-body-sonar2.md`

## Implementation Notes

- 本切片不修改任何权限码/角色/菜单/seed，矩阵以当前代码与测试为准。
- 权限合同检查 strict 必须 0 finding；22 条 warning 逐条列为后续审视项，不静默忽略。
- 凭据由 `.tmp/run-with-env.mjs` 按 `.env.local` 变量名注入，不打印/落盘。

## Verification Plan

- `npm run check:harness-permission-contract`
- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m ./modules/business/cmdb ./modules/business/cmdb/remote ./modules/business/cmdb/agent ./modules/business/cmdb/schedule ./modules/business/cmdb/script ./modules/business/deploy ./modules/business/filedist ./modules/business/k8s ./modules/business/observability ./modules/business/service ./modules/business/cicd/argocd ./modules/business/modulegovernance -run '<22 permission tests>'`
- `cd frontend && npx vitest run tests/unit/core/permission/checkPermission.test.ts`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s5-sec-permission-matrix.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-permission-matrix/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-permission-matrix/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s5-sec-permission-matrix`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s5-sec-permission-matrix/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s5-sec-permission-matrix/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s5-sec-permission-matrix/`
- Review File: `.harness/evidence/2026-12-27-ops-s5-sec-permission-matrix/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s5-sec-permission-matrix/plan.md`, `.harness/tasks/2026-12-27-ops-s5-sec-permission-matrix/EXECUTION_QUEUE.md`

## Evidence Required

- `permission-contract.log`（strict 0 findings/22 warnings）、`go-test.log`（12 包 22 项权限测试 PASS）、`frontend-checkPermission.log`（6 用例 PASS）。
- `permission-matrix.md`、`S5-SEC-002-PERMISSION-MATRIX.md`、`commands.json`/`summary.md`/`review.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 22 条权限 warning 中 legacy Type F list 权限与 list 权限近动作文案的审视由维护者/后续 SEC 条目决策；本切片不改变既有权限语义。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
