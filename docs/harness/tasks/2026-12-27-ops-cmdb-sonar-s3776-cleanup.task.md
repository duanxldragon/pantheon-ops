---
title: CMDB SonarCloud S3776 遗留 3 项复杂度收尾（S0-F-01）任务包
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - .harness/tasks/2026-12-27-ops-cmdb-sonar-s3776-cleanup/intake-card.md
---

# Task Packet: 2026-12-27-ops-cmdb-sonar-s3776-cleanup

## Goal

修复 Ops main（`07d54fdb`）上 3 条未解决 SonarCloud `go:S3776`：`cmdb/schedule/service_test.go:294`（CC19）、`cmdb/history/service.go:184`（CC16）、`cmdb/webshell/ws_bridge.go:180`（CC16）。仅通过提取辅助函数/拆分测试降低认知复杂度，保持行为、断言与错误键不变，不使用 suppression 或降低门禁。

## Primary Layer

business/ops

## Dependency Layers

- platform
- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`
- `.harness/tasks/2026-12-27-ops-cmdb-sonar-s3776-cleanup/intake-card.md`

## Scope

### In

- 拆分 `schedule/service_test.go` 复杂测试为 `assertScheduleCreateOversizedParams`/`assertScheduleCreatedSnapshot`/`assertScheduleTenantIsolation`/`assertScheduleCreateForwardsDataScope`。
- 拆分 `history/service.go` 的 `List` 为 `normalizeHistoryListArgs`/`loadHistoryItems`/`sortHistoryItems`。
- 拆分 `webshell/ws_bridge.go` 的 `bridge` 为 `configureBridgeConn`/`violateBridge`/`readBridgeLoop`/`readBridgeMessage`。
- 实跑三包测试、`go vet`、`gofmt -l` 并归档证据。

### Out

- 改变行为、错误键、校验顺序、租户/DataScope 或协议语义。
- 修改 API/DB/权限/i18n/菜单/路由或 Base。
- 新增 NOSONAR/eslint-disable/规则排除或阈值调整。
- 修复其他历史异味。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-cmdb-sonar-s3776-cleanup/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-cmdb-sonar-s3776-cleanup.task.md`
- `.harness/evidence/2026-12-27-ops-cmdb-sonar-s3776-cleanup/{commands.json,summary.md,review.md}`

### Modify

- `backend/modules/business/cmdb/schedule/service_test.go`
- `backend/modules/business/cmdb/history/service.go`
- `backend/modules/business/cmdb/webshell/ws_bridge.go`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移文件
- 历史归档 evidence
- `.pr-body-sonar2.md`

## Implementation Notes

- schedule：保持原测试全部失败用例、创建快照/租约、同租户重复拒绝、跨租户同名允许、List 过滤、DataScope 透传断言。
- history：`normalizeHistoryListArgs` 保持 trim/validCategory/limit 默认与上限；排序与截断语义不变。
- webshell：读超时/读限制/pong handler、ready 消息、协议违规记录+取消会话、控制消息处理、done/close 流程与顺序不变。
- 未新增任何 `NOSONAR`/`eslint-disable`；未改动 Sonar 配置。

## Verification Plan

- `node .tmp/run-with-env.mjs backend go test -count=1 ./modules/business/cmdb/schedule/... ./modules/business/cmdb/history/... ./modules/business/cmdb/webshell/...`
- `cd backend && go vet ./modules/business/cmdb/schedule/... ./modules/business/cmdb/history/... ./modules/business/cmdb/webshell/...`
- `cd backend && gofmt -l modules/business/cmdb/schedule/service_test.go modules/business/cmdb/history/service.go modules/business/cmdb/webshell/ws_bridge.go`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-cmdb-sonar-s3776-cleanup.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-cmdb-sonar-s3776-cleanup/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-cmdb-sonar-s3776-cleanup/review.md`

## Linkage

- Task ID: `2026-12-27-ops-cmdb-sonar-s3776-cleanup`
- Task Manifest: `.harness/tasks/2026-12-27-ops-cmdb-sonar-s3776-cleanup/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-cmdb-sonar-s3776-cleanup/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-cmdb-sonar-s3776-cleanup/`
- Review File: `.harness/evidence/2026-12-27-ops-cmdb-sonar-s3776-cleanup/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-cmdb-sonar-s3776-cleanup/plan.md`, `.harness/tasks/2026-12-27-ops-cmdb-sonar-s3776-cleanup/EXECUTION_QUEUE.md`

## Evidence Required

- 三包 Go 测试真实输出（通过）。
- go vet/gofmt 输出。
- 重构前后 diff 摘要与行为不变说明。
- `commands.json`/`summary.md`/`review.md` 及 STATUS/TASK_INDEX 更新。
- SonarCloud 复扫需提交后在 PR/CI 确认。

## Human Gates

- 维护者提交/推送后复核 CI 与 SonarCloud 3 条 S3776 清零；本任务不自动提交推送。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
