---
title: 路线图最终收尾任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-28
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S9-FINAL-CLOSEOUT.md
  - .harness/tasks/2026-12-28-ops-final-closeout/intake-card.md
---

# Task Packet: 2026-12-28-ops-final-closeout

## Goal

完成路线图剩余收尾：CMDB-006/007/014 真实 115 SSH/SFTP/WebShell/录屏链路复验，FLOW-013/F6 K8s/ArgoCD 失败场景补证，WinRM 本地探测与搁置记录，S0/S1/ARCH/RC1/BASE-M 收口文档与最终验收报告，使路线图总任务完成并清理全部非 main 分支。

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
- `docs/reviews/roadmap-2026-12/S9-FINAL-CLOSEOUT.md`
- `.harness/tasks/2026-12-28-ops-final-closeout/intake-card.md`

## Scope

### In

- CMDB-006/007/014 真实 115 链路复验。
- FLOW-013/F6 负向补证与发现登记。
- WinRM 本机探测/搁置记录；SonarCloud S3776 清零确认。
- S0/S1/ARCH/RC1/BASE-M 收口文档与最终报告。
- 总任务完成、索引重生成与分支清理。

### Out

- 修改产品代码（除已合并 PR #318/#319）；生产环境写操作。

## Expected Files

### Create

- `.harness/tasks/2026-12-28-ops-final-closeout/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-28-ops-final-closeout.task.md`
- `.harness/evidence/2026-12-28-ops-final-closeout/{cmdb-recording-webshell-summary.json,cmdb-sftp-summary.json,flow-f6-negative.json,winrm-local-probe.txt,sonar-s3776-check.json,commands.json,summary.md,review.md}`
- `docs/reviews/roadmap-2026-12/S9-FINAL-CLOSEOUT.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`
- `docs/reviews/roadmap-2026-12/S3-FLOW-005-022-ACCEPTANCE.md`
- `docs/reviews/roadmap-2026-12/S8-RC1-READINESS.md`
- `.harness/evidence/2026-12-28-ops-s3-flow-live-acceptance/{acceptance-matrix.md,summary.md}`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/{rc1-001-scope-freeze.md,rc1-009-known-risks.md,rc1-012-admission-decision.md}`
- `.harness/tasks/2026-12-26-ops-roadmap-program/{manifest.json,EXECUTION_QUEUE.md}`
- `.harness/evidence/2026-12-26-ops-roadmap-program/summary.md`

### Do Not Touch

- `backend/**`（除已合并 PR）、`../pantheon-base/**`、已发布迁移文件、历史归档 evidence

## Implementation Notes

- 真机测试使用 `.env.local` 凭据并全量脱敏；临时凭据/策略/文件测试后恢复/清理。
- FLOW-013 未能在 115 无损构造的 OutOfSync/Pod 未就绪/缺 namespace/资源漂移场景按受控限制登记。

## Verification Plan

- `node .tmp/s2-recording-e2e.mjs` → 16/16 PASS
- `node .tmp/s2-sftp-e2e.mjs` → 11/11 PASS
- `node .tmp/flow-f6-e2e.mjs .tmp/flow-f6`
- SonarCloud `go:S3776 resolved=false total=0`
- harness check-task-packet / check-evidence --strict / check-review --strict

## Linkage

- Task ID: `2026-12-28-ops-final-closeout`
- Task Manifest: `.harness/tasks/2026-12-28-ops-final-closeout/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-28-ops-final-closeout/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-28-ops-final-closeout/`
- Review File: `.harness/evidence/2026-12-28-ops-final-closeout/review.md`
- Plan References: `.harness/tasks/2026-12-28-ops-final-closeout/plan.md`, `.harness/tasks/2026-12-28-ops-final-closeout/EXECUTION_QUEUE.md`

## Evidence Required

- 真实链路 summary JSON、F6 result JSON、WinRM probe、Sonar check JSON、commands/summary/review 与最终报告。

## Human Gates

- 维护者授权代理全量收尾，不再参与中间决策；WinRM 验证有问题可搁置。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
