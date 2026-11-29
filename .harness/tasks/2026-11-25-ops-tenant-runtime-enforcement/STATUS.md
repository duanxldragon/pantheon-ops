# Tenant runtime enforcement for business modules（T14 phase 2，按模块拆分）

- Status: completed（第 1–5、7 组已落地并验证；第 6 组真实 ArgoCD provider 核对转 T19；独立评审显式 gap）
- Updated: 2026-11-28
- Owner: business 域负责人
- Priority: P1
- Activation: core
- Dependencies: `2026-11-20-ops-extension-and-async-tenant-isolation`（completed）

## 第 4 组：k8s（cluster / namespace / workload / configmap / secret / service / release / helm / ingress / storage / velero / install）

k8s 的主路由组（10 个 handler）、backup 子组与 install 组全部切到 `TenantScopedBusinessGroup`；install 保持原路径 `/api/v1/install`，未登记权限路由时仍是 admin-only。租户边界按“有表的根实体作用域 + 无表的组合服务透传”推进：

| 子模块                                  | 改动                                                                                                                                                                                                                                                                 |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| cluster                                 | `ClusterService` 内嵌 `tenant.Scoper`；列表/详情/锁行/凭据引用/`codeExists`/凭据元数据全部按租户；Create 给 cluster 与 credential ref 盖 `TenantOwnerID()`，同 code 可跨租户各存一份                                                                                 |
| namespace                               | `NamespaceService` 内嵌 `Scoper`；binding 的查询/锁/写/删与 `ReadableNamespaces` 按租户；Create 新 binding 盖租户；`WithTenantContext` 同时重绑其 cluster service                                                                                                    |
| workload / configmap / secret / service | 没有自有租户表；`WithTenantContext` 只重绑 cluster + namespace 服务，handler 统一走 `service(c)`，因此集群/命名空间校验继承请求租户                                                                                                                                  |
| release / helm / install                | 既有租户实现补齐：release 的 `WithTenantContext` 重绑 cluster/namespace；helm 已有 scoped 查询与写入盖租户；install 改挂租户组，创建时的 host 校验按租户过滤                                                                                                         |
| ingress / storage                       | 快照表查询/替换/删除按租户；Sync 生成的行盖 `TenantOwnerID()`；`StorageService` 的 PV/PVC/StorageClass 替换与删除均带租户条件；跨租户删除返回 not_found                                                                                                              |
| velero backup                           | `BackupService` 内嵌 `Scoper`；storage location / backup / schedule / restore 的列表、详情、更新、删除、默认项清理全部按租户，Create 盖租户；storage location 跨租户更新/删除返回 not_found；后台 reconciler 按每一行的 `TenantID` 重绑 cluster service 后再访问集群 |

验证（真实 MySQL、一次性 schema）：

- 新增 `TestClusterTenantIsolation`、`TestNamespaceBindingTenantIsolation`、`TestIngressSnapshotTenantIsolation`、`TestStorageSnapshotTenantIsolation`、`TestStorageLocationTenantIsolation`，覆盖写归属、列表/详情隔离、猜 id 读写删拒绝、同自然键跨租户共存与 compat。
- `release` 的既有双租户测试改为每个租户各自持有 cluster；`helm` / `install` 既有租户测试保持通过。
- `go test ./modules/business/k8s/... -count=1` 13 个包全过；`./modules/business` 与 `./modules/business/opsinit` 通过；`go build ./...`、`go vet ./modules/business/k8s/...`、`gofmt -l` 为空；`check-business-module-boundaries` 通过。

## 第 3 组：deploy（package / template / credential / task）

deploy 的 64 条路由（含 log download）全部挂到 `TenantScopedBusinessGroup`，权限路由沿用既有登记。租户边界只落在四类顶层实体上，子行通过已校验的顶层任务访问：

