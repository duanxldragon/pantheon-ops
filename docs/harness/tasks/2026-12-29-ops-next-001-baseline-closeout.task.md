---
title: 残余基线收口与 AlertCenter F7 视觉证据补齐（NEXT-001）
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-30
linked_contracts:
  - `docs/PROJECT_INHERITANCE.md`
---

# Task Packet: 2026-12-29-ops-next-001-baseline-closeout

## Goal

完成 N0 基线收口：PR #323 残余路线图合入且 CI/Sonar 全绿，补齐 AlertCenter F7 浏览器截图证据。

## Primary Layer

business/*

## Dependency Layers

- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- docs/PROJECT_INHERITANCE.md

## Scope

### In

- PR #323 CI/Sonar 状态核对；F7 16 张截图归档与 summary 更新。

### Out

- 不改业务代码、API、权限、迁移或 i18n key。

## Expected Files

### Create

- .harness/tasks/2026-12-29-ops-next-001-baseline-closeout/*
- docs/harness/tasks/2026-12-29-ops-next-001-baseline-closeout.task.md
- .harness/evidence/2026-12-29-ops-next-001-baseline-closeout/*

### Modify

- .harness/evidence/2026-12-29-ops-residual-closeout/summary.md

### Do Not Touch

- ../pantheon-base/**
- foundation-release.lock.json

## Implementation Notes

- 截图复用既有浏览器采集脚本，未改产品代码。

## Verification Plan

- node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-29-ops-next-001-baseline-closeout/intake-card.md --profile pantheon
- node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-29-ops-next-001-baseline-closeout.task.md

## Evidence Required

- screenshots/capture-result.json 与 16 张截图、PR #323 main CI 绿灯记录。

## Human Gates

- 维护者最终视觉验收随本批次统一进行。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: 2026-12-29-ops-next-001-baseline-closeout
- Task Manifest: .harness/tasks/2026-12-29-ops-next-001-baseline-closeout/manifest.json
- OpenSpec Change: none
- Review File: .harness/evidence/2026-12-29-ops-next-001-baseline-closeout/review.md
- Plan References: .harness/tasks/2026-12-29-ops-next-001-baseline-closeout/plan.md, .harness/tasks/2026-12-29-ops-next-001-baseline-closeout/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-29-ops-next-001-baseline-closeout/
