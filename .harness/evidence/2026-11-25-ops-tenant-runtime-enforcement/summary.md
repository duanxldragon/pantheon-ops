# 业务模块租户运行时强制（T14 phase 2 第 1–2 组）

Task: `2026-11-25-ops-tenant-runtime-enforcement` · Status: in-progress（第 1 组 bizscope、第 2 组 cmdb 完成，第 3–7 组开放）
基线：`663ec005`（第 1 组）+ 本轮工作区（第 2 组）· 验证时间：2026-11-28

## 边界

- 只改 `backend/modules/business/{bizscope,cmdb}/**`，复用 `pkg/tenant` 既有 `Scoper`/`WithTenantScope`/`OwnerTenantID` 与 `contracts.TenantScopedBusinessGroup`；未新增抽象、未改 `modules/system/**`、未改 `foundation-release.lock.json`。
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
| `node scripts/check-business-module-boundaries.mjs`                      | pass                                          |
| 新增 cmdb 租户隔离 / compat 测试                                         | pass（无 DSN 时会 skip；本轮带 DSN 实际执行） |
| T19 V4 实时 lane（multi 运行时，含 v48–v51 CMDB 用例）                   | 12/12 PASS，`accept-t19-v4-20261128-120920`   |

新测试覆盖：

1. cmdb host / label / group 落库行 `tenant_id` 等于请求租户（单测 + lane v49）。
2. 租户 B 列表与导出看不到 A 的行；同 IP / 同 label key 在 B 可再建一份。
3. 租户 B 猜 id 读/改/删 host/label/group 全部被拒，A 的行无副作用（lane v51）。
4. compat 上下文只看到自己的 `tenant_id = 0` 行，看不到 multi 租户的行（host / label 单测）。

## 判定的取舍

- **为什么改路由组**：只盖 `tenant_id` 而不换组，读路径仍然没有租户上下文，隔离只在写侧成立。PLAN 第 1 步就要求同时切组并登记权限路由（fail-closed）。
- **为什么没顺手改 3–7 组**：这是同一任务里按模块拆分的后续 PR；一次做完无法独立回滚，且 deploy/k8s 有异步入口需要单独验证。
- **为什么没改错误码映射**：bizscope / cmdb 的业务错误一直是 envelope `code=500` + message key，改它会动整个模块与前端约定，超出本组范围；已记为 gap。

## 证据路径

- 本文件、`commands.json`、`review.md`
- T19 实时证据：`.harness/evidence/2026-11-25-ops-residual-live-acceptance/accept-t19-v4-20261128-114325/`（第 1 组 8/8）、`accept-t19-v4-20261128-120920/`（第 1+2 组 12/12）
- 修复前 V4 失败留档：`accept-t19-v4-20261128-112754/`
