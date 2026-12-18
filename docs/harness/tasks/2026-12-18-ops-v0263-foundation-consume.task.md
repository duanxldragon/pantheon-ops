---
title: Pantheon Ops 消费 pantheon-base-v0.26.3 Foundation Release
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-18
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
---

# Task Packet: 2026-12-18-ops-v0263-foundation-consume

## Goal

消费官方 `pantheon-base-v0.26.3`，把 Base 本轮共享上传安全加固、共享壳层工作区菜单过滤、CodeQL/Security Gates 同步与共享文件修复锁定到 Ops；保留 Ops repository overlay、业务 Go 依赖与 allowed-drift 钩子，完成 clean rebuild、overlay/shared drift/inheritance/design/文档门禁与构建验证。

## Primary Layer

business/*

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` v0.26.3
- Downstream Consumers: none
- Sync Expectation: `required`
- Release Requirement: `consumer-lock-update`

## Dependency Layers

- `platform`：Base v0.26.3 提供共享上传安全加固（下载代理 URL、配置失败关闭、上传大小限制、内容签名校验、原子写入与符号链接防护）、共享壳层工作区菜单过滤、CodeQL PR delta/Security Gates 同步与共享设计/前端契约文件。
- `business/*`：Ops 仅消费官方共享快照，保留业务 overlay、overlay 钩子与业务配置；不修改业务页/API/权限/菜单/i18n/迁移行为。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: inheritance-sync
- Coverage Dimensions:
  - behaviour
  - maintainability
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `business-overlay.json`
- `foundation-release.lock.json`
- `.foundation/allowed-drift.json`

## Scope

### In

- 通过官方 `fetch:base-release -- --release pantheon-base-v0.26.3` 校验 GitHub Release 四个资产、SHA256、manifest 与不可变 tag，更新 `foundation-release.lock.json` 与 `VERSION=0.26.3`。
- 从已校验快照复制 959 个共享文件，并从 HEAD 恢复 10 个 allowed-drift Ops overlay 文件，保留 Ops repository overlay 与业务覆盖。
- 更新 `docs/PROJECT_INHERITANCE.md` / `.en.md` 版本与 Base commit 锚点。
- 执行 clean overlay rebuild、active/clean shared drift、overlay 合同与测试、inheritance、shared design、Security Gates 测试、前端 type-check/lint/build/unit、后端共享包测试与构建、结构与编码/文档门禁。
- 记录任务包、commands/summary/review/pr-body 证据，刷新 overlay 报告、STATUS/TASK_INDEX，并提交消费 PR。

### Out

- 不在 Ops 修改 Base 仓库、release 资产、tag 或历史。
- 不改变业务页面/API/权限/菜单/i18n/migration/seed 或业务产品行为。
- 不删除既有 Ops overlay 或降级依赖/门禁，不写入任何凭据。

## Expected Files

### Create

- `.harness/tasks/2026-12-18-ops-v0263-foundation-consume/manifest.json`
- `docs/harness/tasks/2026-12-18-ops-v0263-foundation-consume.task.md`
- `.harness/evidence/2026-12-18-ops-v0263-foundation-consume/{summary.md,commands.json,review.md,pr-body.md}`
- `backend/internal/middleware/body_limit_middleware_test.go`

### Modify

- `foundation-release.lock.json`、`VERSION`
- `backend/internal/middleware/body_limit_middleware.go`
- `backend/modules/system/config/setting/setting_handler.go`
- `backend/pkg/upload/service.go`、`backend/pkg/upload/service_test.go`
- `docs/PROJECT_INHERITANCE.md`、`docs/PROJECT_INHERITANCE.en.md`
- `frontend/tests/smoke/business/deploy/deploy-api.spec.ts`、`deploy-pages.spec.ts`（真实 gzip 夹具）
- `.business-overlay-report.json`
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base` 发布资产/tag/历史
- `backend/modules/business/**` 业务产品行为
- `frontend/src/modules/business/**` 业务 UI/i18n 行为
- 历史 evidence 归档文件

## Implementation Notes

- 官方 `fetchFoundationRelease` 锁定 `pantheon-base-v0.26.3`（Base commit `f6ed744cf7ea2a067e894e6f1c6a5f0a96229498`；annotated tag object `aac0bc52a8887a5e8b9aa9df2986c6ba2c6ac30d`；bundle SHA-256 `90a1c6cc0bb8088c926fa5fe5fa57021ce65b6109b658ada1ee195e970c920f7`；repo.tar SHA-256 `cb68da01f5693a4223113e9d72c952dfcbd7db34eb4db720ee4bf010fc986b4e`）。
- `apply-base-shared.mjs` 复制 959 个共享文件并恢复全部 10 个 allowed-drift 文件；本轮实际共享差异集中在上传服务/设置处理/中间件及测试、VERSION 与 lock，工作区菜单修复在 Ops 与 Base 已一致。
- clean rebuild 生成 5664 个 declared/generated Ops owned files；干净树与活动树的 shared drift 均为 960 shared/950 identical/10 allowlisted/462 skipped/36 derived migrations。干净树的临时 release 缓存下载被截断，替换为已校验的官方缓存资产后重跑通过。
- 未修改业务 API、菜单、权限、i18n、数据库迁移或 seed；未写入凭据。

## Verification Plan

- `node scripts/business-overlay/foundation-release.mjs --release pantheon-base-v0.26.3`（等价于 `npm run fetch:base-release -- --release pantheon-base-v0.26.3`）
- `node scripts/business-overlay/rebuild-from-base.mjs --target .tmp/clean-base-overlay`
- `node scripts/business-overlay/check-business-overlay.mjs --root .tmp/clean-base-overlay`
- `check:shared-drift`（live 与 clean）
- `check:business-overlay`、`test:business-overlay`
- `check:inheritance-contract`、`check:shared-design-contract`、`test:shared-design-contract`
- 共享 Security Gates 测试、前端 type-check/lint/build/unit、后端共享包测试与 `go build ./...`
- `check:structure`、`check:encoding`、`check:docs-frontmatter`
- 最终 task-packet/evidence/review 与 overlay report 校验

## Acceptance Criteria

- A1 官方 v0.26.3 资产、tag、manifest 与 lock 校验通过；`VERSION=0.26.3`；inheritance 锚点同步。
- A2 共享上传、中间件、设置与前端壳层修复已从官方快照同步；10 个 allowed-drift overlay 文件保持；无共享漂移。
- A3 overlay/shared drift/inheritance/shared design/security/前端/后端/结构/编码/文档门禁通过，无秘密泄露。
- A4 任务包、证据、overlay report、STATUS/TASK_INDEX 和 Ops 消费 PR 完整。

## Linkage

- Task ID: `2026-12-18-ops-v0263-foundation-consume`
- Task Manifest: `.harness/tasks/2026-12-18-ops-v0263-foundation-consume/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-18-ops-v0263-foundation-consume/`
- Review File: `.harness/evidence/2026-12-18-ops-v0263-foundation-consume/review.md`
- Plan References: `docs/PROJECT_INHERITANCE.md`

## Evidence Required

- `commands.json`：fetch/apply/clean rebuild/overlay/shared drift/inheritance/design/security/frontend/backend/docs checks
- `summary.md`：官方资产校验、共享同步、overlay 保留与验证总结
- `review.md`：验证审查记录与机器可读结论
- `pr-body.md`：Ops 消费 PR 描述

## Human Gates

- 维护者要求：将 pantheon-ops 升级并消费 pantheon-base 最新版本 v0.26.3。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
