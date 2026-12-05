# Task Packet: 2026-12-04-ops-infra-discovery-expansion

Stage 5：扩展虚拟机、数据库与中间件自动发现（按需激活）

## Goal

在 Stage 3 统一同步中心稳定运行后，逐步接入虚拟机周期探活/采集与数据库/Redis/MQ 等中间件自动发现，丰富 CMDB 真实资产与关系拓扑。

## Primary Layer

business/*

## Dependency Layers

`business/cmdb`、`business/service`、`business/bizscope`。复用 Stage 3 统一同步中心。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`

## Scope

### In

- 基于 Stage 3 统一同步中心适配层，按数据源插件方式增量接入：虚拟机资产周期健康探测与属性刷新（复用凭据库与 CMDB 指纹资产，自动更新 `connectivity_state`）、数据库（MySQL/PostgreSQL 等）实例发现、Redis/MQ 中间件实例发现。
- 严格延续三类数据所有权与 5 态生命周期（`Discovered/Managed/Drifted/Unreachable/Deleted`），不覆盖 Ops 侧维护的业务域、责任人与维护窗口。

### Out

- 建设通用复杂 ETL/数据集成平台、自动接管未审批外部资源、修改 Base 共享源码。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-infra-discovery-expansion/summary.md`
- `.harness/evidence/2026-12-04-ops-infra-discovery-expansion/commands.json`
- `.harness/evidence/2026-12-04-ops-infra-discovery-expansion/review.md`

### Modify

- 激活后按接入数据源类型拆包声明迁移、适配器、UI 视图与测试。

### Do Not Touch

- Base 锁定快照的共享产品源码
- 生产环境未授权数据库与中间件

## Implementation Notes

- 归属 [多集群权限与同步架构计划](../2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md) Stage 5（`deferred`），在 Stage 3 稳定后按内网资产优先级逐类激活。

### Source References

- `docs/reviews/pantheon-ops权限整改.txt`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`

## Verification Plan

- 按激活插件运行对应 Go `-race`、前端 smoke 与隔离环境发现回归。

### Acceptance Criteria

- 每类新增基础设施适配器均复用统一同步中心租约锁、失败重试、差异记录与审计，不另起独立同步框架。
- 隔离环境实测虚拟机周期探活更新连通状态、中间件发现入库为 `Discovered` 且不覆盖人工维护的业务属性。

## Linkage

- Task ID: 2026-12-04-ops-infra-discovery-expansion
- Task Manifest: .harness/tasks/2026-12-04-ops-infra-discovery-expansion/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-infra-discovery-expansion/
- Review File: .harness/evidence/2026-12-04-ops-infra-discovery-expansion/review.md

## Evidence Required

- 隔离基础设施发现与属性保真回执、最小角色权限回归与渲染截图。

## Human Gates

- Stage 3 稳定运行后，由维护者按内网资产优先顺序决定激活哪类适配器。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
