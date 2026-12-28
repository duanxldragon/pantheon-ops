---
title: S6 REL-001～014 交付、升级、恢复与容量性能验收任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-28
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/DEPLOYMENT_GUIDE.md
  - docs/runbooks/PRODUCTION_BACKUP_RESTORE_DRILL_G2.md
  - .harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/intake-card.md
---

# Task Packet: 2026-12-28-ops-s6-rel-delivery-readiness

## Goal

按路线图 S6 逐项验收 REL-001～REL-014（交付、升级、恢复、容量与性能），在本地隔离 MySQL/Redis 上复跑测试与演练并归档证据，显式登记生产规模 gap 与 Base-first 漂移发现。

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
- `docs/DEPLOYMENT_GUIDE.md`
- `docs/runbooks/PRODUCTION_BACKUP_RESTORE_DRILL_G2.md`
- `.harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/intake-card.md`

## Scope

### In

- 逐项验收 REL-001～REL-014：安装清单、初始化幂等、外部依赖诊断、密钥配置、Foundation 升级、迁移前置/中断/回滚、FileDist/数据库备份恢复、密钥凭据恢复、容量模型、性能微基准与整改判定。
- 本地隔离 MySQL/Redis 与本地目录/scratch 库复跑 Go 测试、overlay 校验、备份恢复演练与容量/基准命令，日志与结果 JSON 归档。
- 静态核对安装文档与 k8s/compose 清单一致性，登记 Base 共享文件漂移（Base-first），输出验收矩阵、显式 gap 与报告。

### Out

- 修改产品代码、API、数据库迁移、权限码、菜单、i18n、共享契约、Base、系统域、锁文件、已发布迁移、历史证据。
- 执行生产库 DDL/备份/恢复、真实密钥轮换恢复、生产规模容量/性能测量或无数据支撑优化。
- S3 FLOW-005～022（按维护者指示搁置）、S7 UX、S8 RC1。

## Expected Files

### Create

- `.harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness.task.md`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/{commands.json,summary.md,review.md,acceptance-matrix.md}`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel001-*.log`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel002-*.log`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel003-*.log`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel004-*.log`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel005-*.log`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel006-*.log`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel007-*.log`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel008-*.log`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel009-*`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel010-*`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel011-*.log`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel012-*`
- `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/rel013-*.log`
- `docs/reviews/roadmap-2026-12/S6-REL-DELIVERY-READINESS.md`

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

- 验收与证据任务，不改产品代码；测试/演练使用本地隔离 MySQL 8.0.36、Redis 与临时目录，scratch 库/临时文件用后清理。
- 凭据由 `.tmp/s6-exec.mjs` 从 `.env.local` 按变量名注入，不打印、不落盘。
- Base 共享安装文档/清单漂移（Go 版本、k8s secret 示例、image tag）仅登记为 Base-first finding，不在 Ops 修改。
- REL-012/013 为本地 dev 库快照与微基准，不等同生产规模基线；REL-014 无实测瓶颈不触发整改。

## Verification Plan

- `node .tmp/run-s6-evidence.mjs`（逐条调用 `.tmp/s6-exec.mjs` 归档全部 REL-001～REL-013 日志/结果）
- `node scripts/business-overlay/check-business-overlay.mjs`
- `node scripts/business-overlay/check-shared-drift.mjs --root .`
- `go test -count=1 ./pkg/database -run 'TestPreflight000031ReportsWhatTheDropWouldDestroy|TestRunMigrationsRejectsDirtyCurrentSchemaVersion|TestDirtyMigrationBootstrapPreservesRecordedState|TestMigrationChainRollsBackAndReapplies'`
- `go test -count=1 ./modules/business/opsinit ./modules/business/secrets ./modules/business/credential ./modules/business/filedist ./cmd/tenantsizing`
- `node .tmp/s6-rel009-filedist-drill.mjs`
- `node .tmp/s6-rel010-backup-restore-drill.mjs`
- `node .tmp/s6-rel012-capacity-drill.mjs`
- `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/intake-card.md --profile pantheon`（本 shell 的 `npm` shim 触发 WSL relay 错误，改用等价直接 node 调用）
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/review.md`
- `node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`

## Linkage

- Task ID: `2026-12-28-ops-s6-rel-delivery-readiness`
- Task Manifest: `.harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/`
- Review File: `.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/review.md`
- Plan References: `.harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/plan.md`, `.harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/EXECUTION_QUEUE.md`

## Evidence Required

- `commands.json`、`summary.md`、`review.md`、`acceptance-matrix.md`、REL-001～REL-013 日志与结果 JSON、`docs/reviews/roadmap-2026-12/S6-REL-DELIVERY-READINESS.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 生产规模容量/性能基线、真实生产备份恢复与 binlog/RPO、真实密钥备份恢复需隔离预发/生产规模环境后补验。
- Base 共享安装文档/清单漂移按 Base-first 在 pantheon-base 修复并同步 foundation release。
- S3 FLOW-005～022 按维护者指示继续搁置；独立只读评审子代理不可用，review gap 已记录。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
