---
title: Ops 模块治理开发规范
doc_type: Design
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - docs/architecture/module-governance/ADR-001-module-activation.md
  - docs/architecture/module-governance/ADR-002-module-integration.md
  - docs/architecture/module-governance/ADR-003-composition-root.md
---

# Ops 模块治理开发规范

本规范是 `business/*` 新模块、新 capability、后台任务、迁移与前后端注册的统一入口。与 `docs/architecture/module-governance/` 的 ADR 和 `scripts/harness/check-module-governance.mjs` 门禁配套使用。

## 1. 新模块接入流程

1. 在 `pantheon-ops` 的 `backend/modules/business/<name>/` 与 `frontend/src/modules/business/<name>/` 实现业务代码；不修改 `pantheon-base` 或 `backend/modules/system/**`。
2. 在 `backend/modules/business/modulegovernance/catalog.go` 声明 `ModuleDescriptor`：
   - `ID` 固定为 `business.<name>`（可见模块）或内部支撑 ID（`CanDisable: false`、`Visible: false`）。
   - 明确 `RequiredModules`（禁用即不可启动）与 `OptionalModules`（关闭时降级，不阻断核心）。
   - 标明 `Category`、`Provides`、`Scope: instance`。
3. 在 `backend/modules/business/modulegovernance/integration.go` 声明跨模块集成（source/target/capability/默认开关/是否必需）。
4. 在 `business-overlay.json` 的 `businessPaths` 登记后端目录与前端目录，并在 `components`、`frontendModules` 登记前端页面/模块。
5. 在组合根 `backend/modules/business/opsinit/opsinit.go` 按 `plan.ModuleEnabled(...)` 与 `plan.IntegrationEnabled(...)` 装配；禁用模块不得注册路由或启动后台任务。
6. 为模块补充路由权限 `permissionroutes.Register`、审计、requestlimits、菜单/权限/i18n seeds 与五语言 fallback。
7. 运行 `npm run check:module-governance`、`npm run check:business-overlay`、`npm run check:menu-contract`、`npm run check:i18n-hardcode` 及对应前后端测试。

## 2. 新 capability 增加流程

- 跨模块只允许通过 `backend/modules/business/capability` 中的最小投影接口或模块已导出的 capability 契约；禁止直接 import 其他模块的内部 model/repository，禁止跨模块直接写表。
- 读走 Reader/Query capability，写走 Command capability；DTO 不暴露 GORM 类型。
- 集成关闭或依赖模块未启用时，调用方必须返回稳定错误 `business.module_governance.integration_disabled`（或该集成约定的明确业务错误），不得 nil panic，也不得用空实现伪装成功。
- 数据权限（租户、部门、`DataScope`）始终由 Base 机制与调用方校验，不因集成关闭而放宽。

## 3. 后台任务生命周期规范

- 所有后台循环（ticker、reconciler、worker、watcher）必须绑定组合根传入的 `context.Context`，并由 `opsinit` 的 `LifecycleManager` 以 `AddStarter` / `AddRunner` 注册。
- 每个任务必须实现幂等的 `Stop` / `Shutdown`；`Stop` 取消上下文并等待 goroutine 退出，禁止无法追踪的永久 goroutine。
- 任务启动失败时由 `LifecycleManager` 逆序清理已启动任务；模块禁用时不注册、不启动任务。
- 统一停机入口仍是 Base `contracts.RegisterShutdownHook("ops-background-loops", ...)`；不新增绕过该入口的永久后台循环。

## 4. 模块依赖声明规范

- 硬依赖放 `RequiredModules`，启动前 `ValidateActivation` 与 `TopologicalOrder` 校验；依赖方先启动、停机逆序。
- 可选能力放 `OptionalModules` + 集成开关；调用方在缺失时返回明确错误或降级，不阻断核心。
- 模块启停是实例级配置，保存 desired state 后递增 `config_version` 并标记 `restart_required`；运行时热卸载不在范围内。

## 5. 模块集成定义规范

- 每个集成一条 `IntegrationDescriptor`：稳定的 `ID`、`SourceModule`、`TargetModule`、`Capability`、`Required`、`DefaultEnabled`、`ConfigSchemaVersion`、`ConfigScope`。
- 必需集成不可关闭；关闭集成必须校验 source/target 模块状态。
- 组合根以 `plan.IntegrationEnabled(id)`（并叠加模块启停状态）注入模块 gate；模块内通过 setter 接收，不在包级变量保存服务实例。

## 6. 数据迁移规范

- 编号从 `000061` 起递增，不修改/不重编号已发布迁移。
- 每个迁移 `.up.sql` / `.down.sql` 成对；`down` 不删除业务数据（仅回滚结构或 `SELECT 1`）。
- 源文件放 `backend/modules/business/<module>/migrations/`，同步副本到 `backend/pkg/database/migrations/`，并在 `business-overlay.json` 的 `businessMigrations` 登记两份源文件。
- 在测试库/备份库验证 up/down；不自动执行危险 down。

## 7. 前后端模块注册规范

- 前端模块在 `frontend/src/modules/business/<name>/index.ts` 使用 `defineModule` 声明路由、组件键、页面权限、i18n namespace。
- 在 `frontend/src/modules/businessOverlay.ts` 与 `frontend/src/modules/business/index.ts` 同步注册模块。
- 页面组件键必须同时出现在 `business-overlay.json` 的 `components`、`frontend/src/core/router/businessOverlayComponentRegistry.ts` 与 `backend/modules/system/iam/menu/business_overlay_component_registry.go` 白名单（只允许追加，不改 Base 其他逻辑）。
- 页面权限与动作权限分开；后端 API 独立授权，不依赖前端隐藏；五语言 locale JSON 与 `frontend/src/i18n/resources/business/*.ts` fallback 同步更新。

## 8. Base contract 变更流程

- 共享平台/系统域契约、checker 或配置若需要变更，先在 `pantheon-base` 修复并走正式 Foundation Release；`pantheon-ops` 不手抄 Base 文件、不修改 `foundation-release.lock.json`、不在本地覆写 Base-owned 路径。
- 本仓库新增的 Ops 专属规则放在 `pantheon-ops` 自有脚本/文档中，并通过 `business-overlay.json` 登记。
