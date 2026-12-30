---
title: 收口 Deploy 对 CMDB 包的遗留类型别名依赖（ARCH-F-10）
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/architecture/module-governance/2026-12-29-architecture-corrections.md
  - docs/architecture/module-governance/capability-contract-matrix.md
---

# Task Packet: 2026-12-29-ops-next-204-deploy-cmdb-alias-removal

## Goal

关闭 ARCH-F-10：把 Deploy 使用的 CMDB 目标选择/回写 DTO、接口与错误 alias 统一从 `business/capability` 消费，并通过 `DeployReadCapabilityBinder` 去掉 Deploy 生产代码构造 `cmdb.NewDeployCMDBCapability` 的包级 import，使 Deploy 生产代码 0 个 `deploy -> cmdb` import。

## Primary Layer

business/*

## Dependency Layers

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
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `docs/architecture/module-governance/2026-12-29-architecture-corrections.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`

## Scope

### In

- `business/capability` 增加 `DeployReadCapabilityBinder`，CMDB 实现 `BindReadDatabase`。
- Deploy 生产代码改用 `business/capability` 别名和错误，移除 `business/cmdb` import。
- CMDB 侧保留全部历史兼容 alias。
- 治理文档、任务队列、STATUS 与 evidence 同步。

### Out

- 不修改 Deploy/CMDB 业务行为、API、权限、数据库迁移、i18n、UI。
- 不删除 CMDB 兼容 alias。
- 不修改 Base 共享文件，不触碰 `k8s/service`。

## Expected Files

### Create

- `.harness/tasks/2026-12-29-ops-next-204-deploy-cmdb-alias-removal/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-29-ops-next-204-deploy-cmdb-alias-removal.task.md`
- `.harness/evidence/2026-12-29-ops-next-204-deploy-cmdb-alias-removal/{summary.md,review.md,test-log.md}`

### Modify

- `backend/modules/business/capability/target_selection.go`
- `backend/modules/business/cmdb/capability.go`
- `backend/modules/business/cmdb/target_selection.go`
- `backend/modules/business/deploy/{attempt_ownership,deploy_handler,deploy_service,target_selection,task_command,task_preview}.go`
- `docs/architecture/module-governance/2026-12-29-architecture-corrections.md`
- `docs/architecture/module-governance/capability-contract-matrix.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`
- `.harness/STATUS.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- `BindReadDatabase` 返回绑定到请求 DB 的读视图，不启用 ownership lock；与旧发现路径的新建 capability 回退语义一致。
- 测试文件继续使用 `cmdb.NewDeployCMDBCapability` 构造真实 owner capability；验收只约束生产代码包级 import。
- 既有 `business.cmdb.selection.*` 错误 key 与 `business.cmdb.selection.notConfigured` 语义不变。

## Verification Plan

- `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-29-ops-next-204-deploy-cmdb-alias-removal/intake-card.md --profile pantheon`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs docs/harness/tasks/2026-12-29-ops-next-204-deploy-cmdb-alias-removal.task.md`
- `go build ./...`
- `node scripts/check-business-module-boundaries.mjs`
- `node scripts/harness/check-boundaries.mjs --strict --repo pantheon-ops --baseline config/boundary-baseline.json`
- `go test -count=1 ./modules/business/cmdb/ ./modules/business/opsinit/`
- `go test -count=1 ./modules/business/deploy/ -run 'TestSelected|TestPreview|TestCanceledSelection|TestOwnershipStartDiscovery|TestServiceTransaction'`

## Evidence Required

- 生产代码 `deploy -> cmdb` import 为 0 的 grep 结果与编译日志。
- 业务边界、strict boundary、CMDB/OpsInit 全包、Deploy 定向测试日志。
- 本机 CGO `-race` 环境缺口说明（不伪造通过）。

## Human Gates

- 无 UI 或外部生产 Gate；维护者最终验收确认接口重构边界与未完成的 `-race` gap。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-29-ops-next-204-deploy-cmdb-alias-removal`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-204-deploy-cmdb-alias-removal/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-29-ops-next-204-deploy-cmdb-alias-removal/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-next-204-deploy-cmdb-alias-removal/plan.md`, `.harness/tasks/2026-12-29-ops-next-204-deploy-cmdb-alias-removal/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-204-deploy-cmdb-alias-removal/`
