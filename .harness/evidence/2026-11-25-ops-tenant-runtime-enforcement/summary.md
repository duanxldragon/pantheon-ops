# 业务模块租户运行时强制（T14 phase 2 第 1–4 组）

Task: `2026-11-25-ops-tenant-runtime-enforcement` · Status: in-progress（第 1 组 bizscope、第 2 组 cmdb、第 3 组 deploy、第 4 组 k8s 完成，第 5–7 组开放）
基线：`1df9ba3d` + k8s 工作区 · 验证时间：2026-11-28

## 边界

- 只改 `backend/modules/business/{bizscope,cmdb,deploy,k8s}/**`，复用 `pkg/tenant` 既有 `Scoper`/`WithTenantScope`/`OwnerTenantID` 与 `contracts.TenantScopedBusinessGroup`；未新增抽象、未改 `modules/system/**`、未改 `foundation-release.lock.json`。
- 数据库为 `pkg/testmysql` 生成的一次性 schema（本地 MySQL），不是开发库。
- 实时 lane 使用独立 schema `ops_t19_v4_20261128` 与 8082 实例，不触碰 8081 的 k8s lane 运行时。

## 第 1 组：bizscope

| 方面     | 文件                                                                         | 内容                                                                                                                                                                                                                             |
| -------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 路由组   | `module.go`                                                                  | `DataScopedGroup` → `TenantScopedBusinessGroup`（fail-closed），并注册权限路由                                                                                                                                                   |
| 权限路由 | `permission_routes.go`（新增）                                               | 19 条路由全部登记：scope 的 list/view/create/update/delete/export/import + environment 的 view/create/update/delete                                                                                                              |
| 读作用域 | `bizscope_service.go`、`environment_service.go`、`bizscope_import_export.go` | `Service` 内嵌 `tenant.Scoper`；`WithTenantContext` 浅拷贝；List/Get/Options/GetActive/VisibleIDs/ListActive/ResolveActiveByCodes/Update/Delete/codeExists/Export/Import/Environment 全部加 `Scoped(...)` 或 `Scopes(s.Scope())` |
| 写归属   | 同上                                                                         | `Create`、Import 的插入行、`CreateEnvironment` 用 `TenantOwnerID()`，不读请求体                                                                                                                                                  |
| 处理器   | `bizscope_handler.go`                                                        | `h.svc(c)` 统一绑定请求租户；`environment_handler.go` 同步                                                                                                                                                                       |

## 第 4 组：k8s（cluster / namespace / workload / configmap / secret / service / release / helm / ingress / storage / velero / install）

| 方面     | 文件                                                                                                                   | 内容                                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 路由组   | `k8s.go`                                                                                                               | 主组 10 个 handler、backup 子组与 install 组切 `TenantScopedBusinessGroup`；install 保持 `/api/v1/install`，未登记权限键时 admin-only |
| 根实体   | `cluster/*`、`namespace/*`、`ingress/*`、`storage/*`、`helm/*`、`release/*`、`backup/*`                                | 有表的根实体内嵌 `tenant.Scoper`，列表/详情/锁/更新/删除/唯一性按租户，Create 盖 `TenantOwnerID()`                                    |
| 组合服务 | `workload/*`、`configmap/*`、`secret/*`、`service/*`、`namespace/*`、`release/*`、`ingress/*`、`storage/*`、`backup/*` | `WithTenantContext` 同时重绑 cluster/namespace 服务，handler 统一 `service(c)`，集群与命名空间授权继承请求租户                        |
| 后台入口 | `backup/reconciler.go`                                                                                                 | Velero reconciler 按每一行的 `TenantID` 重绑 cluster service；清理过期备份同样按行租户                                                |

验证结果（新增行）：

