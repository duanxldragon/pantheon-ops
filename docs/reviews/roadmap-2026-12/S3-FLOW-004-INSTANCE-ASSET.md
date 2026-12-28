---
title: S3 FLOW-004 Service 实例与 CMDB 资产关联验收
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-004-INSTANCE-ASSET.md
  - .harness/tasks/2026-12-27-ops-s3-flow-instance-asset/intake-card.md
---

# S3 FLOW-004 Service 实例与 CMDB 资产关联验收

- 任务包：`docs/harness/tasks/2026-12-27-ops-s3-flow-instance-asset.task.md`
- 证据：`.harness/evidence/2026-12-27-ops-s3-flow-instance-asset/{verify-slice-service-report.json,verify-slice-service.log}`
- 环境：沿用 FLOW-001（本地 MySQL 127.0.0.1:3306、Redis 6379、Playwright 1260）。

## 1. 验收结果

**通过**：复用同一次真实后端运行 `node scripts/verify-slice.mjs --infra local --scope service`，**PASS 17/17 步**，包括根检查 9 步、前端 type-check/lint/i18n audit/605 单元/build、后端 `go-test-race`、后端构建、真实后端 Playwright service smoke **22/22 PASS（3.3m）**。

关键真实后端/前端路径：

1. `service-pages.spec.ts` › `application, service, and VM instance complete the catalog lifecycle`：VM 实例创建 `POST /business/service/instances` 携带 `targetType=vm`、`hostId`、`desiredVersion=1.2.0`；下钻实例列表断言页面显示 `${token}-host` 或 `主机 #${hostId}`；清理依次删除实例/服务/应用/解除绑定/主机/业务域，失败断言为空；console errors 为空。
2. 同批 smoke 覆盖实例重绑显式提交完整目标与版本（`instance rebind is explicit, resolves its owner, and submits a versioned complete target`）、过期版本更新保留表单与用户版本输入（`a stale instance update retains the form and the user version input`）。
3. 后端 `go-test-race` 步骤运行 service 相关测试，覆盖实例/目标与租户隔离。

## 2. 结论与 gap

- FLOW-004 Service 实例与 CMDB 资产关联闭环通过；未发现产品缺陷，无需代码改动。
- 未修改产品代码/API/DB/权限/i18n/Base。
- 显式 gap：完整目标合法性/越权拒绝 API 负向矩阵留 FLOW-005 与 S5 SEC-003；多租户浏览器路径由后端单测覆盖；真实 K8s 实例资产关联依赖 FLOW-010。
