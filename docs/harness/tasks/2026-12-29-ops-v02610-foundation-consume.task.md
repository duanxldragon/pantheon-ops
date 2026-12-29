---
title: 消费官方 pantheon-base-v0.26.10 Foundation Release（共享操作日志深链修复）
doc_type: Remediation
layer: inheritance-sync
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - foundation-release.lock.json
---

# Task Packet: 2026-12-29-ops-v02610-foundation-consume

## Goal

通过官方 Foundation release 资产锁定并重建 pantheon-ops 到 pantheon-base-v0.26.10，消除 Ops 对共享 `OperationLogList.tsx` 的本地覆写（`?keyword=` 深链预填已回归 Base），同步继承文档、发布说明与重建器 overlay 声明，保持 Ops 业务 overlay、权限、i18n 与迁移不变。

## Primary Layer

platform

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base-v0.26.10`
- Downstream Consumers: pantheon-ops main
- Sync Expectation: `required`
- Release Requirement: `none`

## Dependency Layers

- `platform`: official Foundation release shared assets.
- `business/*`: preserve Ops business overlay, i18n and migrations.

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ci-workflow
- Delivery Tier: L2
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - maintainability
  - method-health

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `foundation-release.lock.json`
- `business-overlay.json`

## Baseline

- Ops main: `e5e7b0ca`（pre-consumption HEAD）
- Foundation: `pantheon-base-v0.26.8` → `pantheon-base-v0.26.10`
- Base commit: `ffda334d1a9283b2b2f3c3342f2a0531b893cd58`

## Scope

### In

- 校验官方 `pantheon-base-v0.26.10` tag/资产 SHA-256 并锁定缓存。
- 执行 clean rebuild，验证 overlay/shared-drift/inheritance，并同步锁文件、VERSION、继承文档与发布说明。
- 同步 Base v0.26.9/v0.26.10 继承修复（k8s 清单、Dockerfile、共享文档/测试与前端操作日志深链页）。
- 补充声明 Ops 既有 repository/business overlay 资产（release notes、RC1 运维文档、安全基线、acceptance smoke 与 Playwright 配置），并修复重建器保留治理脚本与 module-governance 路由守卫。

### Out

- 在 Ops 手抄 Base 共享实现或编辑 Base release 资产/tag。
- 改变 Ops 业务 overlay、权限/菜单/i18n/迁移语义。

## Expected Files

### Create

- `.harness/evidence/2026-12-29-ops-v02610-foundation-consume/{commands.json,summary.md,review.md}`
- `docs/harness/tasks/2026-12-29-ops-v02610-foundation-consume.task.md`
- `.harness/tasks/2026-12-29-ops-v02610-foundation-consume/manifest.json`
- `docs/release-notes/RELEASE_NOTES_v0.26.10.md`

### Modify

- `foundation-release.lock.json`
- `VERSION`
- `business-overlay.json`
- `scripts/business-overlay/rebuild-from-base.mjs`
- `docs/PROJECT_INHERITANCE.md`
- `docs/PROJECT_INHERITANCE.en.md`
- `docs/README.md`
- `docs/README.en.md`
- `docs/release-notes/README.md`
- `docs/release-notes/README.en.md`
- `README.md`
- `README.en.md`
- `docs/operations/RC1_SECURITY_MANUAL.md`
- `docs/operations/RC1_TROUBLESHOOTING_RUNBOOK.md`
- `docs/runbooks/INSTALL_FAILURE_RECOVERY_CHECKLIST.md`
- Base-inherited shared files updated from the v0.26.10 snapshot (k8s manifests, Dockerfile, shared docs/tests, `frontend/src/modules/system/audit/OperationLogList.tsx` remains aligned with Base).
- `.business-overlay-report.json`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/**`
- `backend/modules/system/**`

## Implementation Notes

Consume the official immutable release and clean rebuild; never copy Base files by hand or edit the release asset. No application behavior, database migration, permission, menu, audit or i18n contract changes. The Ops local `OperationLogList.tsx` override is now supplied by Base v0.26.10, so shared drift returns to the 10 allowlisted extension seams.

## Verification Plan

- `node scripts/business-overlay/foundation-release.mjs --release pantheon-base-v0.26.10`
- `node scripts/business-overlay/rebuild-from-base.mjs --target .tmp/clean-base-overlay`
- `node scripts/business-overlay/check-business-overlay.mjs --root .tmp/clean-base-overlay && node scripts/business-overlay/check-shared-drift.mjs --root .tmp/clean-base-overlay`
- `node scripts/business-overlay/check-business-overlay.mjs && node scripts/business-overlay/check-shared-drift.mjs`
- `node scripts/check-shared-design-contract.mjs`
- `node ../pantheon-base/scripts/harness/check-inheritance-contract.mjs --root .. --strict`
- `node --test tests/scripts/business-overlay/*.test.mjs`
- `cd frontend && node node_modules/typescript/bin/tsc -b`

## Acceptance Criteria

- A1 官方 pantheon-base-v0.26.10 release/tag/资产 SHA-256 校验通过，lock 指向 base commit `ffda334d1a9283b2b2f3c3342f2a0531b893cd58`，VERSION=0.26.10。
- A2 clean rebuild、overlay、shared-drift 与 inheritance contract 检查通过，10 项 allowlisted drift 不变且无非法共享漂移。
- A3 Ops 业务 overlay、权限、i18n 与迁移保持不变；重建器保留治理脚本与 module-governance 路由守卫。

## Linkage

- Task ID: `2026-12-29-ops-v02610-foundation-consume`
- Task Manifest: `.harness/tasks/2026-12-29-ops-v02610-foundation-consume/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-29-ops-v02610-foundation-consume/`
- Review File: `.harness/evidence/2026-12-29-ops-v02610-foundation-consume/review.md`
- Plan References: `docs/PROJECT_INHERITANCE.md`, `foundation-release.lock.json`

## Human Gates

- Maintainer decision: keep pantheon-ops operation-log keyword deep links by moving the shared change into Base and consuming it via a new Base patch release.
- Independent reviewer unavailable in this session; review gap recorded in review.md.

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`、`summary.md`、`review.md` 与 clean rebuild/drift 输出来源。
