---
title: S5 SEC-001 身份与租户上下文传播验收任务包
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-context-propagation/intake-card.md
---

# Task Packet: 2026-12-27-ops-s5-sec-context-propagation

## Goal

按路线图 S5 SEC-001 验证同步调用、异步任务、事件消费和后台任务中的操作者、租户与请求上下文传播：复用既有 `tenant`、DataScope、审计元数据和 `WithTenantContext` 契约，运行跨模块 Go 测试与 CGO `-race` 子集，形成验收矩阵、实跑证据、显式 gap 与验收报告；发现真实缺陷时最小修复并留证。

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
- `.harness/tasks/2026-12-27-ops-s5-sec-context-propagation/intake-card.md`

## Scope

### In

- 盘点并验证同步调用（handler→service/DataScope/审计）、异步任务（克隆 `WithTenantContext`、恢复租户、取消上下文）、事件消费（ArgoCD webhook、CMDB remote event）、后台任务（schedule/agent/reconciler/observability）中的操作者、租户和请求上下文。
- 运行 19 个相关 Go 包测试（487 个测试函数）、deploy 定向上下文/租户测试，以及 6 个上下文相关包 CGO `-race` 子集。
- 写 SEC-001 验收矩阵、显式 gap、证据/评审与报告，更新路线图与父总任务状态。

### Out

- 新增鉴权/租户框架或修改共享契约；修复 SEC-002～SEC-010 范围项。
- 修改 Base、`backend/modules/system/**`、`foundation-release.lock.json`、已发布迁移、历史归档 evidence、`.pr-body-sonar2.md`。
- 为通过验收而 Mock 外部依赖或降低门禁。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s5-sec-context-propagation/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s5-sec-context-propagation.task.md`
- `.harness/evidence/2026-12-27-ops-s5-sec-context-propagation/{commands.json,summary.md,review.md,acceptance-matrix.md,go-test.log,go-test-extra.log,go-test-deploy-scope.log,go-test-race.log}`
- `docs/reviews/roadmap-2026-12/S5-SEC-001-CONTEXT-PROPAGATION.md`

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

- 测试命令通过 `.tmp/run-with-env.mjs` 从 `.env.local` 按变量名注入凭据，不打印凭据。
- 验收以既有实现和测试为准；不得将单测覆盖夸大为真实多实例或多租户浏览器端到端验证。
- 请求追踪/关联 ID 在异步与后台任务中的统一传播如未实现，按显式 gap 登记，不伪造。

## Verification Plan

- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 15m ./modules/business/bizscope/... ./modules/business/service/... ./modules/business/cmdb/agent/... ./modules/business/cmdb/batch/... ./modules/business/cmdb/command/... ./modules/business/cmdb/filemanager/... ./modules/business/cmdb/remote/... ./modules/business/cmdb/schedule/... ./modules/business/cmdb/webshell/... ./modules/business/cicd/argocd/... ./modules/business/filedist/... ./modules/business/k8s/rbac/... ./modules/business/k8s/pkg/... ./modules/business/k8s/release/... ./modules/business/observability/...`
- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m ./modules/business/cmdb ./modules/business/cmdb/host ./modules/business/credential/... ./modules/business/secrets/...`
- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 300s ./modules/business/deploy -run '^(TestAsyncRecoveryKeepsOriginatingTenant|TestDeployTenantIsolationAcrossPackagesTemplatesCredentialsAndTasks|TestDeployCompatModeKeepsTenantZeroPopulation|TestTaskWritesRejectOutOfScopeWithoutMutation|TestResumeScopeRevocationBetweenClaimAndExecute|TestTaskCommandScopeAndContext|TestDeployCredentialStartRequiresMatchingBusinessScope)$'`
- `CGO_ENABLED=1 go test -race -count=1 -timeout 10m ./modules/business/k8s/rbac ./modules/business/k8s/pkg ./modules/business/cmdb/remote ./modules/business/credential ./modules/business/secrets ./modules/business/bizscope`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s5-sec-context-propagation.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-context-propagation/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-context-propagation/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s5-sec-context-propagation`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s5-sec-context-propagation/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s5-sec-context-propagation/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s5-sec-context-propagation/`
- Review File: `.harness/evidence/2026-12-27-ops-s5-sec-context-propagation/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s5-sec-context-propagation/plan.md`, `.harness/tasks/2026-12-27-ops-s5-sec-context-propagation/EXECUTION_QUEUE.md`

## Evidence Required

- `go-test.log`（19 包 487 测试函数 PASS）、`go-test-extra.log`（cmdb/cmdb host/credential/secrets PASS）、`go-test-deploy-scope.log`（deploy 定向上下文/租户测试 PASS）、`go-test-race.log`（6 包 CGO -race PASS）。
- `acceptance-matrix.md`、`S5-SEC-001-CONTEXT-PROPAGATION.md`、`commands.json`/`summary.md`/`review.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 无中途 Gate；S5 SEC-002～SEC-010 的后续范围与最终风险接受按维护者验收推进。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
