# bizscope 租户运行时强制（T14 phase 2 第 1 组）

Task: `2026-11-25-ops-tenant-runtime-enforcement` · Status: in-progress（第 1 组完成，第 2–7 组开放）
基线：`7054bc63` · 验证时间：2026-11-28

## 边界

- 只改 `backend/modules/business/bizscope/**`，复用 `pkg/tenant` 既有 `Scoper`/`WithTenantScope`/`OwnerTenantID` 与 `contracts.TenantScopedBusinessGroup`；未新增抽象、未改 `modules/system/**`、未改 `foundation-release.lock.json`。
- 数据库为 `pkg/testmysql` 生成的一次性 schema（本地 MySQL），不是开发库。

## 修改点

| 方面     | 文件                                                                         | 内容                                                                                                                                                                                                                             |
| -------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 路由组   | `module.go`                                                                  | `DataScopedGroup` → `TenantScopedBusinessGroup`（fail-closed），并注册权限路由                                                                                                                                                   |
| 权限路由 | `permission_routes.go`（新增）                                               | 19 条路由全部登记：scope 的 list/view/create/update/delete/export/import + environment 的 view/create/update/delete                                                                                                              |
| 读作用域 | `bizscope_service.go`、`environment_service.go`、`bizscope_import_export.go` | `Service` 内嵌 `tenant.Scoper`；`WithTenantContext` 浅拷贝；List/Get/Options/GetActive/VisibleIDs/ListActive/ResolveActiveByCodes/Update/Delete/codeExists/Export/Import/Environment 全部加 `Scoped(...)` 或 `Scopes(s.Scope())` |
| 写归属   | 同上                                                                         | `Create`、Import 的插入行、`CreateEnvironment` 用 `TenantOwnerID()`，不读请求体                                                                                                                                                  |
| 处理器   | `bizscope_handler.go`                                                        | `h.svc(c)` 统一绑定请求租户；`environment_handler.go` 同步                                                                                                                                                                       |

## 验证结果

| 检查                                                    | 结果                                                      |
| ------------------------------------------------------- | --------------------------------------------------------- |
| `go build ./...`（backend）                             | pass                                                      |
| `go test ./modules/business/bizscope/...`（真实 MySQL） | pass（6.5s）                                              |
| `go test ./modules/business/service/...`（真实 MySQL）  | pass（32.9s）                                             |
| `go test ./pkg/contracts/... ./modules/business/`       | pass                                                      |
| 新增 `TestBizScopeTenantCannotReadOrWriteAnotherTenant` | pass（无 DSN 时该测试会 skip，本轮的运行带 DSN，未 skip） |
| T19 V4 实时 lane（multi 运行时）                        | 8/8 PASS，`accept-t19-v4-20261128-114325`                 |

新测试覆盖：

1. tenant A 建的行 `tenant_id = 101`（不是 0）。
2. tenant B 列表为 0 行；按 id 读/改/删全部被拒；A 的行名称未被改动。
3. 同一 code 在 tenant B 可以再建（自然唯一键是 tenant-first）。
4. compat 上下文只看到自己的 `tenant_id = 0` 行，看不到 tenant A 的行；tenant A 也看不到 compat 行。

## 判定的取舍

- **为什么改路由组**：只盖 `tenant_id` 而不换组，读路径仍然没有租户上下文，隔离只在写侧成立。PLAN 第 1 步就要求同时切组并登记权限路由（fail-closed）。
- **为什么没顺手改 2–7 组**：这是同一任务里按模块拆分的后续 PR；一次做完无法独立回滚，且 deploy/k8s 有异步入口需要单独验证。
- **为什么没改错误码映射**：bizscope 的业务错误一直是 envelope `code=500` + message key（含 `notFound`、`codeExists`），改它会动整个模块与前端约定，超出本组范围；已记为 gap。

## 证据路径

- 本文件、`commands.json`、`review.md`
- T19 实时证据：`.harness/evidence/2026-11-25-ops-residual-live-acceptance/accept-t19-v4-20261128-114325/`
