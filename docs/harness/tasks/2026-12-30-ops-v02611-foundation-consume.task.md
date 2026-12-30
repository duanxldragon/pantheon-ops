---
title: 消费 pantheon-base-v0.26.11 并收口导航/i18n/测试兼容
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-30
linked_contracts:
  - `docs/PROJECT_INHERITANCE.md`
---

# Task Packet: 2026-12-30-ops-v02611-foundation-consume

## Goal

消费官方 pantheon-base-v0.26.11 正式发行，安全依赖与 i18n 快照同步并通过门禁合入 PR。

## Primary Layer

business/*

## Dependency Layers

- platform

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`

## Scope

### In

- 官方资产锁定、clean rebuild 同步、OTLP 1.48.0/minimatch 11.0.25、i18n 快照与测试修正。

### Out

- 不改 pantheon-base，不改业务权限 key/API 组/表名。

## Expected Files

### Create

- `.harness/tasks/2026-12-30-ops-v02611-foundation-consume/*`
- `docs/harness/tasks/2026-12-30-ops-v02611-foundation-consume.task.md`
- `.harness/evidence/2026-12-30-ops-v02611-foundation-consume/*`

### Modify

- `foundation-release.lock.json`
- `business-overlay.json`
- `VERSION`

### Do Not Touch

- `../pantheon-base/**`

## Implementation Notes

- navigation 目录 seed 由 backendModules `navigation.Init` 注入；兼容组件键在 manifest `components` 声明。

## Verification Plan

- `node scripts/business-overlay/rebuild-from-base.mjs --target .tmp/clean-base-overlay-02611-v4`
- `node scripts/business-overlay/check-business-overlay.mjs`
- `node scripts/business-overlay/check-shared-drift.mjs`

## Evidence Required

- `commands.json`、`summary.md`、`review.md`、`test-log.md`。

## Human Gates

- 维护者最终合并验收（CI 必需门禁通过后执行）。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-30-ops-v02611-foundation-consume`
- Task Manifest: `.harness/tasks/2026-12-30-ops-v02611-foundation-consume/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-30-ops-v02611-foundation-consume/review.md`
- Plan References: `.harness/tasks/2026-12-30-ops-v02611-foundation-consume/plan.md`, `.harness/tasks/2026-12-30-ops-v02611-foundation-consume/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-30-ops-v02611-foundation-consume/`
