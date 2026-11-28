# Tenant runtime enforcement for business modules（T14 phase 2，按模块拆分）

- Status: in-progress（PLAN 第 1 组 `service + bizscope`、第 2 组 `cmdb` 已落地；第 3–7 组仍开放）
- Updated: 2026-11-28
- Owner: business 域负责人
- Priority: P1
- Activation: core
- Dependencies: `2026-11-20-ops-extension-and-async-tenant-isolation`（completed）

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

## 仍开放（PLAN 第 3–7 组）

| #   | 模块                               | 现状                                | 备注                                        |
| --- | ---------------------------------- | ----------------------------------- | ------------------------------------------- |
| 3   | deploy                             | 1 处仍 `DataScopedGroup`            | 64 条路由；异步任务/队列恢复需带租户身份    |
| 4   | k8s（含 backup）                   | 4 处仍 `DataScopedGroup`            | 71 条路由，权限路由已全覆盖                 |
| 5   | filedist                           | 2 处仍 `DataScopedGroup`            | 异步传输引擎，需随能力开关                  |
| 6   | cicd/argocd                        | 1 处仍 `DataScopedGroup`            | 对账 reconcile 是后台入口                   |
| 7   | observability alerts/notifications | 4 处 + handler 仍 `DataScopedGroup` | 告警评估器当前跳过 `TenantID != 0` 的数据源 |

## Next Atomic Action

按 PLAN 顺序做第 3 组 deploy：切换路由组 + 绑定 scope/owner + 把租户身份带进 worker/队列恢复，两租户真实库测试后重跑 T19 对应 lane。

## Known Gaps

- 第 3–7 组未做，multi 模式下这些模块的行仍可能是 `tenant_id=0`。
- cmdb 的 `bizScopeReader` 仍是未绑定租户的 capability 实例（与 bizscope 包相同的跨模块读取 gap）；host 只在本租户数据上校验，跨租户引用业务域仍可能通过 capability 解析。
- label 的 in-use 检查会按租户加载全部主机/分组（数据量小可接受）；未改分页。
- bizscope 的业务错误统一回 envelope `code=500` + 具体 message key（既有模块约定），跨租户猜 id 因而是 `500 business.bizscope.notFound` 而不是 404；未在本包改变全局错误映射。cmdb 同样沿用模块既有 `common.FailWithError(c, CodeError, ...)`。
- 跨模块能力读取（如 service 通过 `BizScopeReader` 读 bizscope）目前用 background context 的未绑定实例，租户边界由调用方模块自己的 scope 保证，未在本包改造。