| 方面       | 内容                                                                                                                                                                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 路由组     | `deploy.go` 主组 `DataScopedGroup` → `TenantScopedBusinessGroup`（fail-closed，`DataScope` + `PlatformScope`）；log download 子组保持独立的 tenant-scoped 注册                                                                                                               |
| 读作用域   | `DeployService` 内嵌 `tenant.Scoper`；package / template / credential / task 的列表、详情、options、统计、导出、导入索引、模板与 package 名唯一性、凭据可见性、任务可见性全部经 `scoped(...)`                                                                                |
| 写归属     | `CreatePackage` / `CreateTemplate` / `CreateCredential` / `CreateTask` / 导入新行用 `TenantOwnerID()`；回滚复制源任务的 `TenantID`；更新/删除先用 tenant scope 锁定本租户行                                                                                                  |
| 处理器     | `DeployHandler` 统一 `h.svc(c)` 绑定请求租户；导入导出 helper 只接收 `tx + scope + tenantID`，不依赖 `*DeployService`，降低与租户上下文的耦合                                                                                                                                |
| 派生服务   | `targetDiscoveryService` / `targetTransactionService` / `ownedService` 通过 `inheritTenant` 继承租户；worker 继续使用独立 map，不复制 `sync.Map`                                                                                                                             |
| 子行与后台 | task host / step / event / log / attempt / lease / history / secret 无 `tenant_id`，统一经已校验的顶层 task id 访问，不重复盖租户；`ReconcileDeployQueue` 仍全局调度，恢复时以任务行上的 `TenantID` 为准（T04 既有恢复合同，`TestAsyncRecoveryKeepsOriginatingTenant` 覆盖） |

验证（真实 MySQL、一次性 schema）：

- 新增 `TestDeployTenantIsolationAcrossPackagesTemplatesCredentialsAndTasks`：两租户各自建 package/template/credential/task 并落 `tenant_id`；列表/详情隔离；猜 id 读改删被拒且 A 行无副作用；同名/同版本可跨租户各存一份。
- 新增 `TestDeployCompatModeKeepsTenantZeroPopulation`：compat 只看到 `tenant_id = 0` 的 package，看不到 multi 租户行。
- `go test ./modules/business/deploy -count=1` 全量 269 个测试通过（766.1s）；`go build ./...`、`go vet ./modules/business/deploy/...`、改动文件 `gofmt -l` 为空。
- 修复测试暴露的零值 `&DeployService{}` panic：`taskCancels` / `taskWorkers` 指针 map 增加惰性初始化，生产路径仍由 `NewDeployService` 预填。

## 第 2 组：cmdb（host / group / label）

`host`、`group`、`label` 三个子模块现在都在 `TenantScopedBusinessGroup` 上，读作用域与写归属一致：

| 子模块 | 路由组                                                | 读作用域                                                                                                                                                       | 写归属                                                                     |
| ------ | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| host   | `DataScopedGroup` → `TenantScopedBusinessGroup`       | `HostService` 内嵌 `tenant.Scoper`；List/Get/Update/Delete/Collect/Status/State/Export/Import 走 `hostQuery` 作用域，`ipExists`、`loadGroupIndex` 也按租户过滤 | `Create` / Import 新行用 `TenantOwnerID()`；导入更新只命中本租户已加载的行 |
| group  | 同上（服务层 tenant 支持来自 `b33c551a`，本轮只切组） | 既有 `tenantScoped` 保持                                                                                                                                       | 既有 `TenantID: tenant.OwnerTenantID` 保持                                 |
| label  | `ProtectedGroup` → `TenantScopedBusinessGroup`        | `LabelService` 内嵌 `tenant.Scoper`；List/Options/Export/Update/Delete/Import 与 in-use 主机/分组检查全部按租户过滤                                            | `Create` / Import 新行用 `TenantOwnerID()`；同 key 可跨租户各存一份        |

处理器统一走 `h.svc(c)`，请求租户由 `tenant.FromGin` 绑定，无法绕过到未绑定实例。

验证（真实 MySQL、一次性 schema）：

- 新增 `TestHostTenantIsolationAcrossListGetUpdateDeleteExportAndImport`、`TestHostCompatModeKeepsTenantZeroPopulation`；
- 新增 `TestLabelSchemaTenantIsolationAcrossListGetUpdateDeleteExportAndImport`、`TestLabelSchemaCompatModeKeepsTenantZeroPopulation`；
- `go test ./modules/business/cmdb/...` 全过；同 IP / 同 label key 在两个租户各存一份，跨租户 list/export 不泄漏，猜 id 读改删被拒且原行无副作用，compat 仍钉 `tenant_id=0`。
- T19 V4 实时 lane 扩展了 v48–v51 三个 CMDB 用例（A 建 host/label/group、落库 `tenant_id`、B 列表/导出隔离与猜 id），12/12 PASS：`accept-t19-v4-20261128-120920/`。

## 第 1 组：service + bizscope

`service` 早前已按 PLAN 的模式切换；本轮把同组的 bizscope 补齐，这是 `service` 通过 `BizScopeReader` 依赖的父实体。

