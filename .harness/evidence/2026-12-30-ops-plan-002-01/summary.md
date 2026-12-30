# 002-01 项目环境授权读取收口总结

## 交付内容

- 在 Ops capability 契约层 `backend/modules/business/capability/capability.go` 新增 `EnvironmentRef` 与 `EnvironmentReader` 接口（补齐 catalog 已声明的 `bizscope.environment.reader` 能力端口），包含 `GetActiveEnvironment`、`ListActiveEnvironments`、`ResolveActiveEnvironmentByCode`。
- 新增 `backend/modules/business/bizscope/environment_reader.go` 由 `Service` 实现：
  - `GetActiveEnvironment` 先复用 `GetActive` 校验父项目 `status=active`、租户与操作者数据范围（`database.WithDataScope`），再以同一租户作用域查询环境并要求 `business_scope_id` 匹配且 `status=active`；跨项目错配、停用环境、停用父项目、跨租户与数据范围外父项目全部拒绝（404 notFound 语义，不回显对象名称/内容）。
  - `ListActiveEnvironments` 只返回上述授权范围内启用环境，按 ID 稳定排序。
  - `ResolveActiveEnvironmentByCode` 仅当同 code 在全部可见启用项目中唯一命中时返回，0 命中返回 404 notFound、多项目歧义返回 409 `business.bizscope.environment.ambiguous`；仅跳过 `bizScopeNotFoundKey` 不可见项，底层其它数据库错误如实向上返回（已采纳独立评审非阻断建议加固）。
- 新增只读选择接口 `GET /api/v1/business/bizscope/:id/environments/selection`（静态路由按 `/options` 惯例注册在 `:envId` 之前）：支持可选 `environmentId` 精确解析（非数字参数由 `ShouldBindQuery` 返回 400）与 `code` 精确过滤，返回带稳定 `environmentId`/`businessScopeId` 的 `EnvironmentSelectionItem[]`；在 `permission_routes.go` 的 `envReads` 中绑定既有 `business:bizscope:environment:view` 权限码，**未新增任何权限码**。
- 错误码 `business.bizscope.environment.ambiguous` 已加入 `bizscope_handler.go` 的 409 映射与 key 透传白名单，补齐五语言源 JSON、zh/en `i18nSeeds`、确定性重生成 `business/*.ts` 并由官方脚本重导出 `builtin_locale_resources.json`。
- 原有后台 CRUD `GetEnvironment` 与 `/options` 行为**完全未改动**（实测管理员仍可通过原接口查看 `inactive` 环境用于维护）。
- 前端 `bizscope/api.ts` 仅新增 `EnvironmentSelectionItem` 类型与 `getEnvironmentSelection` 函数，配前端单测与隔离 HTTP 证据；数据库无迁移/无表列变更。

## 验证结果

- 定向与包级 `go test -race`：新测试 `TestActiveEnvironmentReaderAndSelectionBoundaries` 真实执行通过（非 skip，使用 `tenantfixture.Open(t)` 独立临时库验证 TenantA/TenantB 隔离、dept 101/202 数据范围拒绝/放行、停用项目/停用环境/双向错配拒绝、跨项目 code 歧义 409 与按部门数据范围收窄去歧义）；整个 `./modules/business/bizscope/...` 包 `-race` 全绿（15.04s）。
- 前端 `vitest` 新增 `environment-selection-api.test.ts` 2/2 PASS，ESLint 干净；本地 `golangci-lint run --new-from-rev=origin/main` 0 issues。
- `npm run verify:slice -- --infra local`（独立临时库 + 本机 Redis，`GOFLAGS=-p=1`）：**18/18 步全部通过**（含权限合同 fail-closed、UI 质量门、前端 lint/unit/build、Go `-race` 与隔离真实后端 smoke）。
- `test:scripts` 322/322 PASS；`check:shared-drift` OK（0 非法漂移）；快照 `--check` 通过。
- 端到端隔离真实后端实测（`ui-evidence.json`，`ok=true`，全部 13 项 check 为 true）：
  - 选择列表只返回启用环境且携带正确 `environmentId`/`businessScopeId`；精确 `environmentId` 解析 200 通过；停用环境、跨项目错配 `environmentId`、停用父项目下环境均返回业务码 **404**；原 CRUD 读 `inactive` 环境仍返回 200。
  - 无权限受限角色直访 selection 接口返回 **403**；仅授予既有 `business:bizscope:environment:view` 的角色直访返回 **200**（验证新路由已正确绑定进该权限）；拒绝类响应无对象名/SQL DSN 泄露。
  - 桌面 1440 Light 与窄屏 390 Dark 环境管理页截图 0 溢出、无原始 i18n key 外露。
