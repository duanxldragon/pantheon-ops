---
title: Ops 模块化治理 P0-7 前后端模块注册一致性
doc_type: Assessment
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - docs/architecture/module-governance/module-inventory.md
  - business-overlay.json
---

# P0-7 前后端模块注册一致性

任务书：§3 P0-7。只读审查，基线 `HEAD 0e10578806b85f44d4d976fb4868be2af2b5b68f`（工作区含 Phase 4 未提交改动）。

## 1. 当前注册链

| 层                 | 文件/机制                                                                                                                                                                                 | 说明                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Base 模块契约      | `frontend/src/core/router/types.ts`（`ModuleConfig`：`name`/`scope`/`routes`/`menus`/`workspace`/`permissions`/`i18nNamespaces`/`featureFlags`）                                          | `ModuleRouteConfig` 含 `path`/`routeName`/`titleKey`/`componentKey`/`pagePermission`/`feature`（租户计划） |
| Ops 前端模块定义   | `frontend/src/modules/business/{cmdb,bizscope,service,deploy,filedist,k8s,cicd,observability,opsinit}/index.ts`                                                                           | 各自 `defineModule({...})`                                                                                 |
| Ops 业务注册聚合   | `frontend/src/modules/business/index.ts`（`businessModules`）与 `frontend/src/modules/businessOverlay.ts`（`overlayBusinessModules`）                                                     | 注意：`businessOverlay.ts` 9 个模块；`business/index.ts` 8 个（不含 OpsInit）                              |
| 路由聚合           | `frontend/src/core/router/modules.ts`：`registeredModules = [...systemModules, ...overlayBusinessModules, ...generatedBusinessModules]`                                                   | **静态聚合**；`routePathMap` 一次性构建                                                                    |
| 组件注册           | `frontend/src/core/router/businessOverlayComponentRegistry.ts`（懒加载 36 键）→ `componentRegistry.ts`（合并 static + overlay + generated）                                               | 由 `business-overlay.json` → `components` 经 `rebuild-from-base.mjs:285-307` 生成                          |
| 后端组件白名单     | `backend/modules/system/iam/menu/business_overlay_component_registry.go`（36 键）                                                                                                         | 同由 overlay generator 生成                                                                                |
| Overlay 清单       | `business-overlay.json`：`frontendModules` 9、`components` 33、`backendModules` 1（opsinit）、`businessPaths` 56、`businessMigrations` 25 对                                              | `rebuild-from-base.mjs` 读取并生成上述注册表                                                               |
| 后端路由/菜单/权限 | 各模块 `module.go`/`seed*.go`/`permission_routes.go` + `contracts.RegisterBackendModules`；`TenantScopedBusinessGroup` 统一鉴权/DataScope                                                 | 菜单 seed 写 `system_menu`；权限写 `system_role_permission`                                                |
| 前端可见性         | `useLayoutMenu.tsx` 按 `isPathAccessible`（`pagePermission` + 租户计划）过滤菜单；`AppLayout.tsx:1155` 读 `findRouteByPath(path)?.pagePermission`；`prefetch.ts:59` 检查 `pagePermission` | 只做 RBAC/计划过滤，**无后端模块启用状态**                                                                 |

## 2. 任务书 7 个问题的回答

1. **前端模块是否能在统一模块配置中识别？**
   能。9 个 Ops 模块均以 `defineModule` 输出 `ModuleConfig`，由 `overlayBusinessModules` 并入 `registeredModules`；`name` 分别为 `cmdb`/`bizscope`/`service`/`deploy`/`filedist`/`k8s`/`cicd`/`observability`/`opsinit`。后端对应 `business.cmdb`/`business.bizscope`/`business.service`/`business.deploy`/`business.filedist`/`business.k8s`/`business.cicd`/`business.observability`/`business.opsinit`。**发现**：`frontend/src/modules/business/index.ts` 的 `businessModules` 不含 `OpsInitModule`，而 `businessOverlay.ts` 含；两个聚合列表并存（需在 ADR-003 统一或确认仅 `businessOverlay.ts` 被 `modules.ts` 使用）。
