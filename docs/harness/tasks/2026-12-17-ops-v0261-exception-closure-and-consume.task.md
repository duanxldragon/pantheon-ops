---
title: Pantheon Ops 收口 v0.26.0 例外并消费 pantheon-base-v0.26.1
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-17
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/contracts/PLATFORM_CONTRACT.md
---

# Task Packet: 2026-12-17-ops-v0261-exception-closure-and-consume

## Goal

处理 v0.26.0 验收中保留的 Ops 既有例外并消费 Base 修复版本 `pantheon-base-v0.26.1`：补齐业务 `common.copy` 多语言 key，清理来自未合并本地分支的过期 `operations.k8s.pod.menu` 本地 DB 菜单行，同步 v0.26.1 可访问状态色/hard-blocking 对比度门禁/文档锚点，验证 K8s smoke 20/20 与全部门禁，并完成跨仓库例外收口记录。

## Primary Layer

business/*

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` v0.26.1
- Downstream Consumers: none
- Sync Expectation: `required`
- Release Requirement: `consumer-lock-update`

## Dependency Layers

- `platform`：Base v0.26.1 官方资产、可访问状态语义色、硬性对比度门禁与发布证据。
- `business/*`：Ops `common.copy` 业务 i18n 资源、过期本地 DB 菜单数据清理、消费锁与验收证据。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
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

- 在 `frontend/src/i18n/resources/business/{zh-CN,en-US,fr-FR,ja-JP,ko-KR}.ts` 增加缺失的 `common.copy` 翻译（复制/Copy/Copier/コピー/복사）。
- 根因确认 `operations.k8s.pod.menu` 原始 key 来自未合并分支 `codex/o06-k8s-workload` 写入本地 DB 的过期 `system_menu` 行（id 349，路径 `/business/k8s/pod`，当前 main 无该路由/seed）；仅清理本地 DB 该行及 `system_role_menu` 关联（1 条），不向 main 引入死路由或伪翻译。
- 通过官方 `npm run fetch:base-release -- --release pantheon-base-v0.26.1` 校验并锁定 v0.26.1 四资产与 release commit；`VERSION=0.26.1`。
- 从官方快照同步 `frontend/src/core/theme/**`（可访问状态色）、`frontend/scripts/check-contrast.mjs`（120 项 hard blocking）、严格 Token/架构脚本/基线、structure contract 与文档契约；保留 Ops overlay 钩子、business smoke 脚本与业务 locale 修改。Base 自带 token 单测由 Base 发布验证（7/7），Ops `lock.sharedPaths` 不包含 `frontend/tests/unit/core/theme`，不手工复制该 Base-only 测试。
- 验证 Ops：`tokens:check`、`check:contrast`（0 advisory）、`check:design-tokens` strict、`check:frontend-architecture`、type-check/lint/build、单测、K8s smoke 20/20、shared drift/overlay/inheritance/shared-design-contract、structure/encoding/docs-frontmatter 与 clean rebuild。
- 更新 `docs/PROJECT_INHERITANCE*.md` 锚点至 v0.26.1、`.business-overlay-report.json`、STATUS/TASK_INDEX 与跨仓库最终报告收口附注（Base 后续 closure PR）。

### Out

- 不修改 Ops 后端/业务页面/API/权限/菜单/i18n 契约（仅补一个缺失 `common.copy` 展示翻译）。
- 不修改 Base 仓库/发布资产/历史 tag。
- 不在 Ops 新增第二套全局 Token/Theme 或对比度 advisory 例外。

## Expected Files

### Create

- `.harness/tasks/2026-12-17-ops-v0261-exception-closure-and-consume/manifest.json`
- `docs/harness/tasks/2026-12-17-ops-v0261-exception-closure-and-consume.task.md`
- `.harness/evidence/2026-12-17-ops-v0261-exception-closure-and-consume/{summary.md,commands.json,review.md,pr-body.md,local-db-cleanup.md}`

### Modify

- `frontend/src/i18n/resources/business/{zh-CN,en-US,fr-FR,ja-JP,ko-KR}.ts`
- `frontend/src/modules/business/v12locales/{zh-CN,en-US,fr-FR,ja-JP,ko-KR}.json`
- `foundation-release.lock.json`、`VERSION`
- `frontend/src/core/theme/tokens/**`、`frontend/scripts/check-contrast.mjs`、`frontend/config/design-token-baseline.json`、`scripts/harness/check-structure-contract.mjs`、相关共享脚本/文档（官方 v0.26.1 快照；Base-only `frontend/tests/unit/core/theme/tokens.test.ts` 不在 Ops `sharedPaths` 中，不同步）
- `docs/PROJECT_INHERITANCE.md`、`docs/PROJECT_INHERITANCE.en.md`
- `.business-overlay-report.json`、`.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base` 发布资产/tag/历史说明
- `backend/modules/business/**` 业务行为/迁移/测试（保留既有 allowed-drift overlay 钩子）
- 历史 evidence 与归档文件

## Implementation Notes

- 根因：侧栏原始 key `operations.k8s.pod.menu` 是本地 DB 中残留的未合并分支菜单行（id 349，path `/business/k8s/pod`，module `business.k8s`，父菜单 145），当前 main 无该路由与 seed；清理该行及 1 条角色关联后，配合 `common.copy` 补齐，K8s smoke 20/20 通过。
- v0.26.1 共享文件同步后 Ops `check:contrast` 必须为 120 项 hard PASS / 0 advisory；保留 `.prettierignore` 对 `tokens.generated.css` 的忽略和既有 allowed-drift 钩子。

## Verification Plan

- `npm run fetch:base-release -- --release pantheon-base-v0.26.1`、`npm run rebuild:from-base -- --target .tmp/clean-base-overlay`
- `cd frontend && npm run tokens:check && npm run check:contrast && npm run check:design-tokens && npm run check:frontend-architecture && npm run check:ui-contract && npm run type-check && npm run lint && npm run build && npm run test:unit`
- `cd frontend && npm run test:smoke:business:k8s`（20/20）
- `npm run check:shared-design-contract && npm run test:shared-design-contract && npm run check:inheritance-contract && npm run check:business-overlay && npm run test:business-overlay && npm run check:structure && npm run check:encoding && npm run check:docs-frontmatter && npm run check:shared-drift`
- `npm run check:task-packet`、`check-evidence`、`check-review --strict`

## Acceptance Criteria

- A1 `common.copy` 5 语言翻译补齐；过期本地菜单行清理有 SQL 根因证据；K8s smoke 20/20 PASS。
- A2 官方 v0.26.1 资产锁定/校验、`VERSION=0.26.1`、共享可访问 Token/硬性对比度门禁/结构契约/文档锚点同步，overlay 钩子保留。
- A3 门禁全绿：contrast 120 hard PASS/0 advisory、token/architecture/type-check/lint/build/unit、inheritance/shared-drift/overlay/shared-design-contract/structure/encoding/docs。
- A4 Ops 任务证据/评审/STATUS/TASK_INDEX 与跨仓库报告收口完整；无凭据或无关运行时改动。

## Linkage

- Task ID: `2026-12-17-ops-v0261-exception-closure-and-consume`
- Task Manifest: `.harness/tasks/2026-12-17-ops-v0261-exception-closure-and-consume/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-17-ops-v0261-exception-closure-and-consume/`
- Review File: `.harness/evidence/2026-12-17-ops-v0261-exception-closure-and-consume/review.md`
- Plan References: `docs/PROJECT_INHERITANCE.md`

## Evidence Required

- `commands.json`（release fetch/rebuild/locale/DB cleanup/contrast/frontend/K8s smoke/gates）
- `summary.md`（根因、同步、验证、clean overlay、残余）
- `local-db-cleanup.md`（本地 DB 过期菜单清理脱敏前后查询摘要）
- `review.md`（独立只读 L2 review）

## Human Gates

- 维护者要求处理最终验收中明确保留的既有例外。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
