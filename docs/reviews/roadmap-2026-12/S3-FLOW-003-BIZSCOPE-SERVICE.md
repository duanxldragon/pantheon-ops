---
title: S3 FLOW-003 业务域到 Service 关联闭环验收
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-003-BIZSCOPE-SERVICE.md
  - .harness/tasks/2026-12-27-ops-s3-flow-bizscope-service/intake-card.md
---

# S3 FLOW-003 业务域到 Service 关联闭环验收

- 任务包：`docs/harness/tasks/2026-12-27-ops-s3-flow-bizscope-service.task.md`
- 证据：`.harness/evidence/2026-12-27-ops-s3-flow-bizscope-service/{verify-slice-service-report.json,verify-slice-service.log}`
- 环境：沿用 FLOW-001（本地 MySQL 127.0.0.1:3306、Redis 6379、Playwright 1260）。

## 1. 验收结果

**通过**：复用同一次真实后端运行 `node scripts/verify-slice.mjs --infra local --scope service`，**PASS 17/17 步**，包括根检查 9 步、前端 type-check/lint/i18n audit/605 单元/build、后端 `go-test-race`、后端构建、真实后端 Playwright service smoke **22/22 PASS（3.3m）**。

关键路径（`service-pages.spec.ts` › `application, service, and VM instance complete the catalog lifecycle`）：

1. 创建唯一前缀 `service-smoke-` 时间戳业务域（`environment=prod`、`status=active`）。
2. `POST /business/service/applications` 携带 `businessScopeId=scopeId` 创建应用，随后创建 `runtimeType=vm` 的服务（`applicationId`）。
3. 浏览器 `/business/service-catalog` 显示应用；点击“查看服务”下钻到 `/business/service-catalog/services?applicationId=...` 显示服务；`audit:i18n-locales` 与页面无 raw key 断言通过。
4. `finally` 依次删除实例、服务、应用并解除/删除主机与业务域；任何清理失败都会断言失败。

同时通过的相关前端用例：只读目录不请求 CMDB/K8s 且隐藏写操作、拒绝越权可选目标查询、应用/服务分页与 390 手机视口、ServiceCatalog 导航。

## 2. 结论与 gap

- FLOW-003 业务域→Service 关联闭环通过；未发现产品缺陷，无需代码改动。
- 未修改产品代码/API/DB/权限/i18n/Base。
- 显式 gap：受限角色写操作 403 无副作用完整矩阵留 S5 SEC-003；多租户浏览器路径由后端单测覆盖；K8s 目标与真实部署衔接见 FLOW-005/009。
