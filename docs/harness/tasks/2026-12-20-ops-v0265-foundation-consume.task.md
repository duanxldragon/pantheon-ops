---
title: 消费官方 pantheon-base-v0.26.5 Foundation Release（requestlimits + Vite WS proxy + Unwrap）
doc_type: Remediation
layer: inheritance-sync
status: Archived
updated_at: 2026-12-20
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - foundation-release.lock.json
---

# Task Packet: 2026-12-20-ops-v0265-foundation-consume

## Goal

通过官方 Foundation release 资产锁定并重建 pantheon-ops 到 pantheon-base-v0.26.5，获取通用 route-scoped requestlimits、operationLogWriter.Unwrap 与 Vite WebSocket 代理能力，保持 Ops 业务 overlay 与权限/i18n/迁移不变。

## Primary Layer

platform

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base-v0.26.5`
- Downstream Consumers: CMDB Phase 3 tasks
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
  - runtime-quality
  - method-health

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `foundation-release.lock.json`
- `business-overlay.json`

## Baseline

- Ops main: `1fc10f2f37889893723856ac560625b731e9947f`
- Foundation: `pantheon-base-v0.26.3` → `pantheon-base-v0.26.5`
- Base commit: `767ec3eb13ce33baafb31a30213b16977308039a`

## Scope

### In

- 使用 npm run fetch:base-release -- --release pantheon-base-v0.26.5 校验官方 tag/资产 SHA-256 并缓存 release。
- 执行 npm run rebuild:from-base -- --target .tmp/clean-base-overlay，验证 overlay/shared-drift/inheritance 并同步到 Ops 当前树。
- 更新 foundation-release.lock.json、VERSION、PROJECT_INHERITANCE 版本锚点、业务依赖清单与 .business-overlay-report.json（如需要）。
- 验证 Go/CGO race、前端 type-check/lint/unit/build 与 overlay/shared-drift/boundary 门禁。

### Out

- 在 Ops 手抄 Base 的 requestlimits/middleware/Vite 配置实现。
- 修改 Base release 资产或 tag。
- 改变 Ops 业务权限/菜单/i18n/迁移语义。

## Expected Files

### Create

- `.harness/evidence/2026-12-20-ops-v0265-foundation-consume/{commands.json,summary.md,review.md}`

### Modify

- `foundation-release.lock.json`
- `VERSION`
- `docs/PROJECT_INHERITANCE.md`
- `docs/PROJECT_INHERITANCE.en.md`
- `backend/pkg/requestlimits/**`
- `backend/internal/middleware/**`
- `backend/cmd/server/**`
- `frontend/vite.config.ts`
- `.business-overlay-report.json`

### Do Not Touch

- `../pantheon-base/** unless Base release PR/release`
- `backend/modules/system/**`
- `未跟踪的 pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

Consume the official immutable release and clean rebuild; never copy Base files by hand or edit the release asset.

## Verification Plan

- `npm run fetch:base-release -- --release pantheon-base-v0.26.5`
- `npm run rebuild:from-base -- --target .tmp/clean-base-overlay`
- `npm run check:business-overlay -- --root .tmp/clean-base-overlay && npm run check:shared-drift -- --root .tmp/clean-base-overlay`
- `node scripts/business-overlay/check-business-overlay.mjs --root . && npm run check:shared-drift -- --root .`
- `cd backend && PATH=D:\msys64\mingw64\bin;... CGO_ENABLED=1 go test -race -count=1 ./pkg/requestlimits ./internal/middleware ./cmd/server`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . && node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict && node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict`

## Acceptance Criteria

- A1 官方 pantheon-base-v0.26.5 release/tag/资产 SHA-256 校验通过，lock 指向 release 资产与 base commit 767ec3eb13ce33baafb31a30213b16977308039a。
- A2 clean rebuild 与 shared-drift/overlay/inheritance 检查通过，VERSION=0.26.5。
- A3 Base requestlimits/middleware/Vite 文件与官方资产一致，OPS overlay 业务文件保持完整。

## Linkage

- Task ID: `2026-12-20-ops-v0265-foundation-consume`
- Task Manifest: `.harness/tasks/2026-12-20-ops-v0265-foundation-consume/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-20-ops-v0265-foundation-consume/`
- Review File: `.harness/evidence/2026-12-20-ops-v0265-foundation-consume/review.md`
- Plan References: `.harness/tasks/2026-12-20-ops-v0265-foundation-consume/plan.md`, `.harness/tasks/2026-12-20-ops-v0265-foundation-consume/EXECUTION_QUEUE.md`

## Human Gates

- Maintainer confirmed the Phase 0 design report and Phase 3 first-batch plan; Base generic requestlimits change was authorized Base-first and published as `pantheon-base-v0.26.5`.

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/STATUS/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`、`summary.md`、`review.md` 与 clean rebuild/drift 输出来源。
