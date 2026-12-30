---
title: 权限合同 22 warning 与审计覆盖 74 warning 分类 triage（NEXT-302）
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/architecture/module-governance/capability-contract-matrix.md
  - .harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md
---

# Task Packet: 2026-12-30-ops-next-302-warning-triage

## Goal

逐条分类权限合同 22 条 warning 与审计覆盖 74 条 warning；修复 Ops business 侧低风险真实缺口（写 handler 缺失语义审计元数据），附带修复旧集成 ID 测试遗留；Base 共享项单独登记，不修改 Base 或降低 checker 严格度。

## Primary Layer

business/*

## Dependency Layers

- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/reviews/roadmap-2026-12/S5-SEC-002-PERMISSION-MATRIX.md`
- `docs/reviews/roadmap-2026-12/S5-SEC-008-AUDIT-INTEGRITY.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`

## Scope

### In

- 输出 `permission-warning-triage.md`（22 条逐条分类）与 `audit-warning-triage.md`（74 条逐条分类与修复后计数）。
- Deploy（凭据 CRUD、包/模板导入）、FileDist（存储/分片上传/文件/任务写操作）、Observability（保存视图/查询历史删除）与 Applications 写 handler 增加 `common.SetAuditMetadata`。
- 修复 `applications/dependency_gate_test.go` 旧集成 ID `service.cmdb.host` → `applications.cmdb.host`。
- 同步队列、STATUS、任务索引与 evidence。

### Out

- 不修改 Base 仓库、system 域文件或继承共享 auth 文件。
- 不修改权限码、菜单、API、数据库、i18n、UI；不修改共享 checker 脚本或降低严格度。
- 不伪造 CGO `-race` 通过。

## Expected Files

### Create

- `.harness/tasks/2026-12-30-ops-next-302-warning-triage/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-30-ops-next-302-warning-triage.task.md`
- `.harness/evidence/2026-12-30-ops-next-302-warning-triage/{summary.md,review.md,test-log.md,permission-warning-triage.md,audit-warning-triage.md,audit-coverage-before.json,audit-coverage-after.log,permission-contract.log}`

### Modify

- `backend/modules/business/applications/handler.go`
- `backend/modules/business/applications/dependency_gate_test.go`
- `backend/modules/business/deploy/deploy_handler.go`
- `backend/modules/business/filedist/filedist_handler.go`
- `backend/modules/business/observability/query_workspace_handler.go`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`
- `.harness/STATUS.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- `OperationLogMiddleware` 已对全部写路由记录 metadata-only 审计；缺 `SetAuditMetadata` 仅导致标题退化为路由模板，因此属低风险语义标题缺口。
- 共享 `check-audit-coverage.mjs` 与 `check-permission-contract.mjs` 与 Base 同文件，未修改；applications 小写 handler 名称仍报 could not be identified，登记 Base-first。
- 未修改任何权限码或权限语义；未改变只读 POST（query/preview/dry-run/probe/restore intent）的审计标题。
- `h.sync`/`h.delete` 委托 helper 已设置 k8s storage 审计标题，checker 仅检查 handler 本体故计为误报。

## Verification Plan

- `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-30-ops-next-302-warning-triage/intake-card.md --profile pantheon`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs docs/harness/tasks/2026-12-30-ops-next-302-warning-triage.task.md`
- `cd backend && go build ./... && go vet ./modules/business/applications/ ./modules/business/deploy/ ./modules/business/filedist/ ./modules/business/observability/ ./modules/business/k8s/storage/`
- `node scripts/harness/check-permission-contract.mjs --root . --strict`
- `node scripts/harness/check-audit-coverage.mjs --root .. --strict`
- `go test -count=1 ./modules/business/applications/ ./modules/business/filedist/ ./modules/business/k8s/storage/ ./modules/business/observability/`
- `go test -count=1 ./modules/business/deploy/ -run 'TestDeployPackageImportAndExport|TestDeployCredential|TestCredential|TestCSVImportValidationRejectsDirtyBatchWithoutDBWrite|TestDeployTenantIsolationAcrossPackagesTemplatesCredentialsAndTasks'`

## Evidence Required

- 权限 22 条与审计 74 条逐条 triage 表。
- 审计 warning 修复前后计数（74 → 47）与权限 warning 保持 0 finding/22 warning。
- 受影响 Go 包测试、build/vet、边界检查日志。
- 本机 CGO `-race` 环境缺口沿用既有登记。

## Human Gates

- 无外部生产 Gate；维护者最终验收确认 triage 分类与 Base-first 登记。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-30-ops-next-302-warning-triage`
- Task Manifest: `.harness/tasks/2026-12-30-ops-next-302-warning-triage/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-30-ops-next-302-warning-triage/review.md`
- Plan References: `.harness/tasks/2026-12-30-ops-next-302-warning-triage/plan.md`, `.harness/tasks/2026-12-30-ops-next-302-warning-triage/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-30-ops-next-302-warning-triage/`
