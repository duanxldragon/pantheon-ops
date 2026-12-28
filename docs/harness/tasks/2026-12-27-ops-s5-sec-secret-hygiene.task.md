---
title: S5 SEC-005 秘密与凭据治理验收任务包
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-secret-hygiene/intake-card.md
---

# Task Packet: 2026-12-27-ops-s5-sec-secret-hygiene

## Goal

按路线图 S5 SEC-005 验收秘密与凭据治理：实跑 credential/secrets/observability/deploy/webshell/k8s rbac 定向加解密、脱敏、失败关闭与跨租户测试，关联 `check:security-patterns` 29 fresh findings triage，产出矩阵、证据、显式 gap 与报告。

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
- `.harness/tasks/2026-12-27-ops-s5-sec-secret-hygiene/intake-card.md`

## Scope

### In

- 凭据/配置秘密加解密、空值/无密钥/篡改密文失败关闭。
- 观测数据源、通知、Webhook/邮件、看板摘要秘密加密与脱敏/限额；邮箱 CRLF/私网 SMTP 拒绝。
- Deploy 内联秘密拒绝、秘密参数加密、预览不回显/不可读失败关闭、损坏/旧重复秘密隐藏新值；WebShell 主机密钥错误不落密钥；K8s/OIDC 断言。
- `check:security-patterns` 失败与 29 项 triage 关联登记。

### Out

- 修改加密/凭据框架、权限码、产品代码、Base、`backend/modules/system/**`、`foundation-release.lock.json`、已发布迁移、历史归档 evidence、`.pr-body-sonar2.md` 或安全 baseline。
- 替代 SEC-006～SEC-010。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s5-sec-secret-hygiene/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s5-sec-secret-hygiene.task.md`
- `.harness/evidence/2026-12-27-ops-s5-sec-secret-hygiene/{commands.json,summary.md,review.md,acceptance-matrix.md,go-test-secrets.log,security-patterns.log}`
- `docs/reviews/roadmap-2026-12/S5-SEC-005-SECRET-HYGIENE.md`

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

- 不修改产品代码、加密/凭据契约或安全 baseline。
- `check:security-patterns` 失败沿用本轮实跑结果与 triage（27 SQL pattern + 2 模板占位符密码 pattern）；未自行重录 baseline。
- 凭据仅由 `.tmp/run-with-env.mjs` 按变量名注入，不打印/落盘。

## Verification Plan

- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(CredentialEncryptDecryptRoundTripAndKeyValidation|ConfigSecretLifecycle|EncryptDecryptRoundtrip|EncryptEmpty|EncryptWithoutKey|DecryptTampered|NotificationSecretsAreEncryptedAndRedacted|WebhookURLHeadersEncryptionAndEmailCRLFRejection|EmailRejectsPrivateSMTPBeforeConnecting|DatasourceDashboardSummaryTenantScopeBoundAndSecrets|TenantDatasource|WorkspaceTenantActor|QueryPermitActualRedisActorAndTenantCaps|FixedTemplateSecretParamsEncryptedAndPreserved|PreviewSecretMaterialIsNeverReturned|PreviewUnreadableSecretHidesAllNewValues|PreviewLegacyDuplicateSecretHidesNewValues|DownloadFailsClosedForCorruptLegacySecret|CredentialReferenceRequestRejectsInlineSecrets|CreateSessionHostKeyErrorRecordedAndNoSecretLeak|OIDCIdentityContractRejectsMismatchedClaimsAndPrefixes|AllowedActionsContainExactRejectsSubstringBypass)' ./modules/business/credential ./modules/business/secrets ./modules/business/observability ./modules/business/deploy ./modules/business/cmdb/webshell ./modules/business/k8s/rbac`
- `npm run check:security-patterns`（failed，29 fresh findings 已 triage）
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s5-sec-secret-hygiene.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-secret-hygiene/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-secret-hygiene/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s5-sec-secret-hygiene`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s5-sec-secret-hygiene/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s5-sec-secret-hygiene/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s5-sec-secret-hygiene/`
- Review File: `.harness/evidence/2026-12-27-ops-s5-sec-secret-hygiene/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s5-sec-secret-hygiene/plan.md`, `.harness/tasks/2026-12-27-ops-s5-sec-secret-hygiene/EXECUTION_QUEUE.md`

## Evidence Required

- `go-test-secrets.log`（6 包定向秘密/凭据测试 PASS）、`security-patterns.log`（failed 29 fresh findings triage）。
- `commands.json`/`summary.md`/`review.md`/`acceptance-matrix.md`、`S5-SEC-005-SECRET-HYGIENE.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- security-pattern baseline 复审/rebaseline 与真实外部秘密/凭据基础设施验收需维护者/安全评审。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