| 检查                                                        | 结果            |
| ----------------------------------------------------------- | --------------- |
| `go test ./modules/business/k8s/... -count=1`（真实 MySQL） | pass（13 个包） |
| `go test ./modules/business ./modules/business/opsinit/...` | pass            |
| `go build ./...` / `go vet ./modules/business/k8s/...`      | pass            |
| `node scripts/check-business-module-boundaries.mjs`         | pass            |

新增 k8s 租户测试：

1. cluster：同 code 跨租户共存，cluster 与 credential ref 盖租户，B 看不到/改不了/删不了 A 的 cluster，compat 只看 tenant 0。
2. namespace：同 cluster/namespace 可各租户一份 binding，跨租户 binding 不可见，`ReadableNamespaces` 不跨集群。
3. ingress/storage：快照列表按租户；跨租户删除被拒且原行保留。
4. backup：storage location 同名跨租户共存，跨租户读改删被拒，租户默认项互不覆盖。

## 第 3 组：deploy（package / template / credential / task）

| 方面       | 文件                                                                                                                           | 内容                                                                                                                                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 路由组     | `deploy.go`                                                                                                                    | 主组（64 条路由）`DataScopedGroup` → `TenantScopedBusinessGroup`；log download 子组保持既有 tenant-scoped 注册                                                                                                           |
| 读作用域   | `deploy_service.go`、`deploy_template_service.go`、`deploy_credential.go`、`dashboard_summary.go`、`task_rollback_snapshot.go` | `DeployService` 内嵌 `tenant.Scoper`；package / template / credential / task 的列表、详情、options、统计、导出、唯一性与可见性检查走 `scoped(...)`                                                                       |
| 写归属     | 同上 + `deploy_import_export.go`                                                                                               | Create 与 Import 新行用 `TenantOwnerID()`；回滚复制源任务 `TenantID`；更新/删除先用 scope 锁定本租户行                                                                                                                   |
| 派生与后台 | `target_selection.go`、`attempt_ownership.go`、`deploy_service.go`                                                             | `targetDiscoveryService` / `targetTransactionService` / `ownedService` 通过 `inheritTenant` 继承租户；`ReconcileDeployQueue` 全局调度，任务执行以任务行 `TenantID` 为准；`taskCancels`/`taskWorkers` 指针 map 惰性初始化 |
| 处理器     | `deploy_handler.go`、`log_download.go`                                                                                         | 统一 `h.svc(c)`；导入导出 helper 只依赖 `tx + scope + tenantID`，不与 service 耦合                                                                                                                                       |

子行（task host/step/event/log/attempt/lease/history/secret）没有 `tenant_id`，只经顶层 task id 访问；这是本组刻意收敛的边界，不是遗漏。

## 第 2 组：cmdb（host / group / label）

| 方面     | 文件                                                                                                           | 内容                                                                                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 路由组   | `cmdb.go`                                                                                                      | host、group、label 三个 `FuncModule.Register` 全部切到 `TenantScopedBusinessGroup`（label 由 `ProtectedGroup` 升级），`DataScope`/`PlatformScope` 与服务目录一致 |
| 读作用域 | `host/host_service.go`、`host/host_import_export.go`、`host/host_state.go`                                     | `HostService` 内嵌 `tenant.Scoper`；`hostQuery` 统一 `Scoped(...)`；`ipExists`、`loadGroupIndex`、Export/Import 加载均按租户过滤                                 |
| 读作用域 | `label/label_service.go`、`label/label_import_export.go`                                                       | `LabelService` 内嵌 `tenant.Scoper`；List/Options/Export/Update/Delete、key 唯一性与 in-use 主机/分组检查全部按租户                                              |
| 写归属   | `host/host_service.go`、`host/host_import_export.go`、`label/label_service.go`、`label/label_import_export.go` | `Create` 与 Import 新行使用 `TenantOwnerID()`；同 IP / 同 label key 在两个租户各存一份；导入更新只命中本租户已加载的行                                           |
| 处理器   | `host/host_handler.go`、`label/label_handler.go`                                                               | `h.svc(c)` 统一绑定 `tenant.FromGin(c)`；group handler 已在 `b33c551a` 完成                                                                                      |

