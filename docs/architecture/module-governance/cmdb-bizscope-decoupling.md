---
title: Ops 模块化治理 P0-4 CMDB 与 BizScope 独立运行边界
doc_type: Assessment
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - docs/architecture/module-governance/module-inventory.md
  - docs/architecture/module-governance/module-dependency-matrix.md
---

# P0-4 CMDB 与 BizScope 独立运行边界

任务书：§3 P0-4。只读审查，基线 `HEAD 0e10578806b85f44d4d976fb4868be2af2b5b68f`。

## 1. 逐项核查

| 检查项                                                 | 结论                                                                                                                                                                                                                                                        | 代码证据                                                                                         |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Host Model `BusinessScopeID` 是否非空                  | 否；`BusinessScopeID uint64` 无 `not null` 约束（GORM 默认零值 0），`gorm:"column:business_scope_id;index"`                                                                                                                                                 | `cmdb/host/host_model.go:31`                                                                     |
| 数据库字段是否允许 NULL/0                              | 允许 0；`ListAvailable` 显式以 `(business_scope_id = 0 OR business_scope_id IS NULL)` 判定“无归属”                                                                                                                                                          | `cmdb/capability.go:216-222`                                                                     |
| 创建是否强制 BizScope                                  | 否；`Create` 中仅当 `req.BusinessScopeID > 0` 才调用 `getBusinessScope` 并置 `status=assigned`；为 0 时 `status=pending`                                                                                                                                    | `cmdb/host/host_service.go:445-457,461-486`                                                      |
| 更新是否强制 BizScope                                  | 否；`Update` 拒绝通过普通更新改 `BusinessScopeID`（`ownershipCommandRequired`），归属变更走 `CMDBOwnershipCommand.Bind/Unbind`；`applyHostScopeUpdate` 允许置 0 清空归属并回退 `status=pending`                                                             | `cmdb/host/host_service.go:513-516,614-639`                                                      |
| 导入是否强制 BizScope                                  | 否；仅当 CSV 出现业务域 code 时才调用 `ResolveActiveByCodes`（`codes` 为空直接返回空 map）；`row.BusinessScopeID` 仅在有 code 时填充                                                                                                                        | `cmdb/host/host_import_export.go:284-292,428,586,601`                                            |
| 同步（Agent 上报）是否强制 BizScope                    | 否；`ApplyAgentReportTx` 更新 OS/版本/CPU/内存/磁盘/组件/连通性，不触碰 `business_scope_id`                                                                                                                                                                 | `cmdb/host/host_service.go:1660-1678`                                                            |
| 批量操作是否强制 BizScope                              | 批量命令/巡检按主机 ID + 租户/DataScope 授权（`command`/`inspection` service），不要求 BizScope                                                                                                                                                             | `cmdb/batch/service.go`、`cmdb/command/service.go`、`cmdb/inspection/service.go`                 |
| 列表/详情是否通过 BizScope Reader 做数据过滤           | 否；`applyHostListFilters` 仅在调用方显式传 `query.BusinessScopeID > 0` 时按 `business_scope_id = ?` 过滤；`hostQuery` 使用 `Scoped`（租户）+ `database.WithDataScope(dataScope)`；无 BizScope Reader 过滤                                                  | `cmdb/host/host_service.go:116-118,183-218`                                                      |
| `VisibleIDs` 用途                                      | 仅 `credential.visibleQueryFrom` 使用（非 admin 时以可见业务域 ID 过滤凭据）；CMDB 本身未调用                                                                                                                                                               | `credential/service.go:61-77`                                                                    |
| `ListByBusinessScope`/`ListAvailable` 调用方           | 实现于 `cmdb/capability.go:198-232`；`ListAvailable` 供 BizScope 主机绑定候选（`bizscope` 的 `AvailableHosts` 经 `HostReader`）；`ListByBusinessScope` 供 BizScope 主机列表                                                                                 | `cmdb/capability.go:198-232`、`bizscope/bizscope_service.go:30-45`、`bizscope/module.go:399-402` |
| 主机绑定/解绑是 CMDB 核心职责还是 BizScope 集成能力    | 归属 BizScope 集成能力：`CMDBOwnershipCommand.Bind/Unbind` 在 `cmdb/capability.go:245-365`，`Bind` 要求 `bizScopeReader.GetActive`（reader 为 nil 返回 `business.bizscope.readerNotConfigured`）；路由 `/business/bizscope/:id/hosts/bind` 属 BizScope 模块 | `cmdb/capability.go:245-264`、`bizscope/module.go:401-402`                                       |
| 删除 BizScope 时 `HasBusinessScopeReferences` 保护语义 | BizScope `Delete` 先调用 `s.cmdbHosts().HasBusinessScopeReferences(ctx, id)`，存在主机引用时返回 `bizscope.in_use` 拒绝删除；`cmdb/capability.go:234-243` 按 `tenant` 范围统计                                                                              | `bizscope/bizscope_service.go:347-380,532-540`、`cmdb/capability.go:234-243`                     |
| `HostRef` 中业务域投影字段是否可空                     | 可空；`HostRef.BusinessScopeID uint64`、`BusinessScopeCode/Name string` 零值为空；`mapCapabilityHostRefs` 直接拷贝                                                                                                                                          | `capability/capability.go:37-51`、`cmdb/capability.go:428,541,590`                               |
| 现有历史数据如何兼容                                   | `business_scope_id=0` 的历史主机（未绑定）与 `>0` 的已绑定主机并存；`ListAvailable` 将 0/NULL 视为可绑定候选；清空归属会把 `default_credential_ref_id` 置 0 且 `assigned→pending`（`host_service.go:618-626`）                                              | `cmdb/capability.go:216-232`、`cmdb/host/host_service.go:614-639`                                |

