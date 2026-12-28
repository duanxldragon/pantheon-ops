---
title: S5 SEC-007 输入与外部调用安全验收任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-input-ssrf-injection/intake-card.md
---

# Task Packet: 2026-12-27-ops-s5-sec-input-ssrf-injection

## Goal

按路线图 S5 SEC-007 验收输入与外部调用安全：实跑跨业务模块输入校验、模板/来源校验、外部调用限制与拒绝路径定向测试，产出矩阵、证据、显式 gap 与评审。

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
- `.harness/tasks/2026-12-27-ops-s5-sec-input-ssrf-injection/intake-card.md`

## Scope

### In

- CMDB 主机与导入校验、目标选择、cron 语法/时区/DST、脚本定义/模板渲染、批量输入与巡检校验、HostKey 回调。
- Deploy 固定模板/步骤配置/DAG 循环/来源 URL/来源获取防注入。
- Observability 数据源/查询/告警规则/Webhook 体大小与事件/邮箱 CRLF 与私网 SMTP/错误消息脱敏。
- ArgoCD Webhook 解码/加密/事件拒绝，FileDist 路径与分发安全，Service 状态转换/更新拒绝，K8s/Module Governance 输入校验。

### Out

- 修改输入校验/外部调用共享框架、SSRF/HTTP 客户端策略、权限码、产品代码、Base、系统域、锁文件、已发布迁移、历史证据。
- 替代 SEC-008～SEC-010。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s5-sec-input-ssrf-injection/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s5-sec-input-ssrf-injection.task.md`
- `.harness/evidence/2026-12-27-ops-s5-sec-input-ssrf-injection/{commands.json,summary.md,review.md,acceptance-matrix.md,go-test-input-ssrf.log}`
- `docs/reviews/roadmap-2026-12/S5-SEC-007-INPUT-SSRF-INJECTION.md`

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

- 不修改产品代码、权限语义或共享契约；不新增网络策略或外部客户端配置。
- 凭据由 .tmp/run-with-env.mjs 按变量名注入，不打印/落盘。
- 无匹配测试的包（cmdb/command、bizscope、k8s/cluster、k8s/rbac）如实登记，不重复计入通过测试。

## Verification Plan

- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(Validate|Validation|Invalid|Reject|TargetSelection|ParseCron|Cron|Preview|CSVImport|BuildTemplate|BuildExecution|ResolveTemplateStep|FixedTemplate|SourceFetch|PreviewTicket|PreviewRejects|AlertRuleRejects|Datasource|LogQuery|QueryRecipe|QueryPermit|QueryPrivacy|QueryWorkspace|QueryResponse|EmailRejects|SMTP|Webhook|ServerTLS|DecryptInvalid|WebhookHandlersReject|ReadWebhookBodyLimit|ArgoCDEncryption|SyncRejection|ProcessArgoCDEventRejects|NormalizeLocalStoragePath|SanitizeUploadFileName|UploadPathStaysIns|AuthorizedDistributionRejects|AuthorizedDistributionRejectsUnsafe|SanitizeErrorMessage|ServiceInstanceUpdateRejects|StateTransactionRejects|HostCreateUpdateValidation|HostImportPreviewAndValidation|ParseHostImportRows|ParseSystemInfoOutputRejects|ResolveWinRMCredentialRejects|Recollect|ImportRejects|BatchHandlerInputErrors|RunInspectionsValidatesInput|HostKeyCallbackRejects|HostKeyCallbackAccept|CollectHostKeyCallback|RemoteRequestLimitsMatch|HostServiceImportRejects)' ./modules/business/cmdb ./modules/business/cmdb/host ./modules/business/cmdb/batch ./modules/business/cmdb/command ./modules/business/cmdb/script ./modules/business/cmdb/schedule ./modules/business/deploy ./modules/business/observability ./modules/business/cicd/argocd ./modules/business/filedist ./modules/business/modulegovernance ./modules/business/service ./modules/business/bizscope ./modules/business/k8s/cluster ./modules/business/k8s/rbac`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s5-sec-input-ssrf-injection.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-input-ssrf-injection/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-input-ssrf-injection/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s5-sec-input-ssrf-injection`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s5-sec-input-ssrf-injection/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s5-sec-input-ssrf-injection/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s5-sec-input-ssrf-injection/`
- Review File: `.harness/evidence/2026-12-27-ops-s5-sec-input-ssrf-injection/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s5-sec-input-ssrf-injection/plan.md`, `.harness/tasks/2026-12-27-ops-s5-sec-input-ssrf-injection/EXECUTION_QUEUE.md`

## Evidence Required

- go-test-input-ssrf.log（15 包定向输入与外部调用安全测试 PASS 与无匹配记录）。
- commands.json/summary.md/review.md/acceptance-matrix.md、S5-SEC-007-INPUT-SSRF-INJECTION.md 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 真实外部 HTTP/Git/制品/K8s/ArgoCD/SMTP/Webhook 服务与全量 SSRF/DNS rebinding 验收需维护者/环境补齐；S3 暂搁置。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
