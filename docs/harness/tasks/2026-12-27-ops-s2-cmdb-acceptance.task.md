---
title: S2 CMDB Phase 4 验收波次（CMDB-001～016/018）任务包
doc_type: Acceptance
layer: business/*
status: Archived
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S2-CMDB-ACCEPTANCE.md
  - .harness/tasks/2026-12-27-ops-s2-cmdb-acceptance/intake-card.md
---

# Task Packet: 2026-12-27-ops-s2-cmdb-acceptance

## Goal

按路线图 S2 执行 CMDB Phase 4 验收准备与自动化实跑：建立 CMDB-001～016/018 验收矩阵，运行当前 HEAD 的 CMDB Go 测试与本地 verify-slice（真实后端 Playwright smoke 如环境允许），输出真实结果、真实缺陷与未验证 gap，为 CMDB-018 冻结评审提供输入。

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
- `docs/reviews/roadmap-2026-12/S2-CMDB-ACCEPTANCE.md`
- `.harness/tasks/2026-12-27-ops-s2-cmdb-acceptance/intake-card.md`

## Scope

### In

- 建立 CMDB-001～016/018 验收矩阵并映射现有测试、smoke 与历史证据。
- 实跑当前 HEAD 的 CMDB 后端 Go 测试（本地 MySQL/Redis）。
- 实跑 `verify-slice --infra local --scope cmdb`（真实后端 smoke，环境允许时）。
- 记录逐项结果、真实缺陷（如发现）与未验证 gap。

### Out

- Windows WinRM 真机验收（维持维护者搁置）。
- 修改 CMDB 业务代码/API/DB/权限/菜单/i18n 或 Base；真实缺陷另立 CMDB-017 任务。
- 重写 CMDB 或降低质量门禁。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s2-cmdb-acceptance/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s2-cmdb-acceptance.task.md`
- `.harness/evidence/2026-12-27-ops-s2-cmdb-acceptance/{commands.json,summary.md,review.md,acceptance-matrix.md,verify-slice-cmdb-report.json,cmdb-go-test.log}`
- `docs/reviews/roadmap-2026-12/S2-CMDB-ACCEPTANCE.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移文件
- 历史归档 evidence
- `.pr-body-sonar2.md`

## Implementation Notes

- 本地凭据只从 `.env.local` 按变量名注入，不打印明文。
- 严格区分本轮实跑与历史证据；未验证项登记为 gap。
- 发现真实失败时记录最小复现与错误摘要，登记 CMDB-017 缺陷清单；本任务不改产品代码。

## Verification Plan

- `node .tmp/run-with-env.mjs backend go test -count=1 ./modules/business/cmdb/...`
- `node scripts/verify-slice.mjs --infra local --scope cmdb --report .harness/evidence/2026-12-27-ops-s2-cmdb-acceptance/verify-slice-cmdb-report.json`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s2-cmdb-acceptance.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s2-cmdb-acceptance/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s2-cmdb-acceptance/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s2-cmdb-acceptance`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s2-cmdb-acceptance/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s2-cmdb-acceptance/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s2-cmdb-acceptance/`
- Review File: `.harness/evidence/2026-12-27-ops-s2-cmdb-acceptance/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s2-cmdb-acceptance/plan.md`, `.harness/tasks/2026-12-27-ops-s2-cmdb-acceptance/EXECUTION_QUEUE.md`

## Evidence Required

- `acceptance-matrix.md` 覆盖 CMDB-001～016/018。
- `cmdb-go-test.log`（脱敏）与 `verify-slice-cmdb-report.json` 及真实运行输出。
- `S2-CMDB-ACCEPTANCE.md` 与 `commands.json`/`summary.md`/`review.md`。
- STATUS/TASK_INDEX 同步。

## Human Gates

- CMDB-015：Windows WinRM 真机验收是否继续搁置由维护者确认（当前维持搁置）。
- CMDB-018：维护者基于验收矩阵签署 CMDB 冻结范围与风险接受。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
