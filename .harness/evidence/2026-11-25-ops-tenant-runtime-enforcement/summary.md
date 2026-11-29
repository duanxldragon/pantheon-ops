# 业务模块租户运行时强制（T14 phase 2 第 1–5、7 组）

Task: `2026-11-25-ops-tenant-runtime-enforcement` · Status: completed（第 1–5、7 组完成并验证；第 6 组真实 ArgoCD provider 转 T19，独立评审显式 gap）
基线：`bcc242dd`（第 1–4 组）· 验证时间：2026-11-28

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

## 第 5 组：filedist（存储 / 文件 / 分发任务）

| 方面     | 改动                                                                                                                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 路由组   | `module.go` 的 `/filedist` 与 `/business/filedist` 都改挂 `TenantScopedBusinessGroup`（`DataScope` + `PlatformScope`，fail-closed），provider 缺失时启动 panic                                |
| 权限路由 | 新增 `permission_routes.go`：22 条 canonical 路由映射到页面已声明的 `business:filedist:list/create/update/delete`；`permission_routes_test.go` 双向覆盖（挂载路由必须有绑定、绑定必须有路由） |
| 菜单种子 | `seed.go` 为 4 个键补 F 菜单（挂在页面菜单下）并授予全局 admin，补 zh-CN/en-US 标题；`seed_test.go` 验证幂等与授权                                                                            |
| 测试     | `module_test.go` 用密封 provider + 桩 Redis 验证未认证 401；既有 `tenant_isolation_test.go` 继续覆盖双租户真实库                                                                              |
| 别名     | legacy `/api/v1/filedist` 无法登记（registry 只接受 `/api/v1/business/<domain>`），保持 admin-only，与 observability 别名一致                                                                 |

验证：`go test ./modules/business/filedist/... -count=1`（真实 MySQL）全量通过，含双租户写归属、跨租户读删拒绝、同名存储跨租户共存、路由 401、权限覆盖钉子、种子幂等、000039 重放与租户索引检查。

## 第 7 组：observability（告警规则 / 告警记录 / 通知渠道 / 监控目标）

| 方面     | 改动                                                                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 路由组   | `observability.go` 的 alert-rules、alert-events、notification-channels、targets 从 `DataScopedGroup` 全量切到 `TenantScopedBusinessGroup`；旧组注册删除，canonical 与别名同挂                                                        |
| 服务     | `AlertRuleService`、`NotificationService` 增加 `tenantID/tenantBound` + `WithTenantContext`，规则/事件/渠道的列表、详情、更新、删除、渠道校验、事件记录与通知日志全部带租户条件，写入盖 `tenant_id`                                  |
| 处理器   | `h.alertRules(c)` / `h.notifications(c)` 统一绑定请求租户；`/targets` 三个 handler 由 `tenantTargetDB` 绑定，未解析租户直接 fail-closed                                                                                              |
| 评估器   | `alert_evaluator.go` 按规则行的 `TenantID` 绑定 datasource/rule/notification 服务，不再跳过 `TenantID != 0` 的数据源；跨租户引用数据源的规则不启动；后台用 admin data-scope（无请求 scope），租户边界由服务自身 `tenant_id` 条件保证 |
| 权限路由 | 20 条新路由登记到既有 `business:observability:*` 键（alert_rule:_、alert_record:view、notification:update、metric_source:_）；`permission_routes_test.go` 双向覆盖                                                                   |
| 菜单种子 | 新增 `alert_record:view` 的 F 菜单（挂告警中心下）与中英标题，授予全局 admin；渠道读写沿用 `notification:update`，与前端 `canManageChannels` 一致                                                                                    |

验证：`go test ./modules/business/observability/ -count=1`（真实 MySQL + 隔离 Redis 26316）43.3s 全量通过，含新增双租户隔离、评估器租户绑定、权限覆盖钉子与种子幂等；`go build ./...`、`go vet`、`gofmt -l`、overlay/boundary/method-consumption 检查全部通过。

## 验证结果

