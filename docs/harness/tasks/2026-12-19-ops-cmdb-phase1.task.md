---
title: CMDB 第一批现状审查与主机资产管理补全（任务拆解与总控）
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-19
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md
---

# Task Packet: 2026-12-19-ops-cmdb-phase1

## Goal

按 `pantheon-ops-cmdb-phase1-taskbook.md` 将 CMDB 第一批拆解为 Harness 任务树并完成：CMDB-01 只读现状审查 + CMDB-02 主机资产管理补全（查询/过滤/排序、校验与生命周期、CSV 预览导入导出、批量逐项反馈、权限租户隔离、i18n 与质量门禁），归档可追溯 evidence 与独立只读评审。

## Primary Layer

business/*

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` v0.26.3（未修改）
- Downstream Consumers: none
- Sync Expectation: `not-required`
- Release Requirement: `none`

## Dependency Layers

- `platform`：Base 共享 IAM/Audit/Tenant/DataScope/Menu/i18n/impexp/权限路由与本地运行基座（不新增 Ops 专属能力）。
- `business/*`：CMDB Host/Group/Label、opsinit 凭据装配、前端 CMDB 页面与测试。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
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
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`

## Baseline

- Ops main: `440ea0c099c8966cd0fac3e63bd36a79cafeae31`
- Foundation: `pantheon-base-v0.26.3` / `f6ed744cf7ea2a067e894e6f1c6a5f0a96229498`
- VERSION: `0.26.3`

## Scope

### In

- 将任务书拆解为 CMDB-01 审查 + CMDB-02 后端/前端/验收四个 L2 子任务并建立 `plan.md` / `EXECUTION_QUEUE.md`。
- 完成 CMDB-01 审查报告与 CMDB-02 P1 缺陷修复、前端体验补全、真实 MySQL/后端/Playwright 验证。
- 归档任务包、evidence（summary/commands/review），刷新 `STATUS.md` / `TASK_INDEX.md`。

### Out

- WebShell/SFTP/远程命令/巡检中心/Agent/堡垒机/自动发现/完整拓扑。
- 修改 Base、新增迁移或权限点、重写 Host/Group/Label/CSV 既有架构、新增重复时间字段。
- 凭据基础设施独立化、独立采集运行模型（显式保留为后续任务）。

## Expected Files

### Create

- `.harness/tasks/2026-12-19-ops-cmdb-phase1/{manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-19-ops-cmdb-phase1.task.md`
- `.harness/evidence/2026-12-19-ops-cmdb-phase1/{summary.md,commands.json,review.md}`
- 子任务 `2026-12-19-ops-cmdb-01-review` / `-02-backend` / `-02-frontend` / `-02-acceptance` 的任务包与 evidence。
- `docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md`
- 后端/前端实现与测试文件（见子任务 manifest）。

### Modify

- `backend/modules/business/cmdb/**`、`frontend/src/modules/business/cmdb/**`、`frontend/src/i18n/resources/business/*.ts`
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- Deploy/FileDist/K8s/Observability 产品行为
- 历史归档 evidence

## Implementation Notes

- 任务拆解对应任务书推荐 PR 批次 1–4：审查、后端数据层、前端交互、端到端验收；任务书 2.3–2.9 A–G 映射见 `plan.md`。
- 后端复用现有 `HostService`/`impexp`/`permissionroutes`，仅新增最小校验/查询排序/预览函数；前端复用 Base/现有 Arco 组件与 Design System token。
- 未修改 Base；CMDB 包内未新增 Deploy/FileDist import；凭据适配器仍在 `opsinit/cmdb_credential_adapter.go` 装配并登记 D-07。
- 显式保留 D-07～D-13（见审查报告第 9/12 节），不阻塞本批次主机资产管理闭环。

## Verification Plan

- `cd backend && go test -count=1 ./modules/business/cmdb/...`
- `cd backend && PATH=MinGW64; CGO_ENABLED=1 go test -race -count=1 ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npx eslint src/modules/business/cmdb tests/unit/business/cmdb tests/smoke/business/cmdb && npx vitest run tests/unit/business/cmdb && npm run build`
- `cd frontend && npm run test:smoke:business:cmdb`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root .`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict`
- `node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`
- `npm run check:docs-frontmatter && npm run check:encoding && npm run check:structure`

## Acceptance Criteria

- A1 CMDB-01 报告基于 `440ea0c0`，12 节完整且含代码/测试证据并独立评审。
- A2 后端与前端子任务验收项（查询/排序/校验/预览/生命周期/批量反馈/i18n）全部通过测试。
- A3 本地真实 MySQL 后端与 Playwright smoke 13/13 通过；前端 build/unit/lint/type-check 通过；后端 -race 通过。
- A4 任务/evidence/review/STATUS/TASK_INDEX 收口，无凭据泄露，Base 未改，残留项显式登记。

## Linkage

- Task ID: `2026-12-19-ops-cmdb-phase1`
- Task Manifest: `.harness/tasks/2026-12-19-ops-cmdb-phase1/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-19-ops-cmdb-phase1/`
- Review File: `.harness/evidence/2026-12-19-ops-cmdb-phase1/review.md`
- Plan References: `.harness/tasks/2026-12-19-ops-cmdb-phase1/plan.md`, `.harness/tasks/2026-12-19-ops-cmdb-phase1/EXECUTION_QUEUE.md`

## Evidence Required

- `commands.json`：后端/前端/Playwright/harness 实际命令与通过状态。
- `summary.md`：任务树、已关闭缺陷、验证结果、最终交付报告 12 问、剩余 gap。
- `review.md`：独立只读 Reviewer 的 findings-first 记录与 machine-readable block。

## Human Gates

- 用户已授权按任务书执行 CMDB-01 与 CMDB-02 并完成拆解/收口；未授权推 main、自动合并或修改 Base。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
