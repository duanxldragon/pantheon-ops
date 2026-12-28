---
title: S3 FLOW-002 主机到业务域关联闭环验收
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-002-HOST-BIZSCOPE.md
  - .harness/tasks/2026-12-27-ops-s3-flow-host-bizscope/intake-card.md
---

# S3 FLOW-002 主机到业务域关联闭环验收

- 任务包：`docs/harness/tasks/2026-12-27-ops-s3-flow-host-bizscope.task.md`
- 证据：`.harness/evidence/2026-12-27-ops-s3-flow-host-bizscope/{verify-slice-service-report.json,verify-slice-service.log}`
- 环境：沿用 FLOW-001（本地 MySQL 127.0.0.1:3306、Redis 6379、Playwright 1260）。

## 1. 验收结果

**通过**：`node scripts/verify-slice.mjs --infra local --scope service` **PASS 17/17 步**（EXIT=0），包括根检查 9 步、前端 type-check/lint/i18n audit/605 单元/build、后端 `go-test-race`、后端构建、真实后端 Playwright service smoke **22/22 PASS（3.3m）**。

关键真实后端路径（`service-pages.spec.ts` › `application, service, and VM instance complete the catalog lifecycle`）：

1. 创建唯一前缀 `service-smoke-<ts>` 业务域（environment=prod、status=active）。
2. 创建 CMDB 主机（`token-host`，含标签/负责人/备注）。
3. `POST /business/bizscope/{scopeId}/hosts/bind` 将主机绑定到业务域。
4. 创建引用该业务域的应用 → 服务（runtimeType=vm）→ VM 实例（targetType=vm、hostId、desiredVersion）。
5. 浏览器 1440×900 打开 `/business/service-catalog`：显示应用；下钻服务列表显示服务；下钻实例列表显示主机（`${token}-host` 或 `主机 #${hostId}`）；无可见 raw i18n key；console errors 为空。
6. `finally` 依次 API 删除实例/服务/应用 → 解除业务域主机绑定 → 删除主机 → 删除业务域；任一清理失败断言失败，确保无测试残留。

覆盖的 DataScope/租户隔离单测（后端 `-race` 步骤内）：`TestBizScopeBindHostsRespectsDataScope`、`TestBizScopeTenantCannotReadOrWriteAnotherTenant`、`TestBizScopeDetailHostCountRespectsDataScope`、`TestBizScopeListRespectsDataScope`、`TestBizScopeDeleteRejectsApplicationReference`。

## 2. 结论与 gap

- FLOW-002 主机→业务域关联闭环（真实后端 API + 浏览器显示 + 清理）通过；未发现产品缺陷，无需代码改动。
- 未修改产品代码/API/DB/权限/i18n/Base。
- 显式 gap：受限角色执行主机绑定应 403 且无副作用的完整矩阵留 S5 SEC-003；多租户浏览器路径由单测覆盖，未单独用第二个租户浏览器会话实跑（后续 FLOW/UX 真实浏览器验收补足）。
- 同一次 service 验证同时覆盖 FLOW-003（业务域→Service）与 FLOW-004（实例→CMDB 资产显示/关联）的基础路径，但两项任务仍按路线图分别归档。