| 检查                                                                     | 结果                                            |
| ------------------------------------------------------------------------ | ----------------------------------------------- |
| `go build ./...`（backend）                                              | pass                                            |
| `go test ./modules/business/cmdb/...`（真实 MySQL）                      | pass（cmdb / group / host / label 四个包）      |
| `go test ./modules/business/bizscope/... ./modules/business/service/...` | pass                                            |
| `go test ./modules/business/opsinit/... ./modules/business/`             | pass                                            |
| `go test ./modules/business/deploy -count=1`（真实 MySQL，全量 269 个）  | pass（766.1s）                                  |
| `go build ./...` / `go vet ./modules/business/deploy/...`                | pass                                            |
| `node scripts/check-business-module-boundaries.mjs`                      | pass                                            |
| 新增 cmdb 租户隔离 / compat 测试                                         | pass（无 DSN 时会 skip；本轮带 DSN 实际执行）   |
| T19 V4 实时 lane（multi 运行时，含 v48–v51 CMDB 用例）                   | 12/12 PASS，`accept-t19-v4-20261128-120920`     |
| `go test ./modules/business/filedist/...`（真实 MySQL，全量）            | pass（11.0s，含双租户隔离/路由/权限/种子/迁移） |
| `go test ./cmd/server -run TestBusinessStartupProviderAndCaptureOrder`   | pass                                            |
| `go test ./modules/business/observability/...`（隔离 Redis 26316）       | pass（43.3s，含第 7 组租户/权限/种子测试）      |
| 新增 observability 双租户 / 评估器 / 权限覆盖测试                        | pass                                            |
| `node scripts/business-overlay/check-business-overlay.mjs`               | pass（53 条声明路径）                           |
| `node ../pantheon-harness/scripts/harness/check-method-consumption.mjs`  | pass（1.5.0，7 policies）                       |

新测试覆盖：

1. cmdb host / label / group 落库行 `tenant_id` 等于请求租户（单测 + lane v49）。
2. 租户 B 列表与导出看不到 A 的行；同 IP / 同 label key 在 B 可再建一份。
3. 租户 B 猜 id 读/改/删 host/label/group 全部被拒，A 的行无副作用（lane v51）。
4. compat 上下文只看到自己的 `tenant_id = 0` 行，看不到 multi 租户的行（host / label / deploy 单测）。
5. deploy 两租户的 package/template/credential/task 写归属、列表/详情隔离、猜 id 读写删拒绝、同自然键跨租户共存；compat 只看到 tenant 0 的 package。

## 判定的取舍

- **为什么改路由组**：只盖 `tenant_id` 而不换组，读路径仍然没有租户上下文，隔离只在写侧成立。PLAN 第 1 步就要求同时切组并登记权限路由（fail-closed）。
- **为什么按模块分组而不是一次做完**：同一任务里按模块拆分，出问题可独立回滚；filedist/cicd/observability 都有异步入口需要单独验证。第 5、7 组已按此原则落地，第 6 组因缺真实 ArgoCD provider 留待 T19。
- **k8s 为什么有表的服务才内嵌 Scoper**：workload/configmap/secret/service 是 live API 代理，没有自有租户表；它们只需要把请求租户传给 cluster/namespace 授权，重复引入一个空 Scoper 只会增加噪音。
- **Velero reconciler 为什么按行重绑租户**：后台循环没有请求上下文，但每一行都有 `TenantID`；用行租户重绑 cluster service 后，损坏或错配的 cluster id 也无法跨租户访问。
- **deploy 为什么只作用域顶层实体**：子表没有 `tenant_id`，重复盖租户会制造第二套真相；通过已校验的 task id 访问子行，边界更少、查询更简单。
- **deploy worker 为什么不重新绑定租户**：队列恢复以任务行上的 `TenantID` 为权威，凭据/package 重放沿用 T04 合同；尝试把 worker 绑到任务租户会让既有全局凭据 fixture 不可见，已回退并保留 `TestAsyncRecoveryKeepsOriginatingTenant` 作为行为锚点。
- **为什么没改错误码映射**：bizscope / cmdb 的业务错误一直是 envelope `code=500` + message key，改它会动整个模块与前端约定，超出本组范围；已记为 gap。
- **为什么 filedist 要补 F 菜单**：只登记权限路由而不登记菜单，非管理员角色拿不到可分配的键，切组后只会得到 403；种子挂在页面菜单下并授全局 admin，与其他业务模块一致。
- **为什么 alias 不登记**：`permissionroutes` 只接受 `/api/v1/business/<domain>`，前端已走 business 前缀；强行绕过 registry 会制造第二套权限来源，保持 admin-only 更安全。
- **为什么评估器用 admin data-scope**：后台 ticker 没有用户请求，data-scope 无从谈起；真正需要的是“这条规则的数据源属于哪个租户”，已由按行绑定的服务 `tenant_id` 条件保证，再套用户 scope 只会让后台定时任务随机失明。
- **为什么渠道不新增 `notification:view/delete` 键**：前端只按 `notification:update` 控制渠道管理区，新增键需要同步菜单/种子/前端并扩大权限面；沿用已有键覆盖全部渠道路由，行为不变且可被授权。

## 证据路径

- 本文件、`commands.json`、`review.md`
- T19 实时证据：`.harness/evidence/2026-11-25-ops-residual-live-acceptance/accept-t19-v4-20261128-114325/`（第 1 组 8/8）、`accept-t19-v4-20261128-120920/`（第 1+2 组 12/12）
- 修复前 V4 失败留档：`accept-t19-v4-20261128-112754/`
