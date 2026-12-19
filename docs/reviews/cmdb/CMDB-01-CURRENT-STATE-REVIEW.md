---
title: CMDB 第一批现状审查报告（CMDB-01）
doc_type: Assessment
layer: business/*
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
updated_at: 2026-12-19
---

# CMDB-01 现状审查报告

> 审查对象：`duanxldragon/pantheon-ops`，`main` 基线 `440ea0c099c8966cd0fac3e63bd36a79cafeae31`（2026-12-19 开工时 HEAD，工作区仅新增未跟踪任务书 `pantheon-ops-cmdb-phase1-taskbook.md`）。
> 审查范围：`backend/modules/business/cmdb/**`、`backend/modules/business/opsinit/**`、`backend/modules/business/capability/**` 消费点、`frontend/src/modules/business/cmdb/**`、CMDB 相关 smoke/unit 测试、CMDB migration。
> 说明：本文记录 CMDB-02 实施前的事实基线与已确认缺陷；文末「CMDB-02 实施复核」记录本批次实际关闭项与显式保留项。

## 1. 审查基线与实际模块结构

- 仓库：`pantheon-ops`；分支：`main`；基线 HEAD：`440ea0c099c8966cd0fac3e63bd36a79cafeae31`；`VERSION=0.26.3`；Foundation `pantheon-base-v0.26.3`（`f6ed744cf7ea2a067e894e6f1c6a5f0a96229498`）。
- 后端模块目录（实际实现位于 Ops overlay 的 `backend/modules/business/cmdb`）：
  - 装配：`cmdb/cmdb.go` `InitCmdbModule` 注册 `business.cmdb.host/group/label` 三个 `contracts.FuncModule`，统一使用 `contracts.TenantScopedBusinessGroup(r, "/business/cmdb", DataScope: true, PlatformScope: true)`。
  - Host：`cmdb/host/host_model.go`、`host_dto.go`、`host_handler.go`、`host_service.go`、`host_state.go`、`host_validation.go`、`host_import_export.go`、`host_config.go`、`host_metrics.go`。
  - Group：`cmdb/group/group_model.go`、`group_dto.go`、`group_handler.go`、`group_service.go`、`group_import_export.go`。
  - Label：`cmdb/label/label_model.go`、`label_dto.go`、`label_handler.go`、`label_service.go`、`label_import_export.go`。
  - 能力输出：`cmdb/capability.go` `deployCMDBCapability` 实现 `bizcap.CMDBHostReader`、`CMDBOwnershipCommand`、`CMDBHostFingerprintRecorder`，并供 Deploy/BizScope/目标选择使用；`cmdb/target_selection.go` 实现 `TargetSelectionCapability`。
  - 权限路由：`cmdb/permission_routes.go` `registerHostPermissionRoutes` 将 22 个 CMDB 已 seed 权限键绑定到 Gin 路由模板；没有新增权限点。
- 前端模块目录：`frontend/src/modules/business/cmdb/host/`（`CmdbHostList.tsx`、`CmdbHostDetail.tsx`、`CmdbHostForm.tsx`、`api.ts`、`hostListQuery.ts`、`reliability.ts`、`statusTone.ts`）、`group/`、`label/`、`locales/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.json`、`index.ts`；基础 i18n fallback 在 `frontend/src/i18n/resources/business/*.ts`。
- 迁移：`backend/modules/business/cmdb/migrations/000048_cmdb_asset_lifecycle.{up,down}.sql`（`source_type`）、`000053_cmdb_host_default_credential.{up,down}.sql`（`default_credential_ref_id`）、`host/migrations/000032_backfill_cmdb_host_state_version.{up,down}.sql`；表结构主体由 `AutoMigrate` 维护。
- 关键调用链：
  1. 请求 → `TenantScopedBusinessGroup`（租户/DataScope/权限）→ `HostHandler.svc(c)`（`WithTenantContext(tenant.FromGin(c))`）→ `HostService` → `s.Scoped(s.db.Model(&Host{})).Scopes(database.WithDataScope(...))`。
  2. Host 列表/详情 → `loadGroupIndex`（租户内读取 `biz_cmdb_group`）→ `resolveMatchedGroups` 按标签条件计算动态分组；Group 成员读取 `GroupService.scopedHosts(dataScope)`。
  3. Host 采集 → `HostService.Collect` → `resolveCollectFingerprint`/`collectHostKeyCallback` → `resolveCollectAuth` → `CredentialResolver.ResolveHostCredential` → `opsinit/cmdb_credential_adapter.go` → `deploy.DeployService.ResolveCredentialForHost`；SSH 建连 `dialSSHWithTimeout`，命令 `collectSystemInfoWithContext`。
  4. Host 删除/退役 → `serviceRefs.HasActiveHostReferences`（`bizcap.ServiceInstanceReferenceReader` 能力，非 Deploy 内部实现）；Host 写回/绑定 → `cmdb/capability.go`。
- 任务与状态文档：`.harness/STATUS.md` 记录 2026-12-18 最新完成项；`.harness/TASK_INDEX.md` 开工时 `planned: 0 / in-progress: 0 / completed: 143`，无开放任务；CMDB 历史任务见 `.harness/tasks/2026-11-30-ops-cmdb-asset-lifecycle`、`2026-11-27-ops-cmdb-workflow`、`2026-11-25-ops-cmdb-asset-relation-views`。

## 2. 功能现状矩阵（实施前基线）

| 能力          | 现状                   | 代码证据                                                                                                                               | 结论                                                                                              |
| ------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Host CRUD     | 已实现                 | `host_service.go` `Create/Update/GetByID/Delete/List`、`host_handler.go`                                                               | 可用；更新缺少并发版本校验与完整字段校验（缺陷 D-01/D-02）                                        |
| Host 生命周期 | 部分实现               | `host_state.go` `TransitionState/resolveHostLifecycleTarget/ensureHostRetirable`                                                       | assign/maintenance/retire/connectivity 状态机与 CAS 已有；前端无生命周期操作入口（缺陷 D-03）     |
| 连接观测语义  | 已实现                 | `host_model.go` `LifecycleState/ConnectivityState/ConnectivityObservedAt/SourceType`；`reliability.ts` `hostReliability`               | 已区分生命周期、连接状态、观测时间、来源；超过 10 分钟显示 stale                                  |
| 采集结果模型  | 未实现（无独立模型）   | 仅 `InstalledComponents`（Deploy 写回）与采集更新时间                                                                                  | 无最近采集成功/失败/错误摘要表；本批次不新增重复字段，记录为后续                                  |
| Group         | 已实现（动态条件分组） | `group_service.go` `List/GetByID/Create/Update/Delete/GetMembers`；`validateParent` 防环；`Delete` 拒绝有子分组                        | 无成员关系表；删除约束与标签条件引用校验已实现                                                    |
| Label         | 已实现                 | `label_service.go` `Create/Update/Delete`；`isLabelKeyInUse` 检查 Host 标签值与 Group 条件                                             | 删除被引用标签被拒绝；tenant+key 唯一                                                             |
| BizScope 归属 | 已实现（能力接口）     | `cmdb/capability.go` `Bind/Unbind/ListByBusinessScope/ListAvailable`；`host_service.go` `getBusinessScope/validateDefaultCredential`   | Host 侧不直接 import BizScope 业务实现；绑定互斥与 GET_LOCK                                       |
| 凭据引用      | 已实现（适配器）       | `host_service.go` `CredentialResolver`、`opsinit/cmdb_credential_adapter.go`、`deploy/deploy_credential.go` `ResolveCredentialForHost` | 最小契约在 CMDB，装配在 opsinit；底层实现仍在 Deploy（架构债 D-06）                               |
| Host 列表查询 | 部分实现→已补全        | `host_service.go` `List/applyHostListFilters/applyHostListOrder/resolvedGroupMemberIDs`                                                | 基线缺少后端排序白名单、连接/生命周期/来源/分组过滤、LIKE 转义；CMDB-02 已补                      |
| CSV 导入导出  | 部分实现→已补全        | `host_import_export.go` `Export/BuildImportTemplate/Import/Preview`；`impexp.ReadCSV/WriteCSV`                                         | 基线导出与列表过滤不一致、无预览、无字段格式校验；CMDB-02 已补                                    |
| 审计          | 部分实现→已补全        | `host/group/label_handler.go` `SetAuditMetadata`                                                                                       | 基线仅采集/状态/导入导出有元数据，CRUD 缺失；CMDB-02 已补                                         |
| 前端详情      | 部分实现→已补全        | `CmdbHostDetail.tsx` `HostBaseInfoCard/Host...Cards`                                                                                   | 已有基本信息/系统/标签/组件/匹配分组/服务实例/部署/监控；本批次补生命周期/连接状态/时间与状态操作 |
| 前端导入      | 部分实现→已补全        | `CmdbHostList.tsx` + `host/api.ts` `previewHosts`                                                                                      | 基线直接上传执行，无预览与逐行错误展示；CMDB-02 已补                                              |

## 3. 数据模型与生命周期评估

- `biz_cmdb_host` 字段（`host_model.go`）：`ID/TenantID/Hostname/IP/SSHPort/SSHHostFingerprint/DefaultCredentialRefID/OS/OSVersion/CPUCores/MemoryGB/DiskGB/LabelValues/InstalledComponents/Status/LifecycleState/ConnectivityState/ConnectivityObservedAt/SourceType/StateVersion/BusinessScopeID/BusinessScopeCode/BusinessScopeName/DeptID/Owner/Remark/CreatedAt/UpdatedAt/CreatedBy/UpdatedBy/DeletedAt`。
- 语义拆分结论：`LifecycleState`（pending/assigned/maintenance/retired）表达资产生命周期；`ConnectivityState`（unknown/reachable/unreachable）+ `ConnectivityObservedAt` 表达最近连接观测；`Status` 是兼容投影（`hostStatusFromState`）；`SourceType`（manual/import）表达来源；`InstalledComponents` 是部署写回的组件快照，不是采集状态模型。未发现未经论证的 `last_seen_at`/`last_probe_at` 等重复时间字段。
- 唯一性：`uk_ip_deleted(tenant_id, ip, deleted_at)` 允许同租户软删除后复用 IP，跨租户允许相同 IP；hostname 未设全局唯一（符合任务书要求）。`ipExists` 使用租户 scope 且 `deleted_at IS NULL`。
- 生命周期状态机（`host_state.go`）：`pending --assign--> assigned`、`assigned --maintenance--> maintenance`、`pending/maintenance --retire--> retired`；`UpdateStatus` 明确拒绝 `retired`，防止绕过引用检查；`TransitionState` 在传入 `ExpectedStateVersion` 时执行 compare-and-swap（`state_version = ?`），`Collect`/导入更新递增版本。`assigned` 不能直接退役，需先进入维护，属于当前明确设计边界（见 D-08）。
- 引用约束：Host 删除为 GORM 软删除；删除与退役均检查 `ServiceInstanceReferenceReader.HasActiveHostReferences`（`host_service.go` `Delete`、`host_state.go` `ensureHostRetirable`）。Group 删除拒绝有子分组（`ErrGroupHasChildren`）；Label 删除拒绝被 Host 标签或 Group 条件引用（`ErrLabelSchemaInUse`）。
- 采集：`Connect` 不保存明文凭据；成功采集写入 OS/版本/CPU/内存/磁盘/`connectivity_state=reachable`/`connectivity_observed_at`/状态投影/指纹（仅当提供了指纹/自动 pin/刷新）。失败时直接返回错误，不更新 `connectivity_state=unreachable` 或错误摘要（D-05：缺少采集失败记录模型，后续批次应新增独立采集运行模型而不是复用连接观测时间）。

## 4. 权限与租户隔离矩阵

所有 CMDB 路由挂在 `TenantScopedBusinessGroup` 下，Handler 统一经 `tenant.FromGin(c)` 绑定服务，服务层 `Scoped(...)` + `database.WithDataScope`；不存在客户端传入 tenant/user 的可信输入。

| 操作          | 需要的权限（代码实际 key）                                                        | Tenant 校验                                        | BizScope/DataScope 校验                                              | 审计要求                      |
| ------------- | --------------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------- |
| 主机列表      | `business:cmdb:host:view`                                                         | 是（`TenantScopedBusinessGroup` + `hostQuery`）    | 是（`database.WithDataScope`；分组/标签过滤不扩大范围）              | 读不强制                      |
| 主机详情      | `business:cmdb:host:detail`                                                       | 是                                                 | 是                                                                   | 读不强制                      |
| 创建/编辑     | `business:cmdb:host:create` / `update`                                            | 是                                                 | 是（`validateHostDept`；`BusinessScopeID` 编辑走 ownership command） | 是（已补 `SetAuditMetadata`） |
| 删除/退役     | `business:cmdb:host:delete` / `status`                                            | 是                                                 | 是                                                                   | 是（已补）                    |
| 主机状态转换  | `business:cmdb:host:status`                                                       | 是                                                 | 是                                                                   | 是                            |
| 分组管理      | `business:cmdb:group:view/detail/create/update/delete`                            | 是（`WithTenantContext` + `tenantScoped`）         | 分组操作本身租户级；成员计数按 Host DataScope 过滤                   | 是（已补）                    |
| 标签管理      | `business:cmdb:label:view/create/update/delete`                                   | 是（`Scoper`）                                     | 标签 schema 为租户级；引用检查按租户 Host/Group                      | 是（已补）                    |
| CSV 导入      | `business:cmdb:host:import`（含 preview/template）                                | 是（`TenantOwnerID`；scope/dept 解析走业务读取器） | 是（`deptId` 校验；`businessScopeCode` 按 DataScope 解析）           | 是                            |
| CSV 导出      | `business:cmdb:host:export`                                                       | 是                                                 | 是（与列表共用过滤）                                                 | 是                            |
| 凭据引用/测试 | `business:cmdb:host:collect`；凭据管理为 Deploy 的 `business:deploy:credential:*` | 是（`tenantcontext` 透传至 resolver）              | 是（resolver 校验凭证可见范围与业务域匹配）                          | 是（采集元数据）              |

补充：

- `frontend/src/modules/business/cmdb/index.ts` 声明了 `business:cmdb:host:list`、`group:list`、`label:list` 等额外字符串，但后端 seed 与权限路由实际只使用 22 个 key（`module.go` `hostMenuSeeds` + `permission_routes_test.go`）；未新增/臆造权限点。
- IDOR/批量：单资源查询均带 `id + tenant + dataScope`；批量删除由前端逐项调用 `DELETE /hosts/:id`，后端逐项校验；不存在批量 API 跳过校验路径。导入不接受 tenant/credential/敏感字段列；`deptId`、`businessScopeCode` 逐行校验。
- 发现并修复的权限相关缺陷：基线 `List/Export` 关键字未转义 LIKE；`Export` 未复用标签过滤；更新无乐观锁（D-01/D-02/D-04）。修复后新增测试覆盖 `TestHostListFiltersStayInsideTenantAndDataScope`、`TestHostCreateUpdateValidationAndOptimisticLock` 等。

## 5. 凭据与 SSH 安全链路

- 真实链路：
  1. `HostService.Collect`（`host_service.go`）解析请求显式凭据或 Host `DefaultCredentialRefID`（`effectiveCollectCredentialID`）。
  2. `HostService.resolveCollectAuth` 通过 `CredentialResolver.ResolveHostCredential(ctx, credentialID, host.BusinessScopeID, dataScope)` 获取 `ResolvedSSHCredential`（内存结构体）。
  3. `opsinit/cmdb_credential_adapter.go` `newCMDBCredentialAdapter(deployService)` 实现 CMDB 定义的最小接口，并委托 `deploy.(*DeployService).ResolveCredentialForHost`。
  4. `deploy/deploy_credential.go` `ResolveCredentialForHost`：`loadVisibleCredential` 在调用者租户/DataScope/BizScope 可见范围内加载 `biz_deploy_credential_ref`，校验 `BusinessScopeID` 与 Host 匹配、状态 `active`，再用 `decryptDeployCredential` 解密；仅返回 `Username/AuthMode/Password/PrivateKey` 给内存调用方。
- 指纹校验：`hostKeyCallback` 严格比较 `ssh.FingerprintSHA256(key)`；`resolveCollectFingerprint` 在无 Host 指纹且未显式 `autoPinHostKey`/`trustNewHostKey` 时返回 `cmdbhost.ssh_host_key_required`（默认 fail-closed）；`collectHostKeyCallback` 在有指纹且 `trustNewHostKey=false` 时拒绝不匹配（`cmdbhost.ssh_host_key_mismatch`）。`TestHostKeyCallbackRejectsMismatch`、`TestCollectHostKeyCallbackAutoPinAndStrictEnforcement` 覆盖。显式 `trustNewHostKey` 可刷新已 pin 指纹，属于操作者显式动作（D-07：建议后续增加独立权限/审计事件）。
- 超时与生命周期：`dialSSHWithTimeout` 以 `context.WithTimeout` + `AfterFunc` 关闭挂起连接，`ssh.ClientConfig.Timeout` 与命令执行 `collectSystemInfoWithContext` 均有 context 截止；`defer client.Close()`；`TestDialSSHWithTimeoutBoundsHangingHandshake`、`TestCollectSystemInfoWithContextTimesOutHangingSSH` 覆盖。
- 脱敏：`HostResponse` 不包含凭据密文/明文/私钥；`CollectRequest` 仅在请求内存中使用；错误统一映射为 `cmdbhost.ssh_connect_failed`/`ssh_auth_failed`/`collect_failed` 等稳定 key，不返回底层错误栈或 secret；审计仅记录标题/动作。
- 架构边界评估：CMDB 包本身不 import Deploy，仅定义 `CredentialResolver` 最小契约并由 opsinit 装配（满足「业务模块定义最小接口，装配层提供实现」的一半）；但实现仍由 Deploy 业务服务承载，尚未迁到 Ops `secrets`/凭据基础设施。考虑迁移涉及存储表、加解密密钥与现有 Deploy凭据 UI/API 兼容，本批次不重写，记录为 D-06 后续独立任务。

## 6. CMDB 跨模块依赖图

| 调用方                            | 被依赖方                                                                                                           | 依赖内容（代码证据）                                                                                              | 是否合理                       | 建议                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------ |
| CMDB                              | Base IAM/Audit/Menu/Tenant/DataScope                                                                               | `TenantScopedBusinessGroup`、`tenant`、`common`、`permissionroutes`、`impexp`                                     | 合理                           | 保留                                                   |
| CMDB                              | BizScope                                                                                                           | `bizcap.BizScopeReader`（`host_service.go` `getBusinessScope`/`loadHostImportScopes`）；无直接 import bizscope 包 | 合理（能力契约）               | 保留契约                                               |
| CMDB                              | Deploy                                                                                                             | `opsinit/cmdb_credential_adapter.go` 经 `DeployService.ResolveCredentialForHost`；CMDB 包无 Deploy import         | 重点审查（装配层业务服务耦合） | 后续迁到独立凭据契约/基础设施模块（D-06）              |
| CMDB                              | Service                                                                                                            | `bizcap.ServiceInstanceReferenceReader`（删除/退役引用检查）                                                      | 合理（能力契约）               | 保留                                                   |
| CMDB                              | FileDist                                                                                                           | 无 import、无调用、无生命周期依赖                                                                                 | 合理                           | 禁止新增                                               |
| Deploy → CMDB                     | 通过 `bizcap.CMDBHostReader`/`CMDBOwnershipCommand`/`CMDBHostFingerprintRecorder`（`cmdb/capability.go`）          | 公开能力，用于目标解析/写回/绑定                                                                                  | 合理                           | 保留公开能力                                           |
| FileDist/K8s/Observability → CMDB | 通过 `bizcap`/`TargetSelectionCapability`（`cmdb/target_selection.go`）                                            | 目标选择/主机引用                                                                                                 | 合理                           | 保留                                                   |
| CMDB 前端 → 其他模块 API          | `CmdbHostDetail.tsx` 调 `service/api`、`deploy/api`、`observability/api` 展示关联卡片；`bizscope/api` 取业务域选项 | 展示层跨模块 API 调用，失败隔离在各卡片                                                                           | 可接受                         | 邻接卡片失败不影响核心详情（已有 loading/error/empty） |

结论：CMDB 未依赖 FileDist 业务实现，未通过 Deploy 业务服务实现通用主机操作；唯一架构债是凭据解析适配器仍委托 Deploy 服务，建议后续批次拆分独立凭据基础设施，不在本批次大改。

## 7. 前端页面与 API 对照表

| 页面/组件                                       | API                                                                                                                                                                                     | 状态与交互                                                                                                                                | 审查结论                                                                                                                |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `host/CmdbHostList.tsx`                         | `GET /business/cmdb/hosts`、`POST /hosts`、`PUT /hosts/:id`、`DELETE /hosts/:id`、`GET /hosts/export`、`GET /hosts/import-template`、`POST /hosts/import/preview`、`POST /hosts/import` | 列表、分页、筛选、排序、批量选择/删除、CSV 预览与导入、Loading/Empty/Error                                                                | 基线缺少连接/分组/标签/来源筛选、后端排序、导入预览、失败逐项反馈；CMDB-02 补齐并移除列表冗余 CPU/内存/磁盘列，详情保留 |
| `host/CmdbHostDetail.tsx`                       | `GET /hosts/:id`、`POST /hosts/:id/collect`、`PATCH /hosts/:id/state`、`GET /service/instances`、`GET /deploy/tasks`、`GET /observability/targets`                                      | 基本信息/系统/标签/组件/匹配分组/关联实例/最近部署/监控卡片；新增生命周期与连接状态展示及分配/维护/退役操作（CAS `expectedStateVersion`） | 基线缺少生命周期操作入口、明确的生命周期/连接状态字段与创建/更新时间展示；CMDB-02 补齐；采集失败摘要无模型，保留为缺口  |
| `host/CmdbHostForm.tsx`                         | `POST /hosts`、`PUT /hosts/:id`                                                                                                                                                         | 主机名/IP/端口/OS/版本/资源/业务域/标签/负责人/备注                                                                                       | 与 DTO 字段一致；后端新增权威校验与版本并发保护；编辑时禁用业务域（归属改由 BizScope command）                          |
| `group/CmdbGroupList.tsx` + `CmdbGroupForm.tsx` | `GET/POST/PUT/DELETE /business/cmdb/groups`、成员、导入导出模板                                                                                                                         | 树形列表、条件规则、成员数、导入导出                                                                                                      | 复核通过；删除子分组/标签引用约束由后端保证；未重写                                                                     |
| `label/CmdbLabelSchemaList.tsx`                 | `GET/POST/PUT/DELETE /business/cmdb/labels`、`options`、导入导出                                                                                                                        | 标签 schema CRUD、选项、状态、导入导出                                                                                                    | 复核通过；被引用删除拒绝由后端保证；未重写                                                                              |

## 8. 测试覆盖与真实验收证据（基线与补充）

- 后端（`go test -count=1 ./modules/business/cmdb/...`，本地 MySQL 测试库）：基线已有 80+ 测试覆盖 CRUD、状态机、CAS、租户隔离、DataScope、凭据 resolver、指纹、超时、导入导出、Group/Label 删除约束、权限路由不扩张。CMDB-02 新增 `host/host_phase1_search_test.go` 覆盖过滤/排序白名单/分组过滤/跨租户/字段校验/乐观锁/预览不落库/导入校验/导出过滤。
- 前端：`npm run type-check`、`npx eslint`、`npx vitest run tests/unit/business/cmdb`（3 文件 9 用例）通过；CMDB Playwright smoke `cmdb-pages.spec.ts` 扩展至 13 用例，覆盖列表、详情路由、导入预览确认、生命周期操作、分组/标签/业务域页面、移动端视口与 API 安全校验；执行记录见 `.harness/evidence/`。
- 真实验收：CMDB-02 使用本地运行后端（`127.0.0.1:8080`，MySQL/Redis health ok）与 Playwright smoke Vite 实例完成；真实 115 SSH 采集/指纹校验为既有证据（`.harness/evidence/2026-12-17-ops-live-runtime-verification-115/`、`2026-12-18-ops-fresh-db-acceptance-115/`），本批次未重复连接 115，新增字段/路由使用本地真实 MySQL 集成测试。

## 9. 已确认缺陷（按 P0/P1/P2 分级）

- P0：无（未发现未受控的跨租户/凭据明文/指纹默认跳过路径）。
- P1（已在本批次修复）：
  - **D-01** Host 列表无后端排序白名单、无连接/生命周期/来源/分组过滤，关键字 LIKE 未转义，导出与列表过滤不一致（`host_service.go` `List`/`host_import_export.go` `Export`）。
  - **D-02** Host 更新无乐观并发校验、无 IP 格式/端口范围/字段长度/标签合法性等后端权威校验（`host_service.go` `Create`/`Update`）。
  - **D-03** 前端详情无生命周期操作入口，生命周期/连接状态与创建更新时间未在详情分区明确展示（`CmdbHostDetail.tsx`）。
  - **D-04** CSV 导入无预览、无逐行字段/IP/端口校验；前端直接提交导入（`host_import_export.go`、`CmdbHostList.tsx`）。
  - **D-05（部分）** Host/Group/Label CRUD 缺少审计元数据（`*_handler.go`）。
  - **D-06（部分）** Host 批量删除前端 `Promise.all` 失败即中断且不展示逐项结果，部分失败反馈缺失（`CmdbHostList.tsx`）。
- P2（本批次显式保留/记录）：
  - **D-07** 凭据解析实现仍在 Deploy 服务，经 `opsinit/cmdb_credential_adapter.go` 委托；未新建独立凭据基础设施，避免大范围重写 Deploy 凭据兼容面。
  - **D-08** 无独立采集运行/失败摘要模型；详情无「最近采集结果」分区。按任务书「不新增重复时间字段」不对 `connectivity_observed_at` 复用或造字段，留待后续批次设计。
  - **D-09** `trustNewHostKey` 显式刷新 pin 指纹未设独立权限/独立审计动作；复核确认默认路径 fail-closed，本批次保持兼容。
  - **D-10** 生命周期 `assigned -> retired` 必须经 `maintenance`，且无 unretire；保留既有状态机语义。
  - **D-11** 无批量分组/标签调整 API；标签通过 Host 编辑管理，Group 为动态条件分组（无持久成员表）。本批次仅修复批量删除逐项反馈，不扩展到远程批量命令。
  - **D-12** 前端 `index.ts` 存在未 seed 的 `host:list/group:list/label:list` 声明键；后端 22 个有效权限键未变，未擅自删改既有声明（后续权限清理单独评估）。
  - **D-13** Host 导出/导入错误 key 仍部分使用历史 `cmdbhost.*` 前缀（现有模块既有合同），新校验复用 `common.param_invalid`/既有 key，未在本批次重命名历史 key 以免破坏既有测试/前端。

## 10. 不属于本批次的后续建议

- WebShell、主机文件管理、交互式/批量远程命令、巡检中心、Agent 执行器、堡垒机、云自动发现、Pod→Node→VM 全量拓扑（任务书明确排除）。
- 凭据基础设施独立化：将 `biz_deploy_credential_ref` 存储/加解密/生命周期抽到 Ops 安全或独立凭据契约模块，Deploy/CMDB 均只依赖最小契约；需单独迁移与兼容方案。
- 采集运行模型（collection run）：独立记录成功/失败/摘要/耗时，不复用 `connectivity_observed_at`；详情页「采集信息」分区在模型落地后接入。
- 批量标签/分组调整 API 与 UI、权限键清理（D-12）、错误 key 规范化（D-13）。

## 11. CMDB-02 精确实施清单（映射到本批次任务）

- **后端/数据层（本次实现）**：
  1. `host_dto.go`：`HostListQuery` 增加 lifecycle/connectivity/source/group/sortBy/sortOrder；`UpdateHostRequest` 增加 `expectedStateVersion`；新增 `HostImportPreview`。
  2. `host_service.go`：共享 `applyHostListFilters`（关键字转义、标签/分组/连接/来源过滤、租户/DataScope 不扩大）、`applyHostListOrder` 白名单排序、`resolveGroupMemberIDs` 动态分组过滤；`Create/Update` 字段校验与更新 CAS；`host_validation.go` 新增校验函数。
  3. `host_import_export.go`：`Preview` 与 `Import` 共用 `prepareHostImport`；逐行 IP/端口/长度/标签/资源数值校验；导入状态同步 lifecycle/connectivity；导出复用列表过滤与排序；导入更新递增 `state_version`。
  4. `host_handler.go`：新增 `POST /hosts/import/preview`（复用 `host:import` 权限）；`impexp.ErrTooManyRows` 映射 `import.error.too_many_rows`；Host/Group/Label CRUD 补审计元数据。
  5. `permission_routes.go`、`permission_routes_test.go`：preview 路由绑定 `business:cmdb:host:import`，保持 22 个权限键与静态路由边界。
  6. 新增 `host_phase1_search_test.go` 覆盖上述行为与安全反例。
- **前端（本次实现）**：
  1. `host/api.ts`：排序/过滤查询字段、状态转换、导入预览、`stateVersion` 与 `expectedStateVersion`。
  2. `host/hostListQuery.ts` + 单测：排序白名单映射、分组树扁平化、过滤计数。
  3. `CmdbHostList.tsx`：连接/分组/标签/来源筛选、表格服务端排序、导入预览弹窗与确认、批量删除逐项结果反馈、列表列聚焦。
  4. `CmdbHostDetail.tsx`：生命周期/连接状态与创建更新时间展示、基于 `host:status` 权限的状态转换操作（分配/维护/退役）与 CAS 版本。
  5. `statusTone.ts` / `hostListQuery.ts` 单测 / `cmdb-pages.spec.ts` 扩展；5 种 locale 与 fallback 资源补键，修正 en/fr/ja/ko `status.offline` 误译。
- **验收（本次执行）**：后端 CMDB 全包测试（真实 MySQL）、前端 type-check/lint/build/unit、CMDB Playwright smoke 13 用例、harness task/evidence/review 门禁、独立只读评审。

## 12. CMDB-02 实施复核与验收对应

- 已关闭缺陷：D-01、D-02、D-03、D-04、D-05（审计补齐）、D-06（批量删除逐项反馈）。对应验证见 `.harness/evidence/2026-12-19-ops-cmdb-02-backend/commands.json`、`.harness/evidence/2026-12-19-ops-cmdb-02-frontend/commands.json`、`.harness/evidence/2026-12-19-ops-cmdb-02-acceptance/commands.json`。
- 未改变：Base 仓库未修改；未新增 Ops 专属能力到 Base；未新增对 FileDist/Deploy 的 CMDB 包内 import；未重写 Host/Group/Label/CSV 已有架构；未新增重复时间字段；未引入新依赖/UI 组件库；未实现 WebShell/SFTP/远程命令/巡检中心。
- 显式保留：D-07～D-13 已在上文登记，均不阻塞本批次主机资产管理闭环，纳入后续独立任务。

## 审查结论

CMDB 现有 Host/Group/Label/BizScope/采集链路基础健全，租户/DataScope/权限与指纹 fail-closed 设计成立；本批次已以最小改动补齐服务端查询/排序/校验/并发保护/CSV 预览/审计/生命周期交互与逐项批量反馈，所有改动有对应代码、测试与任务 evidence。CMDB-01 审查通过，可作为 CMDB-02 实施与后续批次基线。

## Phase 2 风险收口（2026-12-20 追加）

第 9 节保留的 D-07～D-13 已在后续批次逐项收口，详见 `docs/reviews/cmdb/CMDB-01-RISK-CLOSURE.md` 与 `.harness/evidence/2026-12-20-ops-cmdb-phase2-risk-closure/`。本记录保留原审查时间点结论，不做追溯改写。
