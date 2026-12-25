---
title: 消费官方 pantheon-base-v0.26.6 Foundation Release（依赖维护补丁）
doc_type: Remediation
layer: inheritance-sync
status: Archived
updated_at: 2026-12-24
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - foundation-release.lock.json
---

# Task Packet: 2026-12-24-ops-v0266-foundation-consume

## Goal

通过官方 Foundation release 资产锁定并重建 pantheon-ops 到 pantheon-base-v0.26.6，同步依赖维护补丁与继承锚点，保持 Ops 业务 overlay、权限、i18n 与迁移不变。

## Primary Layer

platform

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base-v0.26.6`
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

- Ops main: `7d20b76036c43e697da8271410d804fbd828e802`
- Foundation: `pantheon-base-v0.26.5` → `pantheon-base-v0.26.6`
- Base commit: `8f6bfda1032663550a76d6ff4b51a0a66e88c6cc`

## Scope

### In

- 校验官方 `pantheon-base-v0.26.6` tag/资产 SHA-256 并锁定缓存。
- 执行 clean rebuild，验证 overlay/shared-drift/inheritance，并同步锁文件、VERSION、继承文档与依赖清单。
- 验证 overlay、shared-drift、inheritance contract 与文档/任务门禁。

### Out

- 在 Ops 手抄 Base 依赖维护实现或编辑 Base release 资产/tag。
- 改变 Ops 业务 overlay、权限/菜单/i18n/迁移语义。

## Expected Files

### Create

- `.harness/evidence/2026-12-24-ops-v0266-foundation-consume/{commands.json,summary.md,review.md}`
- `docs/harness/tasks/2026-12-24-ops-v0266-foundation-consume.task.md`
- `docs/release-notes/RELEASE_NOTES_v0.26.6.md`

### Modify

- `foundation-release.lock.json`
- `VERSION`
- `docs/PROJECT_INHERITANCE.md`
- `docs/PROJECT_INHERITANCE.en.md`
- `docs/release-notes/README.md`
- `docs/release-notes/README.en.md`
- `frontend/package.json`
- `package.json`
- `package-lock.json`
- `.business-overlay-report.json`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/**`
- `backend/modules/system/**`

## Implementation Notes

Consume the official immutable release and clean rebuild; never copy Base files by hand or edit the release asset. No application behavior, database migration, permission, menu, audit or i18n contract changes.

## Verification Plan

- `node scripts/business-overlay/foundation-release.mjs --release pantheon-base-v0.26.6`
- `node scripts/business-overlay/rebuild-from-base.mjs --target .tmp/clean-base-overlay`
- `node scripts/business-overlay/check-business-overlay.mjs --root .tmp/clean-base-overlay && node scripts/business-overlay/check-shared-drift.mjs --root .tmp/clean-base-overlay`
- `node scripts/business-overlay/check-business-overlay.mjs && node scripts/business-overlay/check-shared-drift.mjs`
- `node ../pantheon-base/scripts/harness/check-inheritance-contract.mjs --root .. --strict`

## Acceptance Criteria

- A1 官方 pantheon-base-v0.26.6 release/tag/资产 SHA-256 校验通过，lock 指向 base commit 8f6bfda1032663550a76d6ff4b51a0a66e88c6cc，VERSION=0.26.6。
- A2 clean rebuild、overlay、shared-drift 与 inheritance contract 检查通过，10 项 allowlisted drift 不变。
- A3 Ops 业务 overlay、权限、i18n 与迁移保持不变。

## Linkage

- Task ID: `2026-12-24-ops-v0266-foundation-consume`
- Task Manifest: `.harness/tasks/2026-12-24-ops-v0266-foundation-consume/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-24-ops-v0266-foundation-consume/`
- Review File: `.harness/evidence/2026-12-24-ops-v0266-foundation-consume/review.md`
- Plan References: `docs/PROJECT_INHERITANCE.md`, `foundation-release.lock.json`

## Human Gates

- Maintainer instruction: after completing pantheon-ops cleanup, publish a new pantheon-base version and make pantheon-ops consume it.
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
