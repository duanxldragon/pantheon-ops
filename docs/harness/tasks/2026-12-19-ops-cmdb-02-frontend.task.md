---
title: CMDB-02 前端主机资产管理体验补全
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-19
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - DESIGN.md
---

# Task Packet: 2026-12-19-ops-cmdb-02-frontend

## Goal

复用既有 Base/Arco 组件与设计 token，补齐 CMDB 主机列表筛选/服务端排序/CSV 导入预览与确认/批量删除逐项反馈，详情生命周期与连接状态展示及分配/维护/退役操作，并同步 5 locale/fallback、单测与 Playwright smoke。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base/共享 UI 组件、i18n fallback、Design System token 与质量门禁（不修改 Base）。
- `business/*`：CMDB 前端模块与测试（依赖 backend preview/state/排序过滤契约）。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
- Delivery Tier: L2
- Coverage Dimensions:
  - behaviour
  - runtime-quality
  - maintainability
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `DESIGN.md`

## Baseline

- Ops main: `440ea0c099c8966cd0fac3e63bd36a79cafeae31`
- Foundation: `pantheon-base-v0.26.3` / `f6ed744cf7ea2a067e894e6f1c6a5f0a96229498`

## Scope

### In

- `host/api.ts`：HostListQuery 过滤/排序字段、HostRow.stateVersion、UpdateHostPayload.expectedStateVersion、previewHosts、transitionHostState。
- `hostListQuery.ts`：排序白名单映射 `resolveHostSort`、分组树扁平化 `flattenGroupOptions`、活跃过滤计数。
- `CmdbHostList.tsx`：连接/分组/标签/来源筛选；表格 sorter 走 `resolveHostSort` 后端排序；导入先调用 preview 显示总数/新增/更新/错误行，有错误禁止确认，确认后调用 import 并展示结果；批量删除使用 `Promise.allSettled` 显示成功/部分失败/全部失败；列表移除 CPU/内存/磁盘冗余列。
- `CmdbHostDetail.tsx`：展示 lifecycleState/connectivityState/createdAt/updatedAt；基于 `business:cmdb:host:status` 显示分配/维护/退役确认操作并发送 expectedStateVersion，成功后刷新详情。
- 5 locale JSON + `i18n/resources/business/*.ts` 同步新增 key，修正 `status.offline` 误译。
- 单测与 CMDB Playwright smoke 扩展（导入预览、生命周期、API 查询/预览规则）。

### Out

- 引入第二套 UI 组件库/状态管理框架；重写 Group/Label 页面；新增无后端能力占位按钮；实现 WebShell/SFTP/远程命令/巡检 UI。

## Expected Files

### Create

- `frontend/src/modules/business/cmdb/host/hostListQuery.ts`
- `frontend/tests/unit/business/cmdb/hostListQuery.test.ts`

### Modify

- `frontend/src/modules/business/cmdb/host/{api.ts,CmdbHostList.tsx,CmdbHostDetail.tsx,statusTone.ts}`
- `frontend/src/modules/business/cmdb/cmdb.css`
- `frontend/src/modules/business/cmdb/locales/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.json`
- `frontend/src/i18n/resources/business/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.ts`
- `frontend/tests/unit/business/cmdb/statusTone.test.ts`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`

### Do Not Touch

- `../pantheon-base/frontend/**`
- `frontend/src/core/**`
- `frontend/src/modules/business/{deploy,filedist,k8s,observability,service,bizscope}/**` 产品行为

## Implementation Notes

- 组件沿用 `PageContainer`/`SearchToolbar`/`AppTable`/`AppModal`/`Status`/`GovernanceSummaryBar`/`TableBatchActionBar` 等既有组件；仅新增 `.cmdb-page__preview` / `.cmdb-page__preview-actions` 两个使用 token 的布局类。
- 状态 tone 映射补 `retired -> neutral`；`hostReliability` 保持 10 分钟 stale 语义，不把连接观测伪装为实时在线。
- 新增文案全部进入 module locale 与 fallback，5 种语言同步。

## Verification Plan

- `cd frontend && npm run type-check`
- `cd frontend && npx eslint src/modules/business/cmdb tests/unit/business/cmdb tests/smoke/business/cmdb`
- `cd frontend && npx vitest run tests/unit/business/cmdb`
- `cd frontend && npm run build`（含 prebuild tokens/design-token/frontend-architecture/menu/i18n/ui-contract/contrast/search-toolbar/smoke-coverage 检查）
- `cd frontend && npm run test:smoke:business:cmdb`

## Acceptance Criteria

- A1 筛选/排序通过查询参数传入后端，非法字段不由前端拼接；清空筛选恢复默认；Loading/Empty/Error/无权限状态保留。
- A2 导入必须先预览、错误行禁止确认、确认后真实导入并反馈结果；错误行/字段可读。
- A3 详情生命周期/连接状态/时间字段清晰；分配/维护/退役需确认且携带 expectedStateVersion；失败有错误反馈。
- A4 批量删除逐项结果反馈正确，不把部分失败显示为全成功。
- A5 5 locale/fallback 无原始 cmdb key；type-check/eslint/vitest/build/smoke 全部通过。

## Linkage

- Task ID: `2026-12-19-ops-cmdb-02-frontend`
- Task Manifest: `.harness/tasks/2026-12-19-ops-cmdb-02-frontend/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-19-ops-cmdb-02-frontend/`
- Review File: `.harness/evidence/2026-12-19-ops-cmdb-02-frontend/review.md`
- Plan References: `.harness/tasks/2026-12-19-ops-cmdb-phase1/plan.md`

## Evidence Required

- `commands.json`：type-check/eslint/vitest/build/smoke 实际命令与结果。
- `summary.md`：前端改动、UI/交互复核、截图路径与残留项。
- `review.md`：独立只读评审记录与 machine-readable block。

## Human Gates

- 任务书授权 CMDB-02 前端范围内实施；不引入新依赖，不修改 Base 设计系统。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
