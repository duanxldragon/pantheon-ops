---
title: S7 统一工作台与交互收敛任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-28
linked_contracts:
  - frontend/AGENTS.md
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - .harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/intake-card.md
---

# Task Packet: 2026-12-28-ops-s7-ux-workbench-convergence

## Goal

在既有 `/ops/workbench` 内新增只读服务总览聚合面板（健康、版本、资源、监控、告警状态，逐字段来源与更新时间），提供权限门控的稳定 ID 深链与加载/空/异常/部分失败/无权限/受限角色状态，补齐 5 语言 i18n、单测与真实后端+浏览器证据；复用既有组件与路由，不新增菜单、权限码、后端接口或画布重写。

## Primary Layer

business/*

## Dependency Layers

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
- `frontend/AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`
- `.harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/intake-card.md`

## Scope

### In

- 在既有 `/ops/workbench` 内新增只读服务总览聚合面板（健康/版本/资源/监控/告警状态，逐字段标注来源与更新时间），复用既有 Service/实例/监控目标/告警事件接口。
- 统一服务到实例、部署任务、指标、日志、链路、告警、CMDB 主机、K8s 工作负载的稳定 ID 深链并按既有权限码门控；为部署任务列表增加 `linkedServiceId` → `serviceId` 过滤透传。
- 统一加载/空/错误/部分数据源失败/字段级无权限/页面无权限状态，5 语言 i18n key 同步，响应式样式，单元/组件测试与真实后端 Playwright smoke（含截图证据）。
- 输出 S7 任务包/证据/报告并更新 STATUS/TASK_INDEX/父队列/ROADMAP，显式记录 gap。

### Out

- 新增菜单、路由、权限码、后端接口、数据库迁移或共享契约。
- 重写 GraphStage/Deploy DAG 画布、视觉偏好重构或把服务总览做成专业模块业务执行逻辑。
- 修改 `../pantheon-base/**`、`backend/modules/system/**`、`foundation-release.lock.json`、已发布迁移、历史归档 evidence、`.pr-body-sonar2.md`。
- S3 FLOW-005～022 或 S8 RC1 材料。

## Expected Files

### Create

- `.harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence.task.md`
- `frontend/src/modules/business/opsinit/ServiceOverviewPanel.tsx`
- `frontend/src/modules/business/opsinit/serviceOverviewModel.ts`
- `frontend/tests/unit/business/opsinit/service-overview-model.test.ts`
- `frontend/tests/smoke/business/service/ops-workbench-overview.spec.ts`
- `.harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/{commands.json,summary.md,review.md,acceptance-matrix.md}`
- `.harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/{s7-verify-slice.log,s7-verify-slice-report.json,s7-verify-slice-attempt1.log,s7-verify-slice-attempt1-report.json,s7-verify-slice-attempt2.log,s7-verify-slice-attempt2-report.json,s7-verify-slice-attempt3.log,s7-verify-slice-attempt3-report.json}`
- `.harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/s7-workbench-{empty-1440-zh-light,empty-390-en-dark,restricted-longlist-1440-zh-light,partial-1440-zh-light,error-1440-zh-light,real-data-1440-zh-light}.png`
- `docs/reviews/roadmap-2026-12/S7-UX-WORKBENCH-CONVERGENCE.md`

### Modify

- `frontend/src/modules/business/opsinit/api.ts`
- `frontend/src/modules/business/opsinit/OpsWorkbench.tsx`
- `frontend/src/modules/business/opsinit/ops-workbench.css`
- `frontend/src/modules/business/opsinit/locales/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.json`
- `frontend/src/i18n/resources/business/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.ts`
- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`
- `frontend/tests/unit/business/opsinit/ops-workbench.test.tsx`
- `frontend/tests/smoke/business/service/service-pages.spec.ts`
- `frontend/package.json`
- `frontend/tests/smoke/README.md`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `.harness/tasks/2026-12-26-ops-roadmap-program/EXECUTION_QUEUE.md`
- `.harness/evidence/2026-12-26-ops-roadmap-program/summary.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `已发布迁移文件`
- `历史归档 evidence`
- `.pr-body-sonar2.md`

## Implementation Notes

- 服务总览只读聚合既有 `getServiceList` / `getServiceInstanceList` / `getOverviewMonitoringTargets` / `getOverviewFiringAlerts`（复用既有端点并加 `skipErrorMessage`），样本上限：服务 50、实例 100、监控目标 100、告警 100。
- 权限门控：页面 `business:opsinit:workbench:view`；服务总览数据需 `business:service:list|view`；监控/告警数据分别需 `business:observability:metric_source:view` / `business:observability:alert_record:view`；深链分别按 `business:deploy:task:view`、`business:observability:{metric_source,alert_rule,alert_record,logs,traces}:view`、`business:cmdb:host:view`、`business:k8s:workload:list` 门控。无权限不请求、不渲染。
- 部署任务深链 `/business/deploy/task?linkedServiceId=<id>`；`DeployTaskList.tsx` 读取该参数并作为 `serviceId` 透传到列表查询，不复用既有 `createId` 创建意图参数。
- 告警匹配口径：仅按规则名/标签/注解文本匹配服务 code/name，界面显式标注；监控按 hostId 匹配。
- i18n：5 个 locale JSON 新增 44 个 `business.opsinit.overview.*` key，并重生成 `frontend/src/i18n/resources/business/*.ts`；不改 Base i18n、菜单或权限契约。
- CSS 仅使用既有 design tokens；响应式断点 1100/768/480；不引入新依赖。

## Verification Plan

- `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/intake-card.md --profile pantheon`
- 聚焦单测：`node frontend/node_modules/vitest/vitest.mjs run tests/unit/business/opsinit`（11/11 PASS）
- 聚焦 lint / type-check / i18n / UI / 边界 / tokens 检查；最终由 verify:slice 覆盖。
- `PANTHEON_S7_EVIDENCE_DIR=<abs evidence dir> node scripts/verify-slice.mjs --root . --scope service --infra local --report .harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/s7-verify-slice-report.json`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/review.md`
- `node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`
- `node scripts/frontmatter-check.mjs`

## Linkage

- Task ID: `2026-12-28-ops-s7-ux-workbench-convergence`
- Task Manifest: `.harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/`
- Review File: `.harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/review.md`
- Plan References: `.harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/plan.md`, `.harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence/EXECUTION_QUEUE.md`

## Evidence Required

- `commands.json`、`summary.md`、`review.md`、`acceptance-matrix.md`、最终 `s7-verify-slice.log`/`s7-verify-slice-report.json`、历史 attempt1～3 日志/报告、6 张截图、`docs/reviews/roadmap-2026-12/S7-UX-WORKBENCH-CONVERGENCE.md` 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 维护者对 S7 截图与交互做最终视觉/功能验收（代理未在对话中查看截图）。
- 维护者确认范围边界：全角色逐页 403 矩阵未做（仅服务总览受限角色反例）；未新增菜单；未重写 GraphStage/Deploy DAG 画布。
- 独立 Reviewer 可用时补独立评审（本轮实现代理自查并记录 gap）。
- 真实生产/预发环境与完整外部系统验收归入 RC1/维护者环境 Gate。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