2. **当前路由是否静态聚合？**
   是。`modules.ts:42-47` 在模块加载时把 `overlayBusinessModules` 与 `generatedBusinessModules` 静态展开；`routePathMap` 一次性构建，无运行时后端状态门控。
3. **如何根据后端实际模块状态隐藏/禁用入口？**
   需要新增只读“模块状态 API”（P1-13 健康诊断/P1-2 状态）并在前端初始化时拉取：按 `module_id` 过滤 `registeredModules` 中的路由/菜单/组件入口，或由路由守卫按 `runtime_state` 判定；组件懒加载应跳过 disabled 模块；需处理缓存失效（拉取失败时 fail-closed 或按已有 RBAC 显示，并在刷新/重启后重新拉取）。**注意**：前端隐藏不是安全控制，后端 API 必须独立校验模块状态。
4. **权限和菜单是否由模块自身注册？**
   是。后端各模块 `module.go`/`seed*.go` 注册 `system_menu`/`system_role_permission`/`system_i18n`；前端 `ModuleConfig.permissions` 声明权限键，`routes[].pagePermission` 绑定页面权限；组件白名单由 overlay 生成。`module` 字段（如 `business.cmdb`）标识归属。
5. **API 是否可被绕过前端直接访问？**
   当前**是**：后端未按模块启用状态拦截路由，仅依赖 Base RBAC/Casbin + 租户/DataScope；直接调用 API 不受前端菜单隐藏影响。P1 需要模块状态中间件/路由门控，停用模块返回明确不可用错误（403/503 按 ADR 定），且不得仅隐藏前端。
6. **停用模块后旧页面 URL 和旧 API 的预期行为？**
   建议（供 ADR）：旧页面 URL 显示“模块未启用/已停用”只读提示页或重定向到可用页面，不渲染业务组件；旧 API 返回明确模块不可用错误（不返回数据、不执行副作用）；停用不删表/数据/源码，重新启用后恢复。
7. **是否需要模块状态 API，以及如何避免前端缓存导致显示不一致？**
   需要只读模块状态 API（与 P1-13 诊断合并）。避免缓存不一致：前端每次启动/刷新拉取一次并带 `config_version`；`restart_required` 时提示重启；响应设置 `Cache-Control: no-store`；前端不把模块状态持久化到 localStorage 作为权威来源；写操作（启停/集成）后刷新状态并展示“待重启”；后端路由门控以进程内实际装配状态为准，不信任前端。

## 3. 发现的注册不一致（需在 P1/P2 修正）

1. **`business-overlay.json` `components` 33 条 vs 前端 registry 36 条 / 后端白名单 36 条**：`business/cmdb/script/CmdbScriptList`、`business/cmdb/schedule/CmdbScheduleList`、`business/cmdb/agent/CmdbAgentList` 存在于前端 registry 与后端白名单（由 Phase 4 未提交改动追加），但未出现在 `business-overlay.json` 的 `components` 清单中；`rebuild-from-base` 会以 manifest 重新生成这两处注册表，可能丢失这 3 个键（或与当前工作树不一致）。需在收口时同步 `business-overlay.json` 并重新生成。
2. **前端聚合双入口**：`frontend/src/modules/business/index.ts`（`businessModules`，8 个）与 `frontend/src/modules/businessOverlay.ts`（`overlayBusinessModules`，9 个含 OpsInit）并存；`modules.ts` 使用的是 `overlayBusinessModules`。需确认 `business/index.ts` 是否仍被使用，避免漂移。
3. **前端无模块状态门控**：`registeredModules` 静态聚合，路由/菜单仅按 RBAC + 租户计划过滤（`feature` 字段）。
4. **后端无模块状态门控**：路由注册在 `opsinit.Init` 时无条件完成（`opsinit.go:41-156`），停用概念尚不存在。

## 4. 结论（供 ADR-003/004）

- 复用现有 `ModuleConfig`、`businessOverlay.ts`、`businessOverlayComponentRegistry.ts`、overlay generator 与 Base 菜单/权限契约；不新建平行注册体系。
- 模块状态 API 为前端动态可见性的唯一来源；前端隐藏 + 后端 API 独立校验双保险。
- 先修正 `business-overlay.json` `components` 缺失的 3 个键与双聚合入口，再引入状态门控。
