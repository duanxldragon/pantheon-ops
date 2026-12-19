---
title: CMDB 第一批 115 真机 E2E 与冒烟验收
doc_type: Acceptance
layer: business/*
status: Archived
updated_at: 2026-12-19
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-12-19-ops-cmdb-115-e2e-acceptance

## Goal

按用户要求在 115 真机验收：先删除现有 115 主机（及阻塞的活动服务实例引用），重新登记并采集真实 115 主机，扩展并执行 115 全链路 Playwright E2E（覆盖 CMDB 新增过滤/排序/CSV 预览/CAS/分组过滤），再执行 CMDB Playwright 冒烟测试并归档脱敏证据。

## Primary Layer

business/*

## Dependency Layers

- `platform`：本地 8080 真实后端、MySQL/Redis、前端 smoke runner + Vite 5173/5174、Playwright。
- `business/*`：CMDB、BizScope、Service、Deploy、FileDist、K8s、Observability 真实 115 全链路。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
- Delivery Tier: L2
- Coverage Dimensions:
  - behaviour
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Baseline

- Ops main: `440ea0c099c8966cd0fac3e63bd36a79cafeae31`
- Foundation: `pantheon-base-v0.26.3` / `f6ed744cf7ea2a067e894e6f1c6a5f0a96229498`

## Scope

### In

- 删除既有 115 主机前先解除活动服务实例引用；重新登记 115，执行真实 SSH 自动 pin/错误指纹拒绝/固定指纹复采与系统信息采集。
- 在 `ops-acceptance-115.spec.ts` 增加实时校验：Host 列表关键字/连接状态过滤与白名单排序、非法排序字段拒绝、CSV 预览匹配 115 更新且不落库（stateVersion 不变）、标签更新携带 expectedStateVersion 且 stale 版本被拒绝、动态分组过滤。
- 执行 115 全链路 E2E 与 CMDB smoke 13 用例，归档 acceptance-summary 与 22 张截图，更新 STATUS/TASK_INDEX。

### Out

- 修改 `pantheon-base`、Deploy/FileDist/K8s/Observability/BizScope 产品行为。
- 泄露目标地址/密码/私钥到代码、日志、证据或截图；推 main/自动合并 PR。

## Expected Files

### Create

- `.harness/tasks/2026-12-19-ops-cmdb-115-e2e-acceptance/manifest.json`
- `docs/harness/tasks/2026-12-19-ops-cmdb-115-e2e-acceptance.task.md`
- `.harness/evidence/2026-12-19-ops-cmdb-115-e2e-acceptance/{summary.md,commands.json,review.md,acceptance-summary.json}`
- `.harness/evidence/2026-12-19-ops-cmdb-115-e2e-acceptance/ui/*.png`

### Modify

- `frontend/tests/smoke/business/acceptance/ops-acceptance-115.spec.ts`
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/bizscope/**` 产品行为
- 既有历史 evidence

## Implementation Notes

- 删除旧 115 主机前发现存在活动服务实例引用（`cmdbhost.active_service_reference`），先删除对应 service instance 再删除主机；随后 E2E 重新登记新主机（hostId 48）。
- 首轮重跑在 bizscope 临时环境创建时命中软删除残留唯一键 `uk_biz_business_environment_scope_code`；清理测试夹具并把 spec 临时环境 code 改为带 runId 后缀，避免验收重跑冲突（未修改 bizscope 产品代码，登记为观察项）。
- 一次初始 SSH 采集瞬时返回 `cmdbhost.ssh_connect_failed`，同参数直接复采成功；删除重建后重跑全链路 E2E 通过。
- E2E 最后 1 passed (57.4s)，CMDB smoke 13/13 passed；截图/摘要已脱敏归档。

## Verification Plan

- `npm run test:smoke:business:acceptance-115`（真实 115 + K8s/Prometheus）
- `npm run test:smoke:business:cmdb`
- `npx tsc -b --pretty false`、`npx eslint tests/smoke/business/acceptance/ops-acceptance-115.spec.ts`
- `check-task-packet`、`check:harness-evidence`、`check:harness-review`、`check:docs-frontmatter`、`check:encoding`、`check:structure`、`render-task-index --check`

## Acceptance Criteria

- A1 既有 115 主机删除后重新登记与真实 SSH 采集/指纹校验通过（新 hostId 48）。
- A2 115 全链路 E2E 通过并断言新 CMDB 过滤/排序/CSV 预览/CAS/分组过滤。
- A3 CMDB smoke 13/13 通过。
- A4 22 张脱敏截图 + acceptance-summary 归档，无敏感信息，harness 门禁通过。

## Linkage

- Task ID: `2026-12-19-ops-cmdb-115-e2e-acceptance`
- Task Manifest: `.harness/tasks/2026-12-19-ops-cmdb-115-e2e-acceptance/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-19-ops-cmdb-115-e2e-acceptance/`
- Review File: `.harness/evidence/2026-12-19-ops-cmdb-115-e2e-acceptance/review.md`
- Plan References: `.harness/tasks/2026-12-19-ops-cmdb-phase1/plan.md`

## Evidence Required

- `commands.json`：删除/清理/type-check/eslint/E2E/smoke 命令与真实结果。
- `summary.md`：115 验收结果、保留数据、截图、已知限制/观察。
- `review.md`：独立只读评审记录与 machine-readable block。

## Human Gates

- 用户授权使用 115 真机验收并允许先删除 115 主机后重跑流程。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
