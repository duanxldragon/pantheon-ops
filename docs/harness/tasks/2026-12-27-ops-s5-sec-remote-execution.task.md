---
title: S5 SEC-004 远程执行安全验收任务包
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-remote-execution/intake-card.md
---

# Task Packet: 2026-12-27-ops-s5-sec-remote-execution

## Goal

按路线图 S5 SEC-004 验收远程执行安全：实跑 CMDB 命令/批量/脚本/远程/文件/WebShell/录屏与 Deploy SSH/固定模板/来源/秘密参数/取消定向 Go 测试，运行 `check:security-patterns` 并 triage 29 项失败，产出矩阵、证据、显式 gap 与报告。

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
- `.harness/tasks/2026-12-27-ops-s5-sec-remote-execution/intake-card.md`

## Scope

### In

- CMDB command/batch/script/remote/filemanager/webshell/recording 远程执行安全定向测试与权限拒绝对照。
- Deploy 固定模板注入拒绝（shell 替换/引号换行/路径穿越/破坏性卸载根/端口/版本/元数据）、SSH transport 主机密钥变化与取消、来源 URL scheme/注入、内联秘密拒绝、秘密参数加密与预览脱敏、损坏秘密失败关闭。
- `npm run check:security-patterns` 实跑与 29 项 fresh finding triage（27 SQL pattern + 2 模板占位符密码 pattern）。

### Out

- 修改远程执行/模板/安全扫描共享框架、权限码、产品代码、Base、`backend/modules/system/**`、`foundation-release.lock.json`、已发布迁移、历史归档 evidence、`.pr-body-sonar2.md`。
- 替代 SEC-005～SEC-010。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s5-sec-remote-execution/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s5-sec-remote-execution.task.md`
- `.harness/evidence/2026-12-27-ops-s5-sec-remote-execution/{commands.json,summary.md,review.md,acceptance-matrix.md,go-test-remote.log,go-test-deploy-remote.log,security-patterns.log}`
- `docs/reviews/roadmap-2026-12/S5-SEC-004-REMOTE-EXECUTION.md`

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

- 不修改产品代码、安全模式 baseline 或权限语义。
- `check:security-patterns` 当前失败 29 项：27 条 SQL Raw/Exec 命中均为参数化/静态 SQL 或 pattern 行截断（非真实注入）；2 条 `harbor_admin_password: '$ADMIN_PASSWORD'` 为固定模板占位符（1 条位于后端 `.tmp/test-server.exe` 生成二进制）。按规则不自行写入 baseline，登记为 P2 开放项待安全评审。
- 凭据由 `.tmp/run-with-env.mjs` 按变量名注入。

## Verification Plan

- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(Execute|CommandHandler|BatchHandler|Run|AllowsPermission|RecorderPersists|Script|RenderTemplate|ValidateDefinition|CreateSession|Attach|Webshell|FileManager|ContentDisposition|Recording)' ./modules/business/cmdb ./modules/business/cmdb/command ./modules/business/cmdb/batch ./modules/business/cmdb/script ./modules/business/cmdb/webshell ./modules/business/cmdb/filemanager ./modules/business/cmdb/recording ./modules/business/cmdb/remote ./modules/business/cmdb/schedule`
- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(FixedTemplate|RenderFixedTemplate|DeploySSHTransport|OpenHostSSHRunner|RunDeployScript|DeployLiveVMCancellation|CredentialReferenceRequestRejectsInlineSecrets|ValidateDeploySourceURL|DeploySourceFetch|PreviewSecretMaterial|PreviewUnreadableSecret|PreviewLegacyDuplicateSecret|DownloadFailsClosedForCorruptLegacySecret|FixedTemplateSecretParams|ScheduleRunNow|ScheduleLeaseLoss)' ./modules/business/deploy`
- `npm run check:security-patterns`（failed，29 fresh findings，已 triage 登记）
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s5-sec-remote-execution.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-remote-execution/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-remote-execution/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s5-sec-remote-execution`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s5-sec-remote-execution/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s5-sec-remote-execution/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s5-sec-remote-execution/`
- Review File: `.harness/evidence/2026-12-27-ops-s5-sec-remote-execution/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s5-sec-remote-execution/plan.md`, `.harness/tasks/2026-12-27-ops-s5-sec-remote-execution/EXECUTION_QUEUE.md`

## Evidence Required

- `go-test-remote.log`（CMDB 9 包定向安全测试 PASS；schedule 该 pattern no tests to run）、`go-test-deploy-remote.log`（deploy 定向 PASS 29.3s）、`security-patterns.log`（failed，29 fresh findings triage）。
- `commands.json`/`summary.md`/`review.md`/`acceptance-matrix.md`、`S5-SEC-004-REMOTE-EXECUTION.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- security-pattern baseline 复审/rebaseline（29 项新增命中）与真实靶机/真实外部集群执行验收需维护者/安全评审。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
