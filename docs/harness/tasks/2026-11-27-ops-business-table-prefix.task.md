---
title: Ops 业务表 biz_ 前缀兼容迁移
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-28
linked_contracts:
  - docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md
  - docs/designs/BUSINESS_MODELING_REVIEW_CHECKLIST.md
  - docs/contracts/TENANT_CONTRACT_V1.md
---

# Task Packet: 2026-11-27-ops-business-table-prefix

## Goal

按只读清点产出的映射，在保留旧数据的前提下把 13 张非 `biz_` 前缀的业务表改名，并保持 shape 校验、权限与审计语义不变。

## Primary Layer

business/*

## Dependency Layers

- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Delivery Tier: L2
- Priority: P1
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Workspace Context

- Target Repository: pantheon-ops
- Repository Role: business-consumer
- Upstream Dependencies: pantheon-base
- Downstream Consumers: none
- Sync Expectation: not-required
- Release Requirement: none

## Contract Anchors

- `docs/designs/BUSINESS_MODELING_REVIEW_CHECKLIST.md`（§4 每张业务表以 `biz_` 为前缀）
- `docs/contracts/TENANT_CONTRACT_V1.md`
- `backend/modules/business/observability/schema_readiness.go`

## Source Findings

- `INV-EMBED`（高）：5 张查询工作台表由 `go:embed` 的 000037 在空库/legacy 状态下重放创建，文件内 `obs_*` 出现 196 次；改名与"退役重放路径"必须同包完成。
- `INV-SHAPE`（高）：`validateQueryTable` 按**索引名**逐个比对且要求列数完全相等，漏改即整块功能 `schema_unavailable`。
- `INV-NOCREATE`（中）：8 张表只有 `AutoMigrate` 建表，改名迁移必须条件式。
- 证据：`.harness/evidence/2026-11-27-ops-business-table-inventory/INVENTORY.md`。

## Scope

### In

- A 档 8 张（`filedist_*` 4 张 + `obs_alert_*` / `obs_notification_*` 4 张）：条件式 `RENAME TABLE` 与 `RENAME INDEX`。
- B 档 5 张：先决定 000037 重放路径去留，再完成改名与 `schema_readiness` 口径更新。
- 同步更新 `TableName()`、GORM `index:` 标签、双迁移目录、文档与 SQL 引用。

### Out

- Base 共享表改名与生产库切换。
- `biz_velero_drill` 的建表或删模型决定。

## Assumptions and Open Questions

- Confirmed Facts: 目标名零冲突；零视图、零外键、前端零引用；无运行时功能开关。
- Working Assumptions: A 档与 B 档各自独立回滚。
- Open Questions: 无（维护者已决定 B 档改名并处理重放路径）。
- Evidence State: A 档与 B 档均已实施并留证（2026-11-28）。

## Structural Scope

- Affected Subgraph: 迁移链 -> 表/索引命名 -> GORM 模型 -> shape 校验 -> 运行态可用性
- Boundary Crossings: Ops 业务表 <-> Base 共享表（排除）
- Risk Nodes: 000037 重放、`validateQueryTable` 严格比对、8 张表的无 CREATE 迁移
- Graph Focus: schema-migration-order

## Expected Files

### Create

- `backend/pkg/database/migrations/000045_ops_business_table_prefix_a.up.sql` / `.down.sql`
- `backend/modules/business/deploy/migrations/000045_ops_business_table_prefix_a.up.sql` / `.down.sql`
- `backend/pkg/database/migrations/000046_ops_business_table_prefix_b.up.sql` / `.down.sql`
- `backend/modules/business/observability/migrations/000046_ops_business_table_prefix_b.up.sql` / `.down.sql`
- `backend/modules/business/deploy/biz_prefix_migration_test.go`
- `.harness/evidence/2026-11-27-ops-business-table-prefix/{commands.json,summary.md,review.md}`

### Modify

- `backend/modules/business/filedist/{storage_model.go,distribution_model.go}`
- `backend/modules/business/observability/{alert_rule_model.go,notification_model.go}`
- `backend/modules/business/observability/{query_expression.go,query_workspace_model.go,query_workspace_maintenance.go,schema_readiness.go,migration_recovery.go}`（B 档）
- `.harness/tasks/2026-11-27-ops-business-table-prefix/manifest.json`

### Do Not Touch

- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移 000037 的历史文件（退役重放需另立决定，不得改写历史）
- 历史归档证据原件

## Implementation Notes

- Minimal Complexity Rung: reuse。改名迁移复用 000043/000044 的 `information_schema` 守卫写法。
- A 档先做、单独提交，用 8 张表验证"条件式改名 + 索引改名 + 标签同步"的套路。
- B 档不编辑已发布的 000037；由 000046 承接改名，开发 bootstrap 与 dirty-37 恢复都按 37→46 顺序重放，已全改名的 schema 提前返回。

## Acceptance Criteria

- [x] 升级库与全新安装库得到同一套表名与索引名，旧数据行数与 `tenant_id` 分布不变（A 档 77 行 / B 档 29 行索引定义逐字节一致）
- [x] `QueryWorkspaceReady` 在改名后仍通过；失败必须失败关闭而非静默放行
- [x] 迁移可重复执行（幂等），down 不删除任何审计数据
- [x] A 档与 B 档两次提交、各自可独立回滚（两档 down 均已在真实 MySQL 验证）

## Verification Plan

- `go test -count=1 ./modules/business/deploy/ ./pkg/database/`，真实 MySQL
- 升级与全新安装两条路径的 `information_schema` 表名/索引名集合比对
- 整条迁移链重放与 down，验证幂等
- `node scripts/harness/check-evidence.mjs --root . --strict`

## Execution Roles

- Implementer Posture: 迁移实施者；只做命名迁移，不改语义。
- Reviewer Posture: 对照 `INVENTORY.md` 逐项核对，重点查 B 档的重放路径与 shape 口径。本次为维护者自审，独立评审因 Codex 额度耗尽登记为 L2 gap。

## Stop Points

- 需要改写已发布迁移 000037 时停止，先取维护者决定。
- 需要生产库切换时停止，等授权窗口。

## State Plan

- Checkpoint Expectation: A 档完成后独立留证并提交，B 档另起候选。

## Linkage

- Task ID: 2026-11-27-ops-business-table-prefix
- Task Manifest: .harness/tasks/2026-11-27-ops-business-table-prefix/manifest.json
- Evidence Directory: .harness/evidence/2026-11-27-ops-business-table-prefix/
- Review File: .harness/evidence/2026-11-27-ops-business-table-prefix/review.md
- OpenSpec Change: none
- Change Ref: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md

## Evidence Required

- `commands.json` 含升级/新装两条路径与幂等重放的真实状态
- `summary.md` 记录改名前后行数与归属核对
- `review.md` findings-first，含 B 档决定记录

## Human Gates

- B 档决定已由维护者给出：改名 `biz_` 并处理重放路径（2026-11-28）。
- 生产切换需授权窗口（未执行）。

## Rollback Plan

A 档回滚即反向 `RENAME`，表结构与数据不变；B 档回滚需同时恢复 shape 校验口径。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