实现（复用 `pkg/tenant` 既有能力，没有新增抽象）：

| 方面     | 改动                                                                                                                                                 |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 路由组   | `DataScopedGroup` → `TenantScopedBusinessGroup`（fail-closed，`DB`/`RDB`/`DataScope`/`PlatformScope`）                                               |
| 权限路由 | 新增 `permission_routes.go`，19 条路由全部登记，含环境子路由的独立权限键                                                                             |
| 读作用域 | `Service` 内嵌 `tenant.Scoper`，`WithTenantContext` 返回浅拷贝；List/Get/Options/Export/Import/Environment 全走 `Scoped(...)` 或 `Scopes(s.Scope())` |
| 写归属   | `Create`、`Import`、`CreateEnvironment` 用 `TenantOwnerID()` 盖 `tenant_id`，不取请求体                                                              |
| 处理器   | 统一 `h.svc(c)` 绑定请求租户，避免绕过                                                                                                               |
| 兼容模式 | compat 作用域钉 `tenant_id = 0`，行为不变（有测试证明）                                                                                              |

验证：`go test ./modules/business/bizscope/...` 与 `./modules/business/service/...` 在真实 MySQL（`PANTHEON_TEST_DSN`）上通过；`TestBizScopeTenantCannotReadOrWriteAnotherTenant` 覆盖 B 读不到/改不了/删不了 A 的行、A 的行无副作用、同 code 可跨租户复用、compat 只看 tenant 0。实时端到端由 T19 的 V4 lane 复验（`accept-t19-v4-20261128-114325`，8/8 PASS；扩展 cmdb 后 12/12）。

证据：[summary](../../evidence/2026-11-25-ops-tenant-runtime-enforcement/summary.md) · [commands.json](../../evidence/2026-11-25-ops-tenant-runtime-enforcement/commands.json) · [review.md](../../evidence/2026-11-25-ops-tenant-runtime-enforcement/review.md)

## 第 5 组：filedist（存储 / 文件 / 分发任务）

- 路由：`module.go` 的 `/filedist` 与 `/business/filedist` 都改挂 `TenantScopedBusinessGroup`（`DataScope` + `PlatformScope`，fail-closed）。
- 权限：新增 `permission_routes.go`，22 条 canonical 路由映射到页面已声明的 `business:filedist:list/create/update/delete`；`permission_routes_test.go` 双向覆盖。legacy `/api/v1/filedist` 无法登记，保持 admin-only（与 observability 别名一致）。
- 种子：`seed.go` 为 4 个键补 F 菜单并授予全局 admin，补中英标题；`seed_test.go` 验证幂等。
- 验证：`go test ./modules/business/filedist/... -count=1`（真实 MySQL）全量通过：双租户写归属/读删拒绝/同名存储共存、两前缀未认证 401、权限覆盖钉子、种子幂等、000039 重放、租户索引检查；`go build ./...`、`go vet`、overlay 与 module boundary 检查、`TestBusinessStartupProviderAndCaptureOrder` 均通过。

## 第 7 组：observability（告警规则 / 告警记录 / 通知渠道 / 监控目标）

- 路由：alert-rules、alert-events、notification-channels、targets 全部从 `DataScopedGroup` 切到 `TenantScopedBusinessGroup`（canonical 与别名同挂）；旧组注册已删除。
- 服务：`AlertRuleService` / `NotificationService` 增加 `tenantID/tenantBound` + `WithTenantContext`，所有读写带租户条件并在写入盖 `tenant_id`；handler 统一 `h.alertRules(c)` / `h.notifications(c)` 绑定请求租户。
- 评估器：按规则行的 `TenantID` 绑定 datasource/rule/notification 三个服务，不再跳过 `TenantID != 0` 的数据源；跨租户引用数据源的规则不会启动。后台 ticker 无请求 data-scope，用 admin scope，租户边界由服务的 `tenant_id` 条件保证。
- 权限：20 条新路由登记到已有的 `business:observability:*` 键；`permission_routes_test.go` 做双向覆盖。`alert_record:view` 补 F 菜单与中英标题并授全局 admin。
- 验证：`go test ./modules/business/observability/ -count=1`（真实 MySQL + 隔离 Redis 26316）43.3s 全量通过，含新增 `TestObservabilityTenantIsolationAcrossRulesChannelsAndEvents`、`TestAlertEvaluatorBindsRulesToTheirTenant`、`TestObservabilityPermissionRoutesCoverAlertNotificationAndTargets`；`go build ./...`、`go vet`、`gofmt -l`、overlay/boundary/method-consumption 均通过。