## 2. 任务书 5 个设计问题的结论

1. **CMDB 是否能在完全不启用 BizScope 时创建、查看、更新、导入、同步主机？**
   **能（核心路径）**。创建：`BusinessScopeID==0` 不调用 BizScope；查看：`List`/`Get` 仅用租户 + DataScope；更新：普通更新不触碰业务域，`businessScopeId` 字段变更被拒绝（`ownershipCommandRequired`）；导入：无业务域列时不调用 `ResolveActiveByCodes`；同步（Agent 上报）不触碰业务域。**受限点**：`bizScopeReader==nil` 时带 `businessScopeId>0` 的创建/更新/导入会返回 `business.bizscope.readerNotConfigured`；绑定/解绑（`Bind/Unbind`）与 BizScope 删除引用检查不可用；`credential` 非 admin 查询在 `bizScopeReader==nil` 时返回 `business.deploy.credential.business_scope_required`（fail-closed）。
2. **无 BizScope 时，主机的租户、部门、数据权限如何保证？**
   租户：`HostService.Scoped`（`tenant.Scoper`）+ `TenantScopedBusinessGroup`；数据权限：`database.WithDataScope(dataScope)`（`hostQuery`、`applyHostListFilters` 路径外的主查询）；部门：`Host.DeptID` 与 `validateHostDept(req.DeptID, dataScope)`（`host_service.go:436`）。这些均不依赖 BizScope Reader，因此关闭 BizScope 后仍生效；但 `BizScope` 自身作为 `EnvironmentReader`/`ActiveBizScopeLister` 的提供方不可用时，依赖其解析业务域/环境的路径必须显式失败。
3. **业务域关联关闭后，已有 `BusinessScopeID` 怎么处理？**
   保留原值只读展示（`BusinessScopeID/Code/Name` 字段仍在 Host 与 `HostRef` 中）；不自动清零、不删除；新建/修改归属操作返回明确 `integration_disabled`（当前是 `business.bizscope.readerNotConfigured`，P1-15 需规范为 `integration_disabled` 或等价稳定错误）；重新启用后可恢复绑定/解绑。
4. **CMDB 页面是否隐藏业务域相关操作，还是展示只读关联信息？**
   按任务书 P1-16：BizScope 集成关闭时隐藏业务域筛选/绑定/解绑操作，已有业务域历史值以只读展示，不显示错误“未关联”覆盖历史关联；页面按模块/集成状态提示；API 独立校验。当前前端 `CmdbHostList`/`CmdbHostDetail` 与 `HostBinding` 均为静态路由，未见集成状态门控（P0-7 结论）。
5. **业务域过滤关闭后，是否会扩大数据可见范围？若会，必须阻断。**
   当前 CMDB 列表的数据范围来自 Base `database.WithDataScope(dataScope)` + 租户 scope，**不是**来自 BizScope 过滤（`query.BusinessScopeID` 只是用户显式筛选条件）。因此关闭 BizScope 过滤本身**不会**扩大 DataScope 范围；**但** `credential` 在 `bizScopeReader==nil` 时返回错误（fail-closed），若实现改为跳过过滤则会扩大凭据可见范围——**必须阻断**，保持 fail-closed。另需注意：`applyHostListFilters` 中 `query.BusinessScopeID` 仅作为显式筛选，不承担权限过滤职责；不得把“BizScope 未启用”解释为“所有数据可见”。

## 3. 设计结论（供 ADR-001/002/004）

- CMDB 核心可独立运行；BizScope 关联为可选集成，建议集成 ID `cmdb.bizscope.ownership`（供 ADR 校正）。
- 关闭关联时：核心 CRUD/导入/同步/查询保持可用；带 `businessScopeId` 的写入/导入/绑定/解绑返回稳定 `integration_disabled` 错误；`credential` 的非 admin 查询保持 fail-closed（不因 BizScope 关闭放宽）。
- 历史 `business_scope_id>0` 主机保留字段值；前端展示历史值但禁用绑定/解绑/筛选操作。
- 数据权限（tenant/DataScope/dept）不依赖 BizScope Reader，解耦不得改动 `database.WithDataScope`/租户 scope 路径。
- 迁移：**无需**为“可空”新增迁移（字段已是可空/默认 0 语义）；如需回填或索引调整，按 P1-14 在测试库验证并登记 overlay。
