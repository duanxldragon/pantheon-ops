---
title: Ops 业务表只读清点与 biz_ 名称映射
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-28
linked_contracts:
  - docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md
  - docs/designs/BUSINESS_MODELING_REVIEW_CHECKLIST.md
  - docs/contracts/TENANT_CONTRACT_V1.md
---

# Task Packet: 2026-11-27-ops-business-table-inventory

## Goal

在已授权的本地/验收库只读清点 `information_schema`，与源码 `TableName()`、GORM 标签、迁移和 capability 开关三方对照，产出旧名→`biz_` 名称的映射与变更成本清单，供迁移包评审。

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
  - architecture-fitness

## Workspace Context

- Target Repository: pantheon-ops
- Repository Role: business-consumer
- Upstream Dependencies: pantheon-base
- Downstream Consumers: 2026-11-27-ops-business-table-prefix
- Sync Expectation: not-required
- Release Requirement: none

## Contract Anchors

- `docs/designs/BUSINESS_MODELING_REVIEW_CHECKLIST.md`（§4 要求每张业务表以 `biz_` 为前缀）
- `docs/contracts/TENANT_CONTRACT_V1.md`
- `backend/modules/business/observability/schema_readiness.go`

## Scope

### In

- 只读查询 `information_schema` 的 `TABLES` / `COLUMNS` / `STATISTICS` / `VIEWS` / `KEY_COLUMN_USAGE`。
- 生成旧名→目标 `biz_` 名称表，记录归属、依赖、重名与旧数据来源。
- 检查目标名冲突、索引/约束/视图/调用方、功能开关与停写条件；无法访问的库记为未验证。

### Out

- DDL、生产库切换、Base 共享表改名。
- 实施迁移本身（由 `2026-11-27-ops-business-table-prefix` 接手）。

## Assumptions and Open Questions

- Confirmed Facts: 库内 53 张业务表 = 40 张 `biz_*` + 13 张非前缀；零视图、零外键、前端零引用。
- Working Assumptions: 目标名统一为 `biz_<module>_<entity>`，与既有 `biz_observability_target`、`biz_cmdb_host` 同构。
- Open Questions: B 档 5 张查询工作台表改不改，取决于是否退役 000037 的 `go:embed` 重放路径。
- Evidence State: 已完成，`evidenceState: outcome-supported`。

## Structural Scope

- Affected Subgraph: `information_schema` -> 源码 `TableName()` -> 迁移建表路径 -> 命名评审
- Boundary Crossings: Ops 业务表命名 <-> Base 共享表（明确排除）
- Risk Nodes: `go:embed` 000037 重放路径；`validateQueryTable` 按索引名严格比对
- Graph Focus: sensitive-input-flow

## Expected Files

### Create

- `.harness/tasks/2026-11-27-ops-business-table-inventory/STATUS.md`
- `.harness/evidence/2026-11-27-ops-business-table-inventory/INVENTORY.md`
- `.harness/evidence/2026-11-27-ops-business-table-inventory/inventory.txt`
- `.harness/evidence/2026-11-27-ops-business-table-inventory/commands.json`
- `.harness/evidence/2026-11-27-ops-business-table-inventory/summary.md`
- `.harness/evidence/2026-11-27-ops-business-table-inventory/review.md`

### Modify

- `.harness/tasks/2026-11-27-ops-business-table-inventory/manifest.json`

### Do Not Touch

- 任何迁移文件与 `backend/modules/**` 生产代码
- `foundation-release.lock.json`
- 历史归档证据原件

## Implementation Notes

- Minimal Complexity Rung: reuse。复用既有 `information_schema` 查询手法与 `000043` 的守卫写法，不新建工具。
- 只读约束是硬约束：本包不写库，任何"顺手改一下"都属于越界。
- `TableName()` 抽取必须容忍跨行 `return`，单行正则会漏掉 20 个方法。

## Acceptance Criteria

- [x] 九张源码已知 `obs_*` 表及库内新增候选逐项记录归属、目标名或明确不改的依据
- [x] 检查目标名冲突、索引/约束/视图/调用方、功能开关与停写条件；无法访问的库记为未验证
- [x] 形成带证据的映射与变更成本清单，全程只读

## Verification Plan

- `mysql -e "SELECT ... FROM information_schema.TABLES/COLUMNS/STATISTICS/VIEWS/KEY_COLUMN_USAGE"`，库 `pantheon_ops@127.0.0.1:3306`
- 源码抽取脚本遍历 `backend/modules/business/**/*.go` 的 `TableName()`
- 三源差集：源码声明 vs 库内实表
- `node scripts/harness/check-evidence.mjs --root . --strict`

## Execution Roles

- Implementer Posture: 清点者；只描述现状与成本，不做实施决定。
- Reviewer Posture: 逐条回退到命令输出，凡不能回溯的结论降级为未验证。

## Stop Points

- 需要执行 DDL 或切换库时停止，交迁移包。
- 需要访问生产库时停止，等授权。

## State Plan

- Checkpoint Expectation: 只读证据落盘后即可收口，无运行时状态需要回收。

## Linkage

- Task ID: 2026-11-27-ops-business-table-inventory
- Task Manifest: .harness/tasks/2026-11-27-ops-business-table-inventory/manifest.json
- Evidence Directory: .harness/evidence/2026-11-27-ops-business-table-inventory/
- Review File: .harness/evidence/2026-11-27-ops-business-table-inventory/review.md
- OpenSpec Change: none
- Change Ref: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md

## Evidence Required

- `commands.json` 含每条只读查询与源码抽取命令的真实状态
- `inventory.txt` 为未加工的库内快照
- `review.md` findings-first，含自我纠正记录与未复核项

## Human Gates

- 目标名的最终取舍由维护者决定，本包只给建议与成本。

## Rollback Plan

本包不产生副作用，回滚即删除证据目录。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
