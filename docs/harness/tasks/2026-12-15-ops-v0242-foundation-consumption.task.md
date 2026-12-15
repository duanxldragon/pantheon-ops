---
title: Consume pantheon-base-v0.24.2 Foundation release with shared UI polish
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-12-15
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/PROJECT_INHERITANCE.en.md
  - foundation-release.lock.json
---

# Task Packet: 2026-12-15-ops-v0242-foundation-consumption

## Goal

Consume the official `pantheon-base-v0.24.2` Foundation release (`3f78ec03770c509b76cfa354f3ae115dd71e7d98`) in `pantheon-ops`, rebuild the Ops overlay from verified assets, refresh dependency lockfiles, update `VERSION`/lock/inheritance anchors, and verify shared drift, overlay contract, inheritance contract and frontend type-check/lint/unit/build while preserving uncommitted `opsinit` work.

## Primary Layer

inheritance-sync

## Dependency Layers

- `platform`（官方 Foundation source、发布资产与共享前端/系统文件）
- `business/*`（业务 overlay 重建与消费边界）

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` Foundation `pantheon-base-v0.24.2` (`3f78ec03770c509b76cfa354f3ae115dd71e7d98`)
- Downstream Consumers: none
- Sync Expectation: `completed`
- Release Requirement: `none`

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Owner Layer: business/*
- Coverage Dimensions:
  - behaviour
  - maintainability
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/PROJECT_INHERITANCE.en.md`
- `foundation-release.lock.json`

## Scope

### In

- 通过 `fetch:base-release -- --release pantheon-base-v0.24.2` 校验并锁定官方四资产与不可变 commit。
- 通过 `rebuild:from-base` 重建 `.tmp/clean-base-overlay`，并应用共享源码、依赖 manifest、`VERSION` 与 `.business-overlay-report.json` 更新。
- 因官方 v0.24.2 manifest `sharedPaths.frontend` 未声明 `frontend/src/assets`，从同一已验证官方重建树的 `frontend/src/assets/list-page.css` 逐字节同步共享 UI 精修样式到 Ops，并在证据中记录该 Base 打包归属缺口。
- 刷新根与前端 `package-lock.json`，同步 `docs/PROJECT_INHERITANCE.{md,en.md}` 锚点。
- 运行 shared drift、business overlay、overlay 测试、inheritance contract、前端 type-check/lint/unit/build 验证。

### Out

- 不修改业务域行为、API、数据库迁移、权限、菜单、i18n 或审计契约。
- 不修改 Base 发布资产、历史 tag 或已发布 release notes。
- 不提交或覆盖 `opsinit` 未提交工作。

## Expected Files

### Create

- `.harness/tasks/2026-12-15-ops-v0242-foundation-consumption/manifest.json`
- `docs/harness/tasks/2026-12-15-ops-v0242-foundation-consumption.task.md`
- `.harness/evidence/2026-12-15-ops-v0242-foundation-consumption/{summary.md,commands.json,review.md}`

### Modify

- `foundation-release.lock.json`
- `VERSION`
- `package.json` / `package-lock.json`
- `frontend/package.json` / `frontend/package-lock.json`
- Shared v0.24.2 files: `frontend/src/assets/list-page.css`, `frontend/src/components/data-display/AppTable.tsx`, `frontend/src/components/graph/{GraphNode,GraphStage}.tsx`, `frontend/src/core/layout/{AppLayout.tsx,index.css}`, `frontend/src/core/workspace/registry.ts`, `frontend/src/index.css`, `frontend/src/modules/auth/login/components/Login.css`, `frontend/src/modules/platform/Dashboard.{tsx,css}`, `backend/modules/system/iam/role/role_member_count_test.go`
- `.business-overlay-report.json`
- `docs/PROJECT_INHERITANCE.md` / `docs/PROJECT_INHERITANCE.en.md`
- `.harness/STATUS.md` / `.harness/TASK_INDEX.md`

### Do Not Touch

- Business source, API, migrations, permissions, menus, i18n, audit
- Uncommitted `opsinit` files (`frontend/src/core/router/businessOverlayComponentRegistry.ts`, `frontend/src/modules/businessOverlay.ts`, `frontend/src/modules/business/opsinit/`)
- Base release assets and tags

## Implementation Notes

- 官方 `pantheon-base-v0.24.2` 由 Base commit `3f78ec03` 发布：bundle SHA-256 `8c2f402173d317f13a356b3b2eb710b1e52c285fa6dec12ea0d553faece8cfbe`，`repo.tar` SHA-256 `87bf1dffb28c3c1a32b19c023444696ed4f18a9a4d97b0276c2f7e8059d69b82`。
- 重建后的共享文件与 Base v0.24.2 逐字节一致；`check:shared-drift` 覆盖 909 个声明共享文件，899 byte-identical、10 allowlisted drift。
- `frontend/src/assets/list-page.css` 不在官方 `sharedPaths.frontend` 内；Ops 从同一已验证官方重建树同步该文件以包含 #567/#568 共享 UI 精修，证据明确记录该 Base 打包归属缺口，建议后续 Base patch 将 `frontend/src/assets` 纳入共享路径契约。
- 更新后的前端依赖要求 Node 24.15+；本机 Node 24.14.0 触发 engine 告警，但 type-check/lint/build 与串行 `VITEST_MAX_WORKERS=4` 全量单测通过。

## Verification Plan

- `npm run fetch:base-release -- --release pantheon-base-v0.24.2`
- `npm run rebuild:from-base -- --target .tmp/clean-base-overlay`
- `npm run check:shared-drift -- --root .tmp/clean-base-overlay`
- `npm run check:business-overlay`
- `npm run test:business-overlay`
- `npm run check:inheritance-contract`
- `frontend`: `npm run type-check`, `npm run lint`, `npm run build`, `$env:VITEST_MAX_WORKERS=4; npm run test:unit`
- `npm run check:docs-frontmatter` / `npm run check:task-packet`

## Acceptance Criteria

- A1 官方 `pantheon-base-v0.24.2` 资产校验通过并锁定到 `3f78ec03`。
- A2 `VERSION` 为 `0.24.2`，重建树与依赖锁定刷新完成。
- A3 shared drift 909 文件 / 899 一致 / 10 allowlisted drift / 36 migrations verified；overlay 54 路径、inheritance contract 与 overlay 测试 61/61 通过。
- A4 前端 type-check/lint/build（全部 prebuild 门禁）与 76 文件 / 532 用例通过。
- A5 `opsinit` 未提交工作保持原样且未纳入提交，无业务源码改动。

## Linkage

- Task ID: `2026-12-15-ops-v0242-foundation-consumption`
- Task Manifest: `.harness/tasks/2026-12-15-ops-v0242-foundation-consumption/manifest.json`
- Evidence Directory: `.harness/evidence/2026-12-15-ops-v0242-foundation-consumption/`
- Review File: `.harness/evidence/2026-12-15-ops-v0242-foundation-consumption/review.md`
- Plan References: none
- OpenSpec Change: none
- Superpowers Plan: none

## Evidence Required

- `commands.json`：fetch/rebuild/drift/overlay/inheritance/frontend 验证结果
- `summary.md`：资产摘要、继承变更、共享 UI 同步说明、验证与剩余 gap
- `review.md`：独立只读评审

## Human Gates

- 维护者已授权发行 `pantheon-base-v0.24.2` 并在 `pantheon-ops` 消费（2026-12-15 用户指令）。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Maintainer acceptance recorded
