---
title: CMDB-01 架构与现状只读审查
doc_type: Assessment
layer: business/*
status: Archived
updated_at: 2026-12-19
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
---

# Task Packet: 2026-12-19-ops-cmdb-01-review

## Goal

基于最新 main 当前代码完成 CMDB-01 只读现状审查，交付 12 节审查报告、权限/隔离矩阵、凭据/SSH 链路证据、跨模块依赖表和 CMDB-02 精确整改清单，不修改业务代码。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base 共享 IAM/Audit/Tenant/DataScope/Menu/i18n/权限路由契约（只读审查）。
- `business/*`：CMDB Host/Group/Label、opsinit 凭据装配、Deploy 凭据实现与前端 CMDB 页面（只读审查）。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: none
- Delivery Tier: L2
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`

## Baseline

- Ops main: `440ea0c099c8966cd0fac3e63bd36a79cafeae31`
- Foundation: `pantheon-base-v0.26.3` / `f6ed744cf7ea2a067e894e6f1c6a5f0a96229498`

## Scope

### In

- 审查 `backend/modules/business/cmdb/**`、opsinit 凭据适配、deploy 凭据解析、权限路由、migration、前端 CMDB 页面/API、单测/smoke。
- 输出 `docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md`，覆盖功能矩阵、模型生命周期、权限矩阵、凭据/SSH、依赖图、前端 API 对照、测试证据、P0/P1/P2 缺陷、后续建议、CMDB-02 清单与复核。

### Out

- 修改业务代码、修改 Base、实现 WebShell/SFTP/远程命令/巡检中心。

## Expected Files

### Create

- `docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md`
- `.harness/tasks/2026-12-19-ops-cmdb-01-review/manifest.json`
- `docs/harness/tasks/2026-12-19-ops-cmdb-01-review.task.md`
- `.harness/evidence/2026-12-19-ops-cmdb-01-review/{summary.md,commands.json,review.md}`

### Modify

- none

### Do Not Touch

- `backend/modules/business/cmdb/**` 业务实现
- `frontend/src/modules/business/cmdb/**`
- `../pantheon-base/**`

## Implementation Notes

- 报告第 1 节记录基线 HEAD/分支/工作区状态；第 2 节功能矩阵；第 3 节模型生命周期；第 4 节权限矩阵；第 5 节凭据/SSH；第 6 节依赖表；第 7 节前端 API 对照；第 8 节测试证据；第 9 节 P0/P1/P2（D-01～D-13）；第 10 节后续建议；第 11 节 CMDB-02 清单；第 12 节实施复核。
- 审查确认 Host 已拆分 lifecycle/connectivity/observedAt/sourceType；无重复时间字段；指纹默认 fail-closed；凭据适配器仍委托 Deploy 登记 D-07。

## Verification Plan

- `git -C pantheon-ops rev-parse HEAD && git status --short --branch`
- 代码路径/函数/测试审查（`backend/modules/business/cmdb/**`、`opsinit/cmdb_credential_adapter.go`、`deploy/deploy_credential.go`、前端 cmdb、smoke/unit）
- `cd backend && go test -count=1 ./modules/business/cmdb/...`（基线/后续回归）
- harness task-packet/evidence/review 门禁

## Acceptance Criteria

- A1 基于 main `440ea0c0` 当前代码，不依赖旧任务书/旧验收。
- A2 12 节报告完整，每个重要结论含代码路径/函数/测试/证据。
- A3 P0/P1/P2 分级与 CMDB-02 精确清单可映射到后续实现/验收项。
- A4 审查阶段未夹带业务重构，独立只读评审通过。

## Linkage

- Task ID: `2026-12-19-ops-cmdb-01-review`
- Task Manifest: `.harness/tasks/2026-12-19-ops-cmdb-01-review/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-19-ops-cmdb-01-review/`
- Review File: `.harness/evidence/2026-12-19-ops-cmdb-01-review/review.md`
- Plan References: `.harness/tasks/2026-12-19-ops-cmdb-phase1/plan.md`

## Evidence Required

- `commands.json`：审查基线/检索命令与基线测试记录。
- `summary.md`：审查结论、缺陷分级、CMDB-02 清单摘要。
- `review.md`：独立只读评审记录与 machine-readable block。

## Human Gates

- 用户已授权拆解并完成本批次；未授权修改 Base 或越界重构。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
