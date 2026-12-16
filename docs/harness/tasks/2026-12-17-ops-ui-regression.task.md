---
title: Pantheon Ops v0.26.0 真实数据 UI 回归与跨仓库最终验收
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-17
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/contracts/PLATFORM_CONTRACT.md
---

# Task Packet: 2026-12-17-ops-ui-regression

## Goal

执行任务书阶段 4：对 Base 与 Ops v0.26.0 核心页面执行 8 状态（Loading/Empty/Normal/Large/Long/Error/Forbidden/Partial Failure）、Light/Dark、4 视口真实数据/结构等价稳定数据 UI 回归，保留治理前后截图与可复现脚本，运行交互 smoke 套件，并完成跨仓库最终验收报告。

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

- `platform`：Base v0.26.0 共享设计资产、发布报告与共享门禁。
- `business/*`：Ops 17 页 UI 回归证据、交互 smoke、最终验收与任务收口。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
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

- 采集 17 个 Base/Ops 核心页面 × 8 状态 × Light/Dark × 4 视口截图矩阵（255 张 + manifest + 可复现 spec）。
- Base/CMDB/Deploy/Service Catalog（真实后端 API 临时种子后清理）使用真实数据；本地无 K8s/ArgoCD/Observability 数据源的页面使用覆盖真实 DTO 结构的稳定 route mock，并在 manifest 逐页标注。
- 验证 ArgoCD 详情资源树拓扑流程图、Prometheus 指标查询 Range 趋势图、Loki 日志查询直方图/表格等关键交互。
- 运行真实后端 Ops smoke（CMDB/Service/K8s/Observability 与平台契约）验证筛选/分页/详情抽屉/表单弹窗等交互。
- 对比治理前 Phase 7 48 张截图与治理后矩阵，显式记录预期差异与既有例外；完成 Ops 与 Base 最终验收报告。

### Out

- 本任务不修改产品源码、API、权限、菜单、i18n、数据库或业务行为（如发现缺陷另立任务或沿用既有文档化例外）。
- 不修改 Base 仓库/发布资产/历史 tag；Base 最终交付报告在 Base 验收闭环中发布。

## Expected Files

### Create

- `.harness/tasks/2026-12-17-ops-ui-regression/manifest.json`
- `docs/harness/tasks/2026-12-17-ops-ui-regression.task.md`
- `.harness/evidence/2026-12-17-ops-ui-regression/capture.spec.ts`、`compare-pre-post.py`、`analyze-final-matrix.mjs`、`pr-body.md`
- `.harness/evidence/2026-12-17-ops-ui-regression/screenshots/**`（255 PNG + manifest.json）
- `.harness/evidence/2026-12-17-ops-ui-regression/{summary.md,commands.json,review.md}`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `.business-overlay-report.json`

### Do Not Touch

- `frontend/src/**`、`backend/**` 产品源码
- `../pantheon-base/**` 发布资产/历史 tag（Base 报告由 Base 任务单独提交）
- 既有历史 evidence/归档文档

## Implementation Notes

- 使用 Playwright Chromium 在真实本地后端（127.0.0.1:8080）+ Vite 开发服务上采集；截图输出 `.harness/evidence/2026-12-17-ops-ui-regression/screenshots`，记录 route/state/mode/viewport/file/theme/mode/overflowX/console/pageErrors/dataSource/dataNote。
- 真实后端数据：Base 用户/角色/菜单/部门/日志列表与用户详情（真实 ID 1）、CMDB 主机列表/详情（真实 host 1）、Deploy 模板与任务详情（真实 running task 86）、Service Catalog 通过 API 创建应用/服务（采集后清理）。
- 稳定 mock 数据：K8s 集群/节点/命名空间/ConfigMap/Secret/工作负载、ArgoCD server/repo/application/resource-tree/diff/history、Prometheus datasources/targets/query/query-range/query-fields、Loki datasources/logs/query-fields；数据集包含真实业务命名、DAG 节点关系、时间序列点与日志流。
- 既有 pre-migration 证据：`2026-12-16-ops-design-system-phase7/screenshots`（48 张）保留不覆盖；报告说明其 Service Catalog 为加载骨架、Observability 为 403，治理后回归已补齐正常态真实/稳定数据验证。

## Verification Plan

- 17 页矩阵全量采集（255 条记录）并检查 manifest：0 failures、0 overflowX、0 pageErrors。
- Smoke：`npm run test:smoke:business:cmdb`、`test:smoke:business:service`、`test:smoke:business:k8s`、`test:smoke:business:observability`、`test:smoke:platform:contracts`。
- Ops 门禁：`check:structure`、`check:encoding`、`check:docs-frontmatter`、`check:inheritance-contract`、`check:shared-design-contract`、`check:task-packet`、`check:review --strict`、`check:evidence`。
- Base 报告：`check:docs-frontmatter`、`check:harness-docs`、`check:harness-inventory`、`check:structure`。

## Acceptance Criteria

- A1 17 页 × 8 状态 × Light/Dark × 4 视口矩阵完整，0 overflowX / 0 pageErrors。
- A2 数据来源真实/稳定 mock 标注完整且 DTO 结构真实，未用随意拼凑数据替代。
- A3 关键交互（ArgoCD 拓扑流程图、Prometheus Range 图、Loki 日志直方图/表格）与真实后端 smoke 通过。
- A4 治理前后截图保留并对比，既有例外显式记录。
- A5 Ops task packet/manifest/evidence/review/STATUS/TASK_INDEX 与 Base 最终验收报告完整，无产品行为或凭据变更。

## Linkage

- Task ID: `2026-12-17-ops-ui-regression`
- Task Manifest: `.harness/tasks/2026-12-17-ops-ui-regression/manifest.json`
- Evidence Directory: `.harness/evidence/2026-12-17-ops-ui-regression/`
- Review File: `.harness/evidence/2026-12-17-ops-ui-regression/review.md`
- Plan References: `docs/PROJECT_INHERITANCE.md`
- OpenSpec Change: none
- Superpowers Plan: none

## Evidence Required

- `commands.json`（矩阵采集、smoke、门禁、报告校验）
- `summary.md`（页面/状态/数据来源/对比/已知例外/结论）
- `review.md`（独立只读 L2 review）

## Human Gates

- 维护者授权按任务书完成 Base → Ops 前端目录收敛、Design System 治理、真实数据 UI 回归与最终验收。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
