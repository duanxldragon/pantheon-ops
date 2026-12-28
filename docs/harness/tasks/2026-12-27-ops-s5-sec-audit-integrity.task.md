---
title: S5 SEC-008 审计完整性验收任务包
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-audit-integrity/intake-card.md
---

# Task Packet: 2026-12-27-ops-s5-sec-audit-integrity

## Goal

按路线图 S5 SEC-008 验收审计完整性：实跑跨业务模块审计元数据与不落敏定向测试，并在 workspace 根运行审计覆盖 strict 扫描，产出矩阵、warning 登记、显式 gap 与评审。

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
- `.harness/tasks/2026-12-27-ops-s5-sec-audit-integrity/intake-card.md`

## Scope

### In

- CMDB 远程/下载/脚本/命令/批量/Agent 请求审计 metadata-only 不读取或落盘请求体/令牌。
- Agent/Schedule/Script/FileManager/WebShell/Batch/Command handler 身份验证、归属与审计。
- Deploy 执行/伙伴/凭据元数据/下载脱敏/退役/预览/工作台元数据与脱敏。
- FileDist/Observability/K8s RBAC/Module Governance/ArgoCD 相关审计与秘密脱敏测试。
- workspace 根审计覆盖扫描双仓写路由并登记 findings/warnings。

### Out

- 修改审计/OperationLog 共享契约、中间件、权限码、产品代码、Base、系统域、锁文件、已发布迁移、历史证据。
- 替代 SEC-009/010。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s5-sec-audit-integrity/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s5-sec-audit-integrity.task.md`
- `.harness/evidence/2026-12-27-ops-s5-sec-audit-integrity/{commands.json,summary.md,review.md,acceptance-matrix.md,go-test-audit.log,audit-coverage.log}`
- `docs/reviews/roadmap-2026-12/S5-SEC-008-AUDIT-INTEGRITY.md`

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
- `已发布迁移文件`
- `历史归档 evidence`
- `.pr-body-sonar2.md`

## Implementation Notes

- 不修改产品代码、审计契约或权限语义。
- check-audit-coverage.mjs 设计为在包含 pantheon-base 与 pantheon-ops 的父目录扫描；在子仓直接 --root . 会报 Backend root not found，本轮使用 --root .. 实测。
- 74 warning 作为 advisory 登记，不伪称零 warning；Base 仓警告按 Base-first 留待 Base 仓处理。

## Verification Plan

- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(RemoteAudit|DownloadHandlerPersists|ScriptRoutesAudit|CommandRequestAudit|BatchCommandRequestAudit|AgentReportAudit|AgentHandlerAuth|AgentReportHandlerBearer|ScheduleHandlerAuth|ScheduleRunNowMetadata|ScriptHandlerAuth|FileManagerHandlersRecord|WebshellHandlersRecord|BatchHandlerIdentity|BatchHandlerAuthorized|CommandHandlerIdentity|ExecutePersistsMetadata|ExecuteValidates|Partner|CredentialExecutionMetadata|FixedTemplateAllowsSemverBuildMetadata|DownloadRedaction|RetireMetadata|PreviewPlanRedaction|ExecutionWorkbenchMetadata|StorageSecrets|NotificationSecrets|CoalescedHistory|WorkspaceLifecycleCurrentSource|OIDCIdentity|GovernanceRoutesBind|ProcessArgoCDEventRefusesForeign)' ./modules/business/cmdb ./modules/business/cmdb/agent ./modules/business/cmdb/schedule ./modules/business/cmdb/script ./modules/business/cmdb/filemanager ./modules/business/cmdb/webshell ./modules/business/cmdb/batch ./modules/business/cmdb/command ./modules/business/deploy ./modules/business/filedist ./modules/business/observability ./modules/business/k8s/rbac ./modules/business/modulegovernance ./modules/business/cicd/argocd`
- `node scripts/harness/check-audit-coverage.mjs --root .. --strict`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s5-sec-audit-integrity.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-audit-integrity/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-audit-integrity/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s5-sec-audit-integrity`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s5-sec-audit-integrity/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s5-sec-audit-integrity/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s5-sec-audit-integrity/`
- Review File: `.harness/evidence/2026-12-27-ops-s5-sec-audit-integrity/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s5-sec-audit-integrity/plan.md`, `.harness/tasks/2026-12-27-ops-s5-sec-audit-integrity/EXECUTION_QUEUE.md`

## Evidence Required

- go-test-audit.log（14 包定向审计测试 PASS）与 audit-coverage.log（strict 0 finding/74 warning/520 write routes）。
- commands.json/summary.md/review.md/acceptance-matrix.md、S5-SEC-008-AUDIT-INTEGRITY.md 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 74 条审计语义 warning（含 Base 仓）审视与真实 OperationLog 落库/中间件端到端验收需维护者/环境补齐；S3 暂搁置。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