## 验证结果

| 检查                                                                     | 结果                                          |
| ------------------------------------------------------------------------ | --------------------------------------------- |
| `go build ./...`（backend）                                              | pass                                          |
| `go test ./modules/business/cmdb/...`（真实 MySQL）                      | pass（cmdb / group / host / label 四个包）    |
| `go test ./modules/business/bizscope/... ./modules/business/service/...` | pass                                          |
| `go test ./modules/business/opsinit/... ./modules/business/`             | pass                                          |
| `go test ./modules/business/deploy -count=1`（真实 MySQL，全量 269 个）  | pass（766.1s）                                |
| `go build ./...` / `go vet ./modules/business/deploy/...`                | pass                                          |
| `node scripts/check-business-module-boundaries.mjs`                      | pass                                          |
| 新增 cmdb 租户隔离 / compat 测试                                         | pass（无 DSN 时会 skip；本轮带 DSN 实际执行） |
| T19 V4 实时 lane（multi 运行时，含 v48–v51 CMDB 用例）                   | 12/12 PASS，`accept-t19-v4-20261128-120920`   |

新测试覆盖：

1. cmdb host / label / group 落库行 `tenant_id` 等于请求租户（单测 + lane v49）。
2. 租户 B 列表与导出看不到 A 的行；同 IP / 同 label key 在 B 可再建一份。
3. 租户 B 猜 id 读/改/删 host/label/group 全部被拒，A 的行无副作用（lane v51）。
4. compat 上下文只看到自己的 `tenant_id = 0` 行，看不到 multi 租户的行（host / label / deploy 单测）。
5. deploy 两租户的 package/template/credential/task 写归属、列表/详情隔离、猜 id 读写删拒绝、同自然键跨租户共存；compat 只看到 tenant 0 的 package。

## 判定的取舍

- **为什么改路由组**：只盖 `tenant_id` 而不换组，读路径仍然没有租户上下文，隔离只在写侧成立。PLAN 第 1 步就要求同时切组并登记权限路由（fail-closed）。
- **为什么没顺手改 5–7 组**：这是同一任务里按模块拆分的后续 PR；一次做完无法独立回滚，且 filedist/cicd 有异步入口需要单独验证。
- **k8s 为什么有表的服务才内嵌 Scoper**：workload/configmap/secret/service 是 live API 代理，没有自有租户表；它们只需要把请求租户传给 cluster/namespace 授权，重复引入一个空 Scoper 只会增加噪音。
- **Velero reconciler 为什么按行重绑租户**：后台循环没有请求上下文，但每一行都有 `TenantID`；用行租户重绑 cluster service 后，损坏或错配的 cluster id 也无法跨租户访问。
- **deploy 为什么只作用域顶层实体**：子表没有 `tenant_id`，重复盖租户会制造第二套真相；通过已校验的 task id 访问子行，边界更少、查询更简单。
- **deploy worker 为什么不重新绑定租户**：队列恢复以任务行上的 `TenantID` 为权威，凭据/package 重放沿用 T04 合同；尝试把 worker 绑到任务租户会让既有全局凭据 fixture 不可见，已回退并保留 `TestAsyncRecoveryKeepsOriginatingTenant` 作为行为锚点。
- **为什么没改错误码映射**：bizscope / cmdb 的业务错误一直是 envelope `code=500` + message key，改它会动整个模块与前端约定，超出本组范围；已记为 gap。

## 证据路径

- 本文件、`commands.json`、`review.md`
- T19 实时证据：`.harness/evidence/2026-11-25-ops-residual-live-acceptance/accept-t19-v4-20261128-114325/`（第 1 组 8/8）、`accept-t19-v4-20261128-120920/`（第 1+2 组 12/12）
- 修复前 V4 失败留档：`accept-t19-v4-20261128-112754/`
