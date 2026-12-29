---
title: 路线图残余项收口任务包（F6/F7/ArgoCD/MOD-007/RC1-R08/403 矩阵）
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S9-FINAL-CLOSEOUT.md
  - .harness/tasks/2026-12-29-ops-residual-closeout/intake-card.md
---

# Task Packet: 2026-12-29-ops-residual-closeout

## Goal

收口路线图与 RC1 残余项：构造并验证 FLOW-013/F6 全量异常场景与 ArgoCD `TestConnection` 认证 token 校验；实现 F7 告警结构化资源/显式分组/close 与迁移 000062；实现 MOD-007 多副本 leader 租约与 FileDist standby；完成 RC1-R08 本地隔离演练与全角色浏览器 403 矩阵；归档证据、更新 RC1/路线图收口文档并通过完整 CGO race 门禁。

## Primary Layer

business/*

## Dependency Layers

- platform
- business/*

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

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`
- `docs/reviews/roadmap-2026-12/S9-FINAL-CLOSEOUT.md`
- `.harness/tasks/2026-12-29-ops-residual-closeout/intake-card.md`

## Baseline

- Ops main: `bf00e3b2`（pre-PR HEAD）
- Foundation: `pantheon-base-v0.26.10`（`ffda334d1a9283b2b2f3c3342f2a0531b893cd58`）
- Ops product version: `0.26.10`

## Scope

### In

- ArgoCD `TestConnection` 改用认证端点 `/api/v1/applications`，拒绝无效 token。
- 迁移 `000062`：告警规则/事件结构化资源、显式分组、close 终态字段/索引与 evaluator leader 租约表（全语句守护、可 down/重放）。
- F7 告警结构化资源关联、显式分组、close 接口（409 `observability.alert_event_closed` + 幂等）与 AlertCenter 前端五语言。
- MOD-007 `AlertEvaluator` MySQL 单行 CAS leader 租约（TTL 30s/renew 10s）与 FileDist 多副本 standby/TransferEngine 可重启。
- FLOW-013/F6 全量异常场景、F7/MOD-007 live 验证、RC1-R08 本地隔离演练（binlog PITR、密钥恢复 live restart、合成容量与 HTTP 基线）、全角色浏览器 403 矩阵（5 角色 × 54 页面 = 270 单元格 + 32 API 403 单元格）。
- RC1-011 候选事实刷新与 S3/S4/S6/S7/S8/S9/ROADMAP/RC1/STATUS/TASK_INDEX 更新。

### Out

- 修改 Base 共享实现或 system 域。
- 真实生产/预发硬件规模压测、WinRM 真机验收、人工签署替签与凭据落盘。

## Expected Files

### Create

- `.harness/tasks/2026-12-29-ops-residual-closeout/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-29-ops-residual-closeout.task.md`
- `.harness/evidence/2026-12-29-ops-residual-closeout/*`（结果 JSON/日志/commands/summary/review）
- `backend/modules/business/observability/migrations/000062_observability_alert_resource_group_close_lease.{up,down}.sql`（`business-overlay.json` `businessMigrations` 声明并复制到 `backend/pkg/database/migrations/`）
- `business-overlay.json`
- `backend/modules/business/observability/{alert_evaluator_leader.go,alert_evaluator_leader_test.go,alert_event_resource_group_close_test.go}`
- `frontend/tests/unit/business/observability/alert-center-close.test.ts`

### Modify

- `backend/modules/business/cicd/argocd/{argocd_client.go,argocd_client_test.go,argocd_sync_lifecycle_test.go,tenant_runtime_test.go}`
- `backend/modules/business/filedist/{distribution_lifecycle.go,distribution_lifecycle_test.go,distribution_service.go,transfer_engine.go}`
- `backend/modules/business/observability/{alert_evaluator.go,alert_rule_model.go,alert_rule_service.go,audit_policy.go,observability_handler.go}`
- `frontend/src/i18n/resources/business/*.ts` 与 `frontend/src/modules/business/observability/*`、locales/*.json
- `docs/reviews/roadmap-2026-12/{S3-FLOW-005-022-ACCEPTANCE.md,S4-MODULE-GOVERNANCE-ACCEPTANCE.md,S6-REL-DELIVERY-READINESS.md,S7-UX-WORKBENCH-CONVERGENCE.md,S8-RC1-READINESS.md,S9-FINAL-CLOSEOUT.md,ROADMAP-BACKLOG.md}`
- `.harness/evidence/2026-12-28-ops-s8-rc1-readiness/{rc1-009-known-risks.md,rc1-011-candidate-build.json,rc1-011-candidate-facts.log,rc1-011-candidate-facts-console.log,rc1-012-admission-decision.md}`
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`、`backend/modules/system/**`、历史归档 evidence、`.env.local`

## Implementation Notes

- F7 保留 labels 定位并新增结构化资源外键/分组/close；close 为终态，后续 ack/silence/resolve 返回 409 `observability.alert_event_closed`，重复 close 幂等。
- 迁移 000062 全部语句守护表/列/索引存在性，兼容模块 bootstrap AutoMigrate 尚未建表或已加列的场景，并支持 down 重放。
- MOD-007 采用 MySQL 单行 CAS 租约；FileDist 第二副本以 standby 启动并轮询 `GET_LOCK`，leader 失效后接管；TransferEngine 支持 leader 切换后重启。
- RC1-R08 演练在本地隔离栈执行，明确不代表真实生产硬件规模基线。

## Verification Plan

- `python .tmp/with-env.py go test -count=1 ./modules/business/cicd/argocd/... ./modules/business/filedist/... ./modules/business/observability/... ./modules/business/opsinit/... ./pkg/database/...`
- `node .tmp/flow-f6-full-e2e.mjs .tmp/flow-f6-full-rerun2`
- `node .tmp/f7-alert-live.mjs .tmp/f7-alert-live-rerun`
- `node .tmp/mod007-multi-replica-e2e.mjs .tmp/mod007-multi-replica-rerun`
- `node .tmp/role-matrix-browser.mjs .tmp/role-matrix-rerun4`
- `node .tmp/rc1-r08-drill.mjs .tmp/rc1-r08-rerun`
- `cd frontend && npm run lint && npx vitest run tests/unit/business/observability && npm run build`
- `cd backend && go test -race ./...`（`D:\msys64\mingw64\bin` + `CGO_ENABLED=1`）；本机单次全量两次因资源竞争未完成，最终以 4 个失败包串行复跑 + 其余 16 个 `pkg/*` 包分组执行完成 99/99 含测试包覆盖，原始失败与通过日志均归档。
- harness `check-task-packet` / `check-evidence --strict` / `check-review --strict`

## Acceptance Criteria

- A1 ArgoCD `TestConnection` 对无效 token 拒绝且认证调用 fail-closed。
- A2 F7 结构化资源/显式分组/close（409 closed、幂等）后端+前端+迁移测试与 live 证据通过。
- A3 MOD-007 双副本 leader 租约单事件、FileDist standby 与共享配置可见性验证通过。
- A4 FLOW-013/F6 四个异常场景与全角色浏览器 403 矩阵（270 单元格 0 mismatch、32 API 403 单元格）通过。
- A5 RC1-R08 binlog PITR/密钥恢复/合成容量与 HTTP 基线本地隔离验证通过并注明非生产硬件。
- A6 CGO `-race` 分阶段覆盖 99/99 含测试包（原始全量失败日志与通过日志归档，未宣称单次全量通过）、前端门禁、迁移链与 harness strict 门禁通过；文档/证据/候选事实更新并保留显式 gap。

## Linkage

- Task ID: `2026-12-29-ops-residual-closeout`
- Task Manifest: `.harness/tasks/2026-12-29-ops-residual-closeout/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: `.harness/tasks/2026-12-29-ops-residual-closeout/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-residual-closeout/`
- Review File: `.harness/evidence/2026-12-29-ops-residual-closeout/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-residual-closeout/plan.md`, `.harness/tasks/2026-12-29-ops-residual-closeout/EXECUTION_QUEUE.md`

## Evidence Required

- `.harness/evidence/2026-12-29-ops-residual-closeout/{commands.json,summary.md,review.md}` 与 F6/F7/MOD-007/R08/403 矩阵结果 JSON/日志、Go 定向与 CGO `-race` 分阶段日志（`go-race-full-attempt{1-parallel,2-p4}.log`、`go-race-retry-*.log`、`go-race-pkg-rest.log`）、前端 build/lint/vitest 日志。

## Human Gates

- 维护者已授权代理完成残余项收口并提交 PR 合并，仅保留 `main` 分支。
- WinRM 真机验收按此前授权继续搁置；生产硬件规模压测与人工签署需真实外部条件。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/TASK_INDEX updated and gates pass
