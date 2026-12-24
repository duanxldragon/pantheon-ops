---
title: CMDB 与 BizScope 解耦设计
doc_type: Design
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/architecture/module-governance/cmdb-bizscope-decoupling.md
  - docs/architecture/module-governance/ADR-002-module-integration.md
---

# CMDB 与 BizScope 解耦设计

对应任务 `2026-12-22-ops-mg-p1-cmdb-bizscope`（P1-14~P1-16）。

## 边界

- CMDB 核心（Host CRUD/查询/无业务域列导入/Agent 上报）只依赖租户 scope、`database.WithDataScope`、`validateHostDept`，不调用 BizScope。
- 业务域归属写入（创建/更新带 `businessScopeId`、CSV 业务域列导入、目标选择、绑定/解绑）依赖可选集成 `cmdb.bizscope.ownership` 与 `BizScopeReader`。
- 集成关闭、模块禁用或 reader 缺失时统一返回稳定错误 `business.module_governance.integration_disabled`，不使用空实现伪装成功，也不放宽数据权限。

## 实现

- `HostService.SetIntegrationEnabledChecker` 与 `deployCMDBCapability.SetIntegrationEnabledChecker` 接收组合根注入的集成 gate（同时校验集成开关与目标模块启用状态）。
- `getBusinessScope`、`loadHostImportScopes`、`Bind`、`Unbind`、`ResolveTargetSelection` 在集成关闭或 reader 缺失时返回 `integration_disabled`。
- 历史 `business_scope_id` 字段保留；列表/详情只读展示；不自动清零或删除关联。
- 前端 `cmdb/host/integration.ts` 在具备 `business:module-governance:view` 时读取治理集成状态；集成关闭时隐藏业务域筛选与表单选择，详情历史值改为纯文本展示，并显示集成关闭提示。
- 数据迁移：无需新迁移（`business_scope_id` 已为可空/默认 0 语义），不删除历史数据。
