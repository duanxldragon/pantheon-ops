---
title: Ops 模块化治理 P0-1 仓库与 Foundation 基线
doc_type: Assessment
layer: business/*
status: Active
updated_at: 2026-12-29
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - foundation-release.lock.json
  - business-overlay.json
---

# P0-1 仓库与 Foundation 基线

> **当前状态勘误（2026-12-29）**：本文件记录的 2026-12-22 HEAD 是历史快照。当前工作区包含 NEXT-101～107、NEXT-201～202 的未提交业务实现和任务证据；不要用本页旧 HEAD/路径清单推断当前代码。架构状态以 [`2026-12-29-architecture-corrections.md`](./2026-12-29-architecture-corrections.md) 为准。

任务书：`docs/reviews/pantheon-ops-module-governance-taskbook.md` §3 P0-1。本报告只读取证，不修改任何业务代码或 Base 文件。

## 1. 工作区与提交基线

| 项目                         | 值                                                                                                                                                                       | 证据                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| 目标仓库                     | `pantheon-ops`（`duanxldragon/pantheon-ops`）                                                                                                                            | `AGENTS.md`、`CLAUDE.md`    |
| 当前分支                     | `feat/ops-cmdb-phase4-agent`                                                                                                                                             | `git branch --show-current` |
| HEAD                         | `0e10578806b85f44d4d976fb4868be2af2b5b68f`（`feat(cmdb): Phase 4 batch 3 scheduler center with lease fencing and metadata history (#306)`，2026-12-21 21:48 +0800）      | `git log -1`                |
| 工作区是否干净               | **不干净**：42 个已跟踪文件 `M`，51 个未跟踪条目（`??`）                                                                                                                 | `git status --porcelain`    |
| 工作区脏内容归属             | Phase 4 Agent/录屏/VM 未提交改动（`cmdb/agent`、`cmdb/recording`、迁移 000059/000060、`host_winrm.go` 等）+ 本次模块化治理任务包（`2026-12-22-ops-*`）+ 未跟踪用户任务书 | `git status --porcelain`    |
| 未跟踪用户任务书（禁止提交） | `.harness/CMDB_Phase3_First_Batch_Task_Pack.md`、`docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`、`docs/reviews/pantheon-ops-module-governance-taskbook.md`          | `git status --porcelain`    |

**开工提醒**：当前工作区不是干净基线。后续 P0/P1 实现任务必须在动手前重新核对 HEAD/工作区，保留他人 Phase 4 未提交改动，不提交未跟踪用户任务书；不得用 `git checkout --` / `git reset` 清理既有改动。

## 2. Foundation 锁定基线

| 项目                            | 值                                                                                                              | 证据                                              |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 锁定 Release                    | `pantheon-base-v0.26.5`                                                                                         | `foundation-release.lock.json` → `releaseVersion` |
| Base Commit                     | `767ec3eb13ce33baafb31a30213b16977308039a`                                                                      | 同上 `baseCommit`                                 |
| 锁定时间                        | `2026-12-20T03:27:50.862Z`                                                                                      | 同上 `lockedAt`                                   |
| 消费模式                        | `foundation-release-consumer`                                                                                   | 同上 `consumerMode`                               |
| 发布资产校验                    | `foundation-release-pantheon-base-v0.26.5.tgz`，SHA-256 `cac820be…92bdd`；`repo.tar` SHA-256 `b8da8b63…ac88f9c` | 同上 `releaseArtifact` / `repoSnapshot`           |
| 本地路径                        | `.foundation/releases/pantheon-base-v0.26.5`                                                                    | 同上 `releaseArtifact.localPath`                  |
| `VERSION`                       | `0.26.5`                                                                                                        | `pantheon-ops/VERSION`                            |
| Base sibling HEAD（**仅参考**） | `337d3c39322b9b266de3eef79a13410a3f66ee4f`（sibling `pantheon-base` 工作树）                                    | `git -C ../pantheon-base rev-parse HEAD`          |

**兼容性基准**：以 `foundation-release.lock.json` 锁定快照为准；sibling Base HEAD 仅作未来演进参考，不得假定 Ops 自动消费 Base main，不得用 Base main 替代 lock 基线。

## 3. 关键继承文件所有权

| 路径类别                                                                                                                                                                                                                                                                               | 所有者                    | 说明                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------ |
| `backend/modules/business/{bizscope,capability,cicd,cmdb,credential,deploy,filedist,metrics,k8s,observability,secrets,service,shared,opsinit}`、`backend/modules/business/retired_modules_overlay.go`                                                                                  | Ops                       | 在 `business-overlay.json` → `businessPaths` 声明（第 31–86 行，共 56 条业务路径）                     |
| `frontend/src/modules/business/**`、`frontend/tests/unit/business/**`、`frontend/tests/smoke/business/{cmdb,deploy,k8s,helpers,service}`                                                                                                                                               | Ops                       | 同上 `businessPaths`                                                                                   |
| `docs/designs/BUSINESS_*`、`docs/designs/K8S_PROXY_SA_MINIMAL_RBAC.yaml`、`docs/designs/BUSINESS_SMOKE_OVERLAY.md`                                                                                                                                                                     | Ops                       | 同上 `businessPaths`                                                                                   |
| `.harness/**`、`.agents`、`.github`、`AGENTS.md`、`CLAUDE.md`、`docs/reviews`、`docs/audits`、`docs/designs/*.md`（通用文档）、`scripts/harness/check-*.mjs` 等                                                                                                                        | Ops repository overlay    | `business-overlay.json` → `repositoryOverlayPaths`（第 88–177 行）                                     |
| `backend/pkg/contracts/*`（含 `business_runtime_settings.go`、`lifecycle.go`、`module.go`）、`backend/pkg/common`、`backend/pkg/database`、`backend/modules/system/**`、`frontend/src/core/**`、`frontend/src/components/**`                                                           | **Base**                  | `foundation-release.lock.json` → `sharedPaths`；Ops 不得直接改写，只能通过正式 Foundation Release 消费 |
| 生成文件（`backend/modules/business/business_overlay_registry.go`、`generated_registry.go`、`.business-overlay-report.json`、`frontend/src/modules/businessOverlay.ts`、`frontend/src/core/router/businessOverlayComponentRegistry.ts`、`backend/pkg/database/migrations/*` 业务副本） | 由 overlay generator 生成 | 不得手工当作 Ops 自有文件随意改写；由 `scripts/business-overlay/rebuild-from-base.mjs` / 报告刷新      |

**禁止**：修改 `foundation-release.lock.json` 或直接修改 `../pantheon-base/**`；不得在 Ops 复制 Base `system/*`/`platform`/`auth`/`lowcode` 通用模块。

## 4. Overlay 声明概览

来源：`business-overlay.json`、`.business-overlay-report.json`。

| 区块                            | 内容                                                                                                                                                                                              | 证据                                |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `businessPaths`                 | 56 条 Ops 自有路径（后端业务模块、前端业务模块、业务测试、业务设计文档）                                                                                                                          | `business-overlay.json` 第 30–87 行 |
| `backendModules`                | `opsinit` → `pantheon-base/modules/business/opsinit`，`init: Init`                                                                                                                                | 第 178–184 行                       |
| `frontendModules`               | 9 个：Cmdb、BizScope、Service、Deploy、Filedist、K8s、CICD、Observability、OpsInit                                                                                                                | 第 185–222 行                       |
| `components`                    | 33 个页面组件键（bizscope 4、cmdb 7、deploy 5、k8s 10、service 1、observability 4、filedist 3、cicd 1、opsinit 1，含 script/schedule/agent）                                                      | 第 223–356 行                       |
| `businessSmokeScripts`          | 13 个业务 smoke 脚本键                                                                                                                                                                            | 第 357–371 行                       |
| `businessMigrations`            | 业务迁移双副本登记：`000032`（cmdb/host）、`000034`–`000036`、`000037`、`000039`–`000060`，共 50 个文件条目（25 对 up/down）                                                                      | 第 372–423 行                       |
| `.business-overlay-report.json` | 记录 `baseCommit: 767ec3eb…` 与 `ownedFiles`（路径 + sha256）                                                                                                                                     | 文件头                              |
| 生成/重建入口                   | `scripts/business-overlay/{foundation-release.mjs,rebuild-from-base.mjs,check-business-overlay.mjs,check-shared-drift.mjs}`                                                                       | `scripts/business-overlay/`         |
| CI overlay 检查                 | `.github/workflows/quality.yml`（`npm run check:business-overlay`、`npm run test:business-overlay`）；`.github/workflows/inheritance-drift-detection.yml`（`check:shared-drift` + overlay check） | 工作流文件                          |

**新增/移动 Ops 文件规则**：新治理包/前端设置入口必须先确认落在 `businessPaths` 允许的 Ops-owned 路径（`backend/modules/business/<name>`、`frontend/src/modules/business/<name>` 等），并同步 `business-overlay.json` 与 `.business-overlay-report.json`；禁止落到 Base-owned 路径。

## 5. 变更归属判断（Ops vs Base）

| 变更类型                                                                                                                                                                | 归属 | 处理方式                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------- |
| Ops 业务模块（cmdb/bizscope/k8s/service/deploy/filedist/observability/cicd/credential/secrets/metrics/shared/opsinit）、业务菜单/权限/i18n seed、业务迁移、前端业务页面 | Ops  | 直接在本仓改，同步 overlay 与测试                                                                                          |
| Base 通用契约（IAM/RBAC/Tenant/DataScope/Audit/Menu/Business Runtime Settings/Shutdown Hook/Design System/共享 UI）                                                     | Base | Base-first：在 `pantheon-base` 实现并发布正式 Foundation Release，再由 Ops `fetch:base-release` + `rebuild:from-base` 消费 |
| 共享壳层/系统域缺陷（`backend/modules/system/**`、`frontend/src/core/**`、`frontend/src/components/**`）                                                                | Base | 同上；Ops 只保留 `business-overlay.json` 允许的 overlay 例外（如组件白名单键）                                             |
| 模块治理业务状态/集成配置/设置入口                                                                                                                                      | Ops  | 新路径需先由 P0/ADR 确认 Ops-owned 后登记 overlay                                                                          |

## 6. 质量门禁与实际执行状态（只读基线快照）

| 门禁                | 入口                                                                                                  | 本次 P0-1 观察                                                                           |
| ------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 任务准入卡          | `npm run check:intake`（`pantheon-harness/scripts/harness/check-intake-card.mjs --profile pantheon`） | 已有任务使用；新任务开工前必须通过                                                       |
| Task packet         | `npm run check:task-packet`（`scripts/harness/check-task-packet.mjs`）                                | 新任务包结构按模板编写，待校验                                                           |
| Evidence / Review   | `check-evidence --strict`、`check-review --strict`（harness 脚本）                                    | L2 任务需 `commands.json` + `review.md` machine-readable                                 |
| Task index          | `render-task-index.mjs --root . --check`                                                              | `.harness/TASK_INDEX.md` 已手工对齐生成规则                                              |
| Overlay             | `npm run check:business-overlay`、`npm run test:business-overlay`                                     | 本次执行器分类器间歇不可用，未取得退出码；已在 `commands.json` 记为 `not-run` 并注明原因 |
| Shared drift / 继承 | `npm run check:shared-drift`、`npm run check:inheritance-contract`                                    | 同上，未在本只读快照重跑                                                                 |
| 后端                | `go build ./...`、`go test -race ./...`、`golangci-lint`                                              | 未在本只读快照执行（P0 不改代码；由实现任务执行）                                        |
| 前端                | `npm run type-check && npm run lint && npm run test:unit && npm run build`                            | 未在本只读快照执行                                                                       |
| 隔离全栈            | `npm run verify:slice -- --infra local --scope <scope>`                                               | 由实现任务执行                                                                           |
| CI                  | `.github/workflows/{quality,security,sonarcloud,inheritance-drift-detection}.yml`                     | 工作流文件存在；未触发远端 CI                                                            |

**结论**：P0-1 只读，未执行会改状态的门禁命令；后续每个实现任务必须真实执行并在 `commands.json` 记录退出码，不得声称未执行测试已通过。

## 7. 只读结论与风险

1. 当前工作区脏（Phase 4 未提交 + 本次任务包），后续任务开工前必须重新核对候选身份，避免把未提交改动误记为基线。
2. `business-overlay.json` 是 Ops 自有路径的唯一声明来源；任何新治理/设置路径必须进入该清单并刷新报告。
3. Base 锁定快照 `pantheon-base-v0.26.5` 是兼容性基准；`business_runtime_settings.go`、`contracts/lifecycle.go`、`contracts/module.go` 均为 Base-owned 契约，Ops 只能消费。
4. 任务书 §1.1 锁定值与本报告一致；sibling Base HEAD 仅参考。
