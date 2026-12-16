---
title: Pantheon Ops 消费 pantheon-base-v0.25.0 Design System 1.0 Foundation Release
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-16
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/contracts/PLATFORM_CONTRACT.md
---

# Task Packet: 2026-12-16-ops-v0250-foundation-consumption

## Goal

通过官方 `pantheon-base-v0.25.0` Foundation release 资产（commit `58caed654bd2c04b24809152a88f8cb75c333b96`）更新 `pantheon-ops` 的继承锁定、共享前端 Design System 1.0 文件与脚本，并重建 Ops 树、验证 shared drift / overlay / 继承契约 / 前端检查，同时保留既有未提交 `opsinit` 与 `docs/design-system/` 工作。

## Primary Layer

business/*

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` v0.25.0
- Downstream Consumers: none
- Sync Expectation: `required`
- Release Requirement: `consumer-lock-update`

## Dependency Layers

- `platform`：官方 Foundation 资产与锁文件。
- `business/*`：Ops 消费与后续 Phase 7 业务页面整改；本次消费不改业务行为。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: inheritance-consumption
- Coverage Dimensions:
  - behaviour
  - maintainability
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `business-overlay.json`
- `foundation-release.lock.json`

## Scope

### In

- 使用 `fetch:base-release -- --release pantheon-base-v0.25.0` 校验并锁定官方资产与 manifest。
- 使用 `rebuild:from-base --target .tmp/clean-base-overlay` 从官方锁定快照重建干净 Ops 树，并将共享前端/脚本/配置更新写入 Ops 树。
- 更新 `foundation-release.lock.json`、`VERSION`、`docs/PROJECT_INHERITANCE*.md`、`.business-overlay-report.json` 与任务证据。
- 验证 shared drift / business overlay / business-overlay 测试 / inheritance contract 与前端 type-check/lint/unit/build。
- 保留并恢复未提交的 `opsinit` 与 `docs/design-system/` 工作，不纳入提交。

### Out

- 不修改 Ops 业务逻辑、后端 API、数据库迁移、权限、菜单、i18n 或审计契约。
- 不修改 Base 发布资产或历史 tag。
- 不提交 `opsinit` 或 `docs/design-system/` 既有未提交工作。
- 不在本任务执行 Phase 7 页面整改（消费完成后另起任务）。

## Expected Files

### Create

- `.harness/tasks/2026-12-16-ops-v0250-foundation-consumption/manifest.json`
- `docs/harness/tasks/2026-12-16-ops-v0250-foundation-consumption.task.md`
- `.harness/evidence/2026-12-16-ops-v0250-foundation-consumption/{summary.md,commands.json,review.md}`

### Modify

- `foundation-release.lock.json`
- `VERSION`
- `frontend/package.json`
- 共享前端 `frontend/src/{index.css,assets/**,design-system/**,components/**,core/**,modules/auth/**,modules/lowcode/**,modules/platform/**,modules/system/**}`
- `frontend/scripts/**`、`frontend/tests/smoke/{platform,system}/**`（Base 锁定共享文件）
- `.business-overlay-report.json`
- `docs/PROJECT_INHERITANCE.md`、`docs/PROJECT_INHERITANCE.en.md`
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `frontend/src/modules/businessOverlay.ts`
- `frontend/src/modules/business/opsinit/`
- `docs/design-system/`
- Ops 业务源文件（`backend/modules/business/**`、`frontend/src/modules/business/**` 除 opsinit 保留区）

## Implementation Notes

- 官方资产来源：`https://github.com/duanxldragon/pantheon-base/releases/tag/pantheon-base-v0.25.0`，target commit `58caed654bd2c04b24809152a88f8cb75c333b96`，Release Gate run `49697749252`，SonarCloud main `Quality Gate OK` / unresolved issue = 0。
- 资产在消费前先备份并 stash 既有未提交工作，重建干净 overlay 后再恢复；`opsinit` 与 `docs/design-system/` 不进入消费提交。
- v0.25.0 Foundation manifest 已纳入 `frontend/src/design-system`、`frontend/src/assets` 与设计 Token/对比度脚本，消费后应无需手工同步共享文件。

## Verification Plan

- `npm run fetch:base-release -- --release pantheon-base-v0.25.0`
- `npm run rebuild:from-base -- --target .tmp/clean-base-overlay`
- `npm run check:shared-drift -- --root .tmp/clean-base-overlay`
- `npm run check:business-overlay`
- `npm run test:business-overlay`
- `npm run check:inheritance-contract`
- `frontend`: `npm run type-check`, `npm run lint`, `npm run build`, `npm run test:unit`
- 确认 `opsinit` 与 `docs/design-system/` 未提交工作恢复且未进入提交

## Acceptance Criteria

- A1 官方 `pantheon-base-v0.25.0` 资产校验并锁定在 `foundation-release.lock.json`（commit `58caed654bd2c04b24809152a88f8cb75c333b96`，bundle/repo SHA-256 与官方一致）。
- A2 `VERSION=0.25.0`，Ops 树按官方快照重建并应用共享 Design System 1.0 文件与脚本。
- A3 shared drift、business overlay、inheritance contract 与 business-overlay 测试通过。
- A4 前端 type-check / lint / build / unit 通过。
- A5 `opsinit` 与 `docs/design-system/` 既有未提交工作保持原位且未纳入消费提交；无业务行为改动。

## Linkage

- Task ID: `2026-12-16-ops-v0250-foundation-consumption`
- Task Manifest: `.harness/tasks/2026-12-16-ops-v0250-foundation-consumption/manifest.json`
- Evidence Directory: `.harness/evidence/2026-12-16-ops-v0250-foundation-consumption/`
- Review File: `.harness/evidence/2026-12-16-ops-v0250-foundation-consumption/review.md`
- Plan References: `docs/PROJECT_INHERITANCE.md`
- OpenSpec Change: none
- Superpowers Plan: none

## Evidence Required

- `commands.json`（fetch/rebuild/drift/overlay/tests/frontend/restore 校验）
- `summary.md`（资产校验、变更文件、验证结果、保留工作、剩余 gap）
- `review.md`（独立只读 L2 review）

## Human Gates

- 维护者已授权在 Base 门禁通过并发布 v0.25.0 后由 `pantheon-ops` 官方消费（本次用户指令）。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Ops consumption verified
- [x] Maintainer acceptance recorded
