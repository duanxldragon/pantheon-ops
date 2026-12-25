---
title: 完善 Ops 文档、品牌与登录体验、补齐 i18n 并消费 pantheon-base-v0.26.8
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-25
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - foundation-release.lock.json
  - business-overlay.json
---

# Task Packet: 2026-12-25-ops-docs-branding-i18n-v0267

## Goal

更新 pantheon-ops 文档与 README，明确消费的 Base 版本；将登录页描述和登录后左上角品牌切换为 Pantheon Ops；补齐 Ops 侧 i18n 遗漏键；通过官方 Foundation release 消费 `pantheon-base-v0.26.8` 并完成验证。

## Primary Layer

business/*

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base-v0.26.8`
- Downstream Consumers: pantheon-ops main
- Sync Expectation: `required`
- Release Requirement: `none`

## Dependency Layers

- `platform`: 官方 Foundation release v0.26.8 共享资源与 contracts i18n 钩子能力（含 v0.26.7 共享语言键）。
- `business/*`: Ops 文档、品牌 seed、业务 i18n、品牌资产与业务测试。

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
- `README.md`

## Baseline

- Ops main: `25e77054`（消费 v0.26.6）
- Foundation: `pantheon-base-v0.26.6` → `pantheon-base-v0.26.8`
- Base commit: `1bbf57854b89941bfa7178285e05b07423743adb`

## Scope

### In

- 丰富中英文 README、文档索引与继承说明，明确消费 `pantheon-base-v0.26.8`、提交、锁文件和能力边界。
- 增加 `frontend/public/brand/pantheon-ops.svg` 并通过 `business-overlay.json` 声明为 Ops 品牌资产。
- `opsinit` 启动 seed 设置 `site.name=Pantheon Ops`、`site.logo=/brand/pantheon-ops.svg`，覆盖 5 语言登录文案、应用名与页脚；仅替换缺失/Base 默认值，保留自定义；调用 Base `i18n.ReloadDefaultCache()`。
- 补齐 `shared/locales` 5 语言 12 个 `common.*` 键与 `v12locales/en-US.json` 5 个业务键。
- 官方 `fetch:base-release` + clean rebuild 消费 v0.26.8，同步 contracts i18n 钩子、共享缓存源码、锁/VERSION/report/release notes；`opsinit` 改用 contracts 钩子修复边界。
- 运行单测、i18n 审计、类型检查、overlay/shared-drift/inheritance 与文档任务包门禁。

### Out

- 手抄或私改 Base 共享实现；编辑已发布 Base release 资产。
- 改变其他业务权限/菜单/迁移语义。
- 未实际渲染却声称完成视觉验收（本会话未做浏览器视觉截图）。

## Expected Files

### Create

- `frontend/public/brand/pantheon-ops.svg`
- `docs/release-notes/RELEASE_NOTES_v0.26.7.md`
- `docs/release-notes/RELEASE_NOTES_v0.26.8.md`
- `backend/pkg/contracts/i18n_hooks.go` / `i18n_hooks_test.go`（由 Base v0.26.8 clean rebuild 同步）
- `docs/harness/tasks/2026-12-25-ops-docs-branding-i18n-v0267.task.md`
- `.harness/evidence/2026-12-25-ops-docs-branding-i18n-v0267/{commands.json,summary.md,review.md}`

### Modify

- `README.md` / `README.en.md`
- `docs/README.md` / `docs/README.en.md`
- `docs/PROJECT_INHERITANCE.md` / `docs/PROJECT_INHERITANCE.en.md`
- `docs/release-notes/README.md` / `docs/release-notes/README.en.md`
- `business-overlay.json`
- `foundation-release.lock.json`
- `VERSION`
- `.business-overlay-report.json`
- `backend/modules/business/opsinit/module.go`
- `backend/modules/business/opsinit/module_test.go`
- `frontend/src/modules/business/shared/locales/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.json`
- `frontend/src/modules/business/v12locales/en-US.json`

### Do Not Touch

- `../pantheon-base/**`
- Base release tag/assets
- Base shared implementation outside declared overlay

## Implementation Notes

- Brand asset is an Ops-only path declared in `business-overlay.json`; it does not overwrite Base files.
- Ops brand i18n rows use `contracts.BuiltinI18nLocaleValue` to detect untouched Base defaults; customized rows are kept.
- Base v0.26.8 adds the cross-layer i18n contract bridge (`contracts.ReloadI18nDefaultCache`/`BuiltinI18nLocaleValue`) and keeps v0.26.7 shared `common.empty`/`common.error`/`common.skipToContent`; Ops `opsinit` uses `backend/pkg/contracts` instead of importing system/i18n internals.
- Browser-rendered visual verification of the new logo/login page was not executed in this session; recorded as an explicit gap.

## Verification Plan

- Official release fetch/lock + clean rebuild overlay/shared-drift checks.
- Root overlay/shared-drift/shared-design-contract/inheritance checks.
- `go test ./modules/business/opsinit`.
- Frontend `audit-i18n-locales.mjs` and `tsc -b`.
- Harness/docs/task packet/evidence/review checks.

## Acceptance Criteria

- A1 README 与文档准确说明消费 `pantheon-base-v0.26.8`、提交 `1bbf57854b89941bfa7178285e05b07423743adb`、锁文件与能力。
- A2 登录页与左上角品牌 seed 生效逻辑正确且保留管理员自定义。
- A3 i18n 缺失键清零、五语言键集一致。
- A4 官方 release 消费、clean rebuild、overlay/shared-drift/inheritance 通过。
- A5 单测、类型检查、任务包/证据/评审门禁通过；视觉未渲染差距记录。
- A6 无凭据泄漏或不相关改动。

## Linkage

- Task ID: `2026-12-25-ops-docs-branding-i18n-v0267`
- Task Manifest: `.harness/tasks/2026-12-25-ops-docs-branding-i18n-v0267/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-25-ops-docs-branding-i18n-v0267/`
- Review File: `.harness/evidence/2026-12-25-ops-docs-branding-i18n-v0267/review.md`
- Plan References: `docs/PROJECT_INHERITANCE.md`, `foundation-release.lock.json`

## Human Gates

- Maintainer instruction: complete all 5 tasks with issues cleared first.
- Independent reviewer unavailable in this session; review gap recorded in review.md.

## Evidence Required

- `commands.json`、`summary.md`、`review.md`，以及官方 release 资产校验、clean rebuild/drift 输出、Go 单测、i18n 审计、前端类型与构建输出。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Docs/branding/i18n implemented
- [x] Base v0.26.8 consumed and lock updated
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
