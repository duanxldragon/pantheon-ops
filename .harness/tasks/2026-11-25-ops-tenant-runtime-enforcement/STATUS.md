# Tenant runtime enforcement for business modules（T14 phase 2，按模块拆分）

- Status: in-progress（PLAN 第 1 组 `service + bizscope`、第 2 组 `cmdb`、第 3 组 `deploy` 已落地；第 4–7 组仍开放）
- Updated: 2026-11-28
- Owner: business 域负责人
- Priority: P1
- Activation: core
- Dependencies: `2026-11-20-ops-extension-and-async-tenant-isolation`（completed）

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

## 仍开放（PLAN 第 4–7 组）

| #   | 模块                               | 现状                                | 备注                                        |
| --- | ---------------------------------- | ----------------------------------- | ------------------------------------------- |
| 4   | k8s（含 backup）                   | 4 处仍 `DataScopedGroup`            | 71 条路由，权限路由已全覆盖                 |
| 5   | filedist                           | 2 处仍 `DataScopedGroup`            | 异步传输引擎，需随能力开关                  |
| 6   | cicd/argocd                        | 1 处仍 `DataScopedGroup`            | 对账 reconcile 是后台入口                   |
| 7   | observability alerts/notifications | 4 处 + handler 仍 `DataScopedGroup` | 告警评估器当前跳过 `TenantID != 0` 的数据源 |

## Next Atomic Action

按 PLAN 顺序做第 4 组 k8s（含 backup）：4 处 `DataScopedGroup` 切 `TenantScopedBusinessGroup`，绑定顶层实体 scope/owner，并为 sync/backup reconciler 保留任务行上的租户身份；两租户真实库测试后重跑对应 lane。

## Known Gaps

- 第 4–7 组未做，multi 模式下这些模块的行仍可能是 `tenant_id=0`。
- deploy 的子表（task host/step/event/log/attempt/lease/history/secret）没有 `tenant_id`，只通过已校验的顶层任务访问；单独按子表 id 查询的 SQL 必须在拿到父任务后使用。
- deploy 队列恢复使用未绑定租户的服务按任务 id 重放（凭据/package 以任务行定义为准，T04 合同）；若未来要求“后台按租户再校验凭据归属”，需在该入口显式加规则，而不是依赖请求作用域。
- deploy 的导入导出 helper 已与 service 解耦，但 CSV 的 upsert 仍以 name/version 在租户内定位；跨租户同名是预期行为，不是冲突。
- cmdb 的 `bizScopeReader` 仍是未绑定租户的 capability 实例（与 bizscope 包相同的跨模块读取 gap）；host 只在本租户数据上校验，跨租户引用业务域仍可能通过 capability 解析。
- label 的 in-use 检查会按租户加载全部主机/分组（数据量小可接受）；未改分页。
- bizscope 的业务错误统一回 envelope `code=500` + 具体 message key（既有模块约定），跨租户猜 id 因而是 `500 business.bizscope.notFound` 而不是 404；未在本包改变全局错误映射。cmdb 同样沿用模块既有 `common.FailWithError(c, CodeError, ...)`。
- 跨模块能力读取（如 service 通过 `BizScopeReader` 读 bizscope）目前用 background context 的未绑定实例，租户边界由调用方模块自己的 scope 保证，未在本包改造。
