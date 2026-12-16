---
title: Pantheon Ops 消费 pantheon-base-v0.26.0 并落地共享设计契约门禁
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-17
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/contracts/PLATFORM_CONTRACT.md
---

# Task Packet: 2026-12-17-ops-v0260-foundation-and-design-contract

## Goal

通过官方 `pantheon-base-v0.26.0` Foundation release（Base commit `0845e088589d51a555055302480b9f8f1e220be8`）更新 `pantheon-ops` 继承锁与共享 Design System 资产，删除旧 `frontend/src/design-system`，迁移 Ops 业务模块历史 Token 别名/硬编码颜色到 canonical Token，新增并接入 Ops 共享设计契约门禁，验证 shared drift / overlay / inheritance / 前端/后端门禁。

## Primary Layer

business/*

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` v0.26.0
- Downstream Consumers: none
- Sync Expectation: `required`
- Release Requirement: `consumer-lock-update`

## Dependency Layers

- `platform`：官方 Foundation 资产、共享 Token/Theme/组件与锁文件。
- `business/*`：Ops 业务 overlay、共享设计契约门禁、业务模块 Token 别名清理；不改业务行为。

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

- 使用 `fetch:base-release -- --release pantheon-base-v0.26.0` 校验并锁定官方四资产与 manifest。
- 从官方锁定快照同步共享 `frontend/src/core/theme/**`、Token/架构脚本、基线、index.css、package prebuild 与 structure contract；删除 `frontend/src/design-system`。
- 将 Ops 业务模块 12 个文件中的历史 Token 别名与 K8sSyncCenter 字面量颜色迁移为 canonical Token/CSS 计算，保持数值/主题等价。
- 新增 `scripts/check-shared-design-contract.mjs` 与测试，接入 package scripts、`quality.yml`、`check:business-foundation`、`business-overlay.json` overlay 清单和继承文档。
- 重建并校验 clean overlay、shared drift、overlay tests、inheritance contract、前端 type-check/lint/build/unit 与 Windows CGO Go race；刷新 `.business-overlay-report.json` 与 STATUS/TASK_INDEX/证据/独立 review。

### Out

- 不修改 Ops 业务 API、数据库迁移、权限、菜单、i18n、审计或页面业务流程。
- 不修改 Base 仓库/发布资产/历史 tag。
- 不建立 Ops 第二套全局 Token/Theme 或 consumer token baseline。
- 不在本任务执行真实数据 UI 回归与最终验收报告（后续 PR-5 任务）。

## Expected Files

### Create

- `scripts/check-shared-design-contract.mjs`
- `tests/scripts/check-shared-design-contract.test.mjs`
- `frontend/config/design-token-baseline.json`
- `frontend/scripts/check-frontend-architecture.mjs`
- `frontend/src/core/theme/**`
- `.harness/tasks/2026-12-17-ops-v0260-foundation-and-design-contract/manifest.json`
- `docs/harness/tasks/2026-12-17-ops-v0260-foundation-and-design-contract.task.md`
- `.harness/evidence/2026-12-17-ops-v0260-foundation-and-design-contract/{summary.md,commands.json,review.md}`

### Modify

- `foundation-release.lock.json`、`VERSION`
- `frontend/package.json`、`frontend/src/index.css`、`frontend/scripts/check-{contrast,design-tokens}.mjs`、`frontend/scripts/generate-design-tokens.mjs`
- `frontend/src/components/graph/graph-stage.css`、`frontend/src/modules/business/**`
- `frontend/tests/smoke/README.md`、`scripts/harness/check-structure-contract.mjs`
- `package.json`、`business-overlay.json`、`.github/workflows/quality.yml`
- `docs/PROJECT_INHERITANCE.md`、`docs/PROJECT_INHERITANCE.en.md`
- `.business-overlay-report.json`、`.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base` 仓库、发布 tag/资产与历史发布说明
- `backend/modules/business/**` 业务逻辑、迁移与测试
- 业务 API/权限/菜单/i18n/审计行为
- 历史 evidence 与归档文档

## Implementation Notes

- 官方资产：`https://github.com/duanxldragon/pantheon-base/releases/tag/pantheon-base-v0.26.0`，commit `0845e088589d51a555055302480b9f8f1e220be8`，Release Gate run `49838823273`，Full Smoke run `49838823339`，SonarCloud main analysis `dde4e16a-d377-4781-b440-4ca7f049b0c7` QG `OK` / unresolved `0`；bundle SHA-256 `df6c407ca901dc7ef7c809ab1823f2d8031daaefe8a01996649a2d4fcdcbfca8`，repo.tar SHA-256 `560b24bbd142be377e9a64a1db4ad6ecd97bf2269516768e3b754733ec2466d2`。
- Ops allowed-drift 文件（`business.go`/`component_registry.go`/`componentRegistry.ts`/`modules.ts`/`package.json`/`cleanup-generated-modules.mjs`/smoke README）必须以 clean rebuild 合并后的版本为准，不能直接用 Base 快照覆盖 Ops overlay 钩子。
- 旧 Token 迁移保持数值等价：fine-tuned spacing 使用 `calc(var(--p-space-*) ± ...)`，`--danger-border` 展开为 index.css 同值 `color-mix`，`--border-subtle` 为原本未定义变量按当前无边框 computed 表现映射为 `none`；K8sSyncCenter fallback 使用 `core/theme` 类型化 `primitiveTokens` 的具体十六进制色值（运行态优先读取 computed canonical CSS 变量），保持 ECharts canvas 颜色有效。
- 共享门禁脚本/测试不能包含与自身检测规则冲突的 legacy 路径字面量（使用组合常量避免架构门禁自匹配）。
- Ops overlay `frontend/.prettierignore` 同步排除 `src/core/theme/tokens/tokens.generated.css`，避免 pre-commit lint-staged Prettier 改写生成 CSS 导致 `tokens:check` 失配；生成 CSS 保持由 TS Token 源直接生成。

## Verification Plan

- `npm run fetch:base-release -- --release pantheon-base-v0.26.0`
- `npm run rebuild:from-base -- --target .tmp/clean-base-overlay`
- `npm run check:business-overlay`、`npm run test:business-overlay`
- `npm run check:shared-drift -- --root .tmp/clean-base-overlay`、`npm run check:shared-drift`
- `npm run check:inheritance-contract`、`npm run check:shared-design-contract`、`npm run test:shared-design-contract`
- `npm run check:business-ui-contract`、`npm run check:ui-tokens`、`npm run check:structure`、`npm run check:docs-frontmatter`、`npm run check:encoding`、`npm run check:checker-wiring`
- `frontend`: `tokens:check`、`check:design-tokens`、`check:frontend-architecture`、`check:contrast`、`check:ui-contract`、`type-check`、`lint`、`build`、`test:unit`（最终树重跑）
- `backend`: Windows MinGW CGO `go test -race ./...`

## Acceptance Criteria

- A1 官方 v0.26.0 资产校验并锁定（commit、四资产 SHA256、Release Gate/Sonar 证据）。
- A2 共享 v0.26.0 资产同步、旧目录删除、allowed-drift overlay 钩子与 business scripts 保留。
- A3 Ops 业务旧 Token/字面量颜色清零；strict token gate 与 architecture gate 通过。
- A4 共享设计契约门禁/测试/CI/overlay 清单/文档/anchors/web report 完整更新。
- A5 shared drift、overlay 61/61、inheritance、前端构建/538 单测、Go race 全部通过；独立只读 review 与证据完成。

## Linkage

- Task ID: `2026-12-17-ops-v0260-foundation-and-design-contract`
- Task Manifest: `.harness/tasks/2026-12-17-ops-v0260-foundation-and-design-contract/manifest.json`
- Evidence Directory: `.harness/evidence/2026-12-17-ops-v0260-foundation-and-design-contract/`
- Review File: `.harness/evidence/2026-12-17-ops-v0260-foundation-and-design-contract/review.md`
- Plan References: `docs/PROJECT_INHERITANCE.md`
- OpenSpec Change: none
- Superpowers Plan: none

## Evidence Required

- `commands.json`（fetch/rebuild/drift/overlay/tests/frontend/backend/gates）
- `summary.md`（资产校验、迁移清单、验证结果、剩余 gap）
- `review.md`（独立只读 L2 review）

## Human Gates

- 维护者授权按任务书顺序执行 Base → Ops 前端目录收敛与 Design System 治理（Base v0.26.0 已发布后同步）。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
