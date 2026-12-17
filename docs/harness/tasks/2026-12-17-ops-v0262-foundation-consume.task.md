---
title: Pantheon Ops 消费 pantheon-base-v0.26.2 Security Gates 共享同步
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-17
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/contracts/PLATFORM_CONTRACT.md
---

# Task Packet: 2026-12-17-ops-v0262-foundation-consume

## Goal

消费官方 `pantheon-base-v0.26.2`，将 Base-first 回收的严格 Security Gates 共享脚本/测试与共享依赖安全升级锁定到 Ops；保持 Ops 仓库 overlay 的 `.github/workflows/security.yml` 与业务 Go 依赖 overlay（`github.com/pkg/sftp v1.13.13`），登记 Ops 专属 live smoke helper 为 repository overlay 以消除 shared drift，完成 clean rebuild、安全门禁、inheritance/overlay/design 合同验证和独立审查。

## Primary Layer

business/*

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` v0.26.2
- Downstream Consumers: none
- Sync Expectation: `required`
- Release Requirement: `consumer-lock-update`

## Dependency Layers

- `platform`：Base v0.26.2 提供严格 Security Gates 共享脚本/测试、共享依赖安全版本（Go 1.26.12、`golang.org/x/net v0.64.0`、`golang.org/x/crypto v0.60.0`、frontend semver 修复）及不可变 Foundation 资产。
- `business/*`：Ops 保留业务 overlay、live K8s/Prometheus smoke helper 与现有业务行为不变。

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

## Scope

### In

- 通过官方 `npm run fetch:base-release -- --release pantheon-base-v0.26.2` 校验四个资产、SHA256、manifest、不可变 tag object 并更新 `foundation-release.lock.json` 与 `VERSION=0.26.2`。
- 同步官方共享快照，保持 Ops `.github/workflows/security.yml` repository overlay 和 `business-overlay.json` 中 `goDependencies`（含 `github.com/pkg/sftp v1.13.13`）；确认严格 Security Gates 共享脚本/测试与 Base v0.26.2 一致。
- 将 Ops 专属 live smoke helper 从共享目录 `frontend/tests/smoke/helpers/live-env.ts` 迁入业务 overlay 目录 `frontend/tests/smoke/business/helpers/live-env.ts`，在 `business-overlay.json` 声明 `frontend/tests/smoke/business/helpers` 并更新 live specs import，使 live 与 clean rebuild 的 shared drift 均通过。
- 执行 clean overlay rebuild、`check:business-overlay`、live/clean `check:shared-drift`、`test:business-overlay`、`check:inheritance-contract`、`check:shared-design-contract`、`test:shared-design-contract`、共享 Security Gates 测试、structure/encoding/docs-frontmatter/task-packet/evidence/review 检查。
- 更新 `docs/PROJECT_INHERITANCE*.md` 锚点、`.business-overlay-report.json`、STATUS/TASK_INDEX、evidence 和 Ops 消费 PR。

### Out

- 不在 Ops 修改 Base 仓库、release 资产、tag 或历史。
- 不改变业务页面/API/权限/菜单/i18n/migration/seed 或业务产品行为。
- 不删除 Ops security workflow 的既有 pin/concurrency，不弱化依赖扫描门禁或加入 `continue-on-error`/`|| true`。
- 不降级 Ops 前端 lockfile 已有依赖，不落盘或输出凭据。

## Expected Files

### Create

- `.harness/tasks/2026-12-17-ops-v0262-foundation-consume/manifest.json`
- `docs/harness/tasks/2026-12-17-ops-v0262-foundation-consume.task.md`
- `.harness/evidence/2026-12-17-ops-v0262-foundation-consume/{summary.md,commands.json,review.md,pr-body.md}`

### Modify

- `foundation-release.lock.json`、`VERSION`
- `business-overlay.json`
- `docs/PROJECT_INHERITANCE.md`、`docs/PROJECT_INHERITANCE.en.md`
- `backend/go.mod`、`backend/go.sum`
- `frontend/tests/smoke/business/helpers/live-env.ts`（move）、`frontend/tests/smoke/business/k8s/k8s-live.spec.ts`、`frontend/tests/smoke/business/observability-live.spec.ts`
- `docs/quality-governance/security-gates/security-gates-final-acceptance.md`
- `.business-overlay-report.json`
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base` 发布资产/tag/历史说明
- `backend/modules/business/**` 业务产品行为（既有 overlay hook 除外）
- `frontend/src/modules/business/**` 业务 UI/i18n 行为
- 历史 evidence 归档文件

## Implementation Notes

- 官方 `fetch:base-release` 锁定 `pantheon-base-v0.26.2`（`be15c0750a9b67f95ffe5a4588104abbfd7c285b`），并核对 bundle/repo.tar 的 SHA-256 与 sidecar、manifest、annotated tag object。
- `apply-base-shared` 后从 HEAD 恢复 10 个既有 allowed-drift Ops overlay 文件（业务注册 hook、overlay registry、`frontend/package.json` 业务 smoke scripts、cleanup script、smoke README），避免共享快照覆盖业务扩展点；保留 `.github/workflows/security.yml` 与 `business-overlay.json` 中 `github.com/pkg/sftp v1.13.13`。
- `frontend/tests/smoke/helpers/live-env.ts` 仅由 Ops 业务 live smoke 使用且原位于共享目录；按 Base-first 边界迁入 `frontend/tests/smoke/business/helpers/live-env.ts`，将 `frontend/tests/smoke/business/helpers` 声明到 `businessPaths`，同步更新两处 live spec import，并在 `businessSmokeScripts` 声明 `test:smoke:business:observability:live` / `test:smoke:business:k8s:live`，使 clean rebuild 与 live tree 都不再产生 shared drift 且保留 live smoke 入口。
- 重新生成 clean overlay 与 `.business-overlay-report.json`，验证 owned-file SHA-256 与最终工作树一致。

## Verification Plan

- `npm run fetch:base-release -- --release pantheon-base-v0.26.2`
- `node .tmp/apply-base-shared.mjs . .foundation/releases/pantheon-base-v0.26.2/repo`
- `npm run rebuild:from-base -- --target .tmp/clean-base-overlay`
- `node scripts/business-overlay/check-business-overlay.mjs --root .tmp/clean-base-overlay`
- `npm run check:shared-drift && npm run check:shared-drift -- --root .tmp/clean-base-overlay`
- `npm run check:business-overlay && npm run test:business-overlay`
- `npm run check:inheritance-contract && npm run check:shared-design-contract && npm run test:shared-design-contract`
- `node --test tests/scripts/security-workflow.test.mjs tests/scripts/security-gates-reports.test.mjs tests/scripts/security-audit-exit.test.mjs`
- `npm run check:structure && npm run check:encoding && npm run check:docs-frontmatter && npm run check:task-packet`
- `check-evidence`、`check-review --strict`

## Acceptance Criteria

- A1 官方 v0.26.2 资产、tag、manifest 与 lock 校验通过；`VERSION=0.26.2`；inheritance 锚点同步。
- A2 严格 Security Gates 共享脚本/测试与安全依赖版本已锁定；Ops overlay workflow 与 sftp v1.13.13 保留。
- A3 live/clean shared drift、overlay、inheritance、shared design contract 与共享安全测试全部通过；无秘密泄露。
- A4 task packet、commands/summary/review evidence、STATUS/TASK_INDEX 与 Ops 消费 PR 完成并合并。

## Linkage

- Task ID: `2026-12-17-ops-v0262-foundation-consume`
- Task Manifest: `.harness/tasks/2026-12-17-ops-v0262-foundation-consume/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-17-ops-v0262-foundation-consume/`
- Review File: `.harness/evidence/2026-12-17-ops-v0262-foundation-consume/review.md`
- Plan References: `docs/PROJECT_INHERITANCE.md`

## Evidence Required

- `commands.json`：release fetch/apply/clean rebuild/overlay/shared drift/inheritance/security tests/structure/encoding/docs checks
- `summary.md`：官方资产校验、共享同步、overlay 保留与验证总结
- `review.md`：独立只读 L2 review

## Human Gates

- 维护者要求：跟进并处理共享依赖与共享测试的 Base-first 同步回收，消费新的 Base 版本。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
