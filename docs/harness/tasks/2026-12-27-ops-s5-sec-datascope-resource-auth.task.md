---
title: S5 SEC-003 DataScope 与资源级授权验收任务包
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-datascope-resource-auth/intake-card.md
---

# Task Packet: 2026-12-27-ops-s5-sec-datascope-resource-auth

## Goal

按路线图 S5 SEC-003 验收 DataScope 与资源级授权：盘点部门/仅本人/全部/降级数据范围在业务模块的消费，运行 13 个 business 包 + deploy 包范围/隔离/权限定向 Go 测试，形成验收矩阵、显式 gap、评审核验收报告；不修改产品代码与共享契约。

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
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `.harness/tasks/2026-12-27-ops-s5-sec-datascope-resource-auth/intake-card.md`

## Scope

### In

- 盘点并实跑 DataScope/租户/资源授权在 bizscope、service、cmdb（含 host/remote/agent/schedule）、k8s、observability、filedist、argocd、modulegovernance、deploy 的边界测试。
- 覆盖部门与子部门范围、仅本人范围、全部/管理员范围、集成禁用降级、跨租户拒绝、列表/详情/导出/目标选择/批量与导入隔离、凭据与任务锁内重检、范围撤销失败关闭。
- 产出验收矩阵、显式 gap、评审核验收报告，更新路线图/父任务/STATUS/TASK_INDEX。

### Out

- 修改 DataScope/租户共享契约、权限键/角色矩阵、产品代码、Base、`backend/modules/system/**`、`foundation-release.lock.json`、已发布迁移、历史归档 evidence、`.pr-body-sonar2.md`。
- 替代 SEC-004～SEC-010 的远程执行、秘密治理、文件/录屏、输入安全、审计完整性、负向无副作用矩阵与风险接受。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s5-sec-datascope-resource-auth/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s5-sec-datascope-resource-auth.task.md`
- `.harness/evidence/2026-12-27-ops-s5-sec-datascope-resource-auth/{commands.json,summary.md,review.md,acceptance-matrix.md,go-test-datascope.log,go-test-deploy-scope.log}`
- `docs/reviews/roadmap-2026-12/S5-SEC-003-DATASCOPE-RESOURCE-AUTH.md`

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

- 不修改产品代码，复用既有 DataScope/租户/资源授权测试。
- 定向测试使用 `-run 'Scope|Isolation|Tenant|Permission|Forbidden|Denied|OutOfScope|CrossTenant'`；凭据由 `.tmp/run-with-env.mjs` 按 `.env.local` 变量名注入。
- 单测/测试库覆盖不等价于真实多租户浏览器端到端；显式 gap 已在矩阵登记。

## Verification Plan

- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Scope|Isolation|Tenant|Permission|Forbidden|Denied|OutOfScope|CrossTenant' ./modules/business/bizscope ./modules/business/service ./modules/business/cmdb ./modules/business/cmdb/host ./modules/business/cmdb/remote ./modules/business/cmdb/agent ./modules/business/cmdb/schedule ./modules/business/k8s ./modules/business/k8s/rbac ./modules/business/observability ./modules/business/filedist ./modules/business/cicd/argocd ./modules/business/modulegovernance`
- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Scope|Isolation|Tenant|Permission|Forbidden|Denied|OutOfScope|CrossTenant' ./modules/business/deploy`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s5-sec-datascope-resource-auth.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-datascope-resource-auth/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-datascope-resource-auth/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s5-sec-datascope-resource-auth`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s5-sec-datascope-resource-auth/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s5-sec-datascope-resource-auth/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s5-sec-datascope-resource-auth/`
- Review File: `.harness/evidence/2026-12-27-ops-s5-sec-datascope-resource-auth/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s5-sec-datascope-resource-auth/plan.md`, `.harness/tasks/2026-12-27-ops-s5-sec-datascope-resource-auth/EXECUTION_QUEUE.md`

## Evidence Required

- `go-test-datascope.log`（13 包定向范围/隔离/权限测试 PASS）、`go-test-deploy-scope.log`（deploy 定向范围/租户/隔离测试 PASS）。
- `acceptance-matrix.md`、`S5-SEC-003-DATASCOPE-RESOURCE-AUTH.md`、`commands.json`/`summary.md`/`review.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 无中途 Gate；真实全角色浏览器端到端、真实外部依赖与后续 SEC 安全风险接受按维护者验收推进。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