## 仍开放（PLAN 第 6 组）

| #   | 模块        | 现状                                                                              | 备注                                        |
| --- | ----------- | --------------------------------------------------------------------------------- | ------------------------------------------- |
| 6   | cicd/argocd | 路由已是 `TenantScopedBusinessGroup`（#233），handler/service/reconciler 按行重绑 | 真实 ArgoCD provider 与后台对账首入口 → T19 |

2026-11-28 复核：第 7 组已完成（见上节）。第 6 组的 webhook 持久防重放与 `remote_uid`/`remote_generation` 在 `91a52571`（未合入），仍需真实 provider 才能验证后台对账首入口。

## Next Atomic Action

第 6 组只剩真实 ArgoCD provider 的 T19 实时核对；T14 在 T19 就绪前转入独立评审与收口，不再有本地可做的实现项。

## Known Gaps

- 第 6 组（cicd/argocd）仍缺真实 ArgoCD provider 的后台对账核对；第 5、7 组已切组并验证。
- observability 的 dashboard summary 仍是 compat-only、只读 `tenant_id=0`；multi 租户仪表盘聚合未做。
- observability 的 legacy `/api/v1/observability` 别名已切租户组但无法登记权限路由，保持 admin-only；前端走 business 前缀。
- filedist 的 legacy `/api/v1/filedist` 别名未登记权限路由，保持 admin-only；前端走 `/api/v1/business/filedist`，受限角色不能用别名。
- 第 5 组只切了 filedist 的路由、权限与种子；异步传输引擎循环未在本组重新验证租户处理。
- k8s 的 workload/configmap/secret/service 没有自有表，隔离依赖 cluster + namespace 绑定；它们本身不写 `tenant_id`。
- k8s install 的两条路由未登记权限键，切组后仍只有 admin 可达；需要产品确认是否补权限路由。
- Velero drill（`biz_velero_drill`）目前没有路由，`DrillService` 也未接租户作用域；启用前必须补。
- rbac 的 namespace allow-list 仍按 cluster_id+namespace 查询；cluster_id 已在同一请求里被租户化的 cluster service 校验，未额外加 tenant 条件。
- deploy 的子表（task host/step/event/log/attempt/lease/history/secret）没有 `tenant_id`，只通过已校验的顶层任务访问；单独按子表 id 查询的 SQL 必须在拿到父任务后使用。
- deploy 队列恢复使用未绑定租户的服务按任务 id 重放（凭据/package 以任务行定义为准，T04 合同）；若未来要求“后台按租户再校验凭据归属”，需在该入口显式加规则，而不是依赖请求作用域。
- deploy 的导入导出 helper 已与 service 解耦，但 CSV 的 upsert 仍以 name/version 在租户内定位；跨租户同名是预期行为，不是冲突。
- cmdb 的 `bizScopeReader` 仍是未绑定租户的 capability 实例（与 bizscope 包相同的跨模块读取 gap）；host 只在本租户数据上校验，跨租户引用业务域仍可能通过 capability 解析。
- label 的 in-use 检查会按租户加载全部主机/分组（数据量小可接受）；未改分页。
- bizscope 的业务错误统一回 envelope `code=500` + 具体 message key（既有模块约定），跨租户猜 id 因而是 `500 business.bizscope.notFound` 而不是 404；未在本包改变全局错误映射。cmdb 同样沿用模块既有 `common.FailWithError(c, CodeError, ...)`。
- 跨模块能力读取（如 service 通过 `BizScopeReader` 读 bizscope）目前用 background context 的未绑定实例，租户边界由调用方模块自己的 scope 保证，未在本包改造。

## Closeout（2026-11-28）

本包以 completed 收口，不是“全部验证通过”的声明：

- 第 1–5、7 组各有真实 MySQL 双租户测试、路由/权限回归与（第 1–2 组）T19 V4 lane 的 12/12 实时证据。
- 第 6 组 cicd/argocd 的路由自 #233 起已 tenant-scoped；仅剩真实 ArgoCD provider 的后台对账首入口，T19 环境 gap 承接，无法在本机验证。
- 独立高风险复核未取得（Codex 额度耗尽，仅执行者自审），按合同登记为显式 review gap。
- 其余设计/边界 gap 见 review.md 的 open findings 与 Known Gaps，未在本轮扩大修改面。
