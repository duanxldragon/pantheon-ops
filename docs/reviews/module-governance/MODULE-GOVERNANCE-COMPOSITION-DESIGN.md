---
title: Ops 模块治理组合根与生命周期设计
doc_type: Design
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/architecture/module-governance/ADR-003-composition-root.md
  - backend/modules/business/opsinit/opsinit.go
---

# Ops 模块治理组合根与生命周期设计

对应任务 `2026-12-22-ops-mg-p1-composition-root`（P1-8~P1-13）。

## 组合根阶段

`opsinit.Init` 保持单一入口，按以下顺序执行：

1. Preflight / Query Workspace 安全约束（`observability.RegisterQueryPolicies`、`BootstrapQueryWorkspaceDevelopment`、`QueryWorkspaceReady`）不因模块开关跳过。
2. `modulegovernance.InitModule` 迁移治理表并注册只读/写入治理 API。
3. `BuildModulePlan(ctx, service)` 读取持久化 desired state 与集成开关，执行 `ValidateActivation` + `TopologicalOrder`；校验失败直接 panic，不注册任何业务模块路由。
4. 将脱敏 `ModulePlan` 写入治理服务用于只读诊断。
5. 按 `plan.ModuleEnabled(...)` 创建共享 capability 并按依赖顺序初始化模块；集成 gate 通过 setter 注入各模块。
6. 注册路由后启动 `LifecycleManager`，注册统一 Shutdown Hook `ops-background-loops`；启动失败逆序 Stop 并 panic。
7. 写入每个 catalog 模块的 runtime state（`active`/`disabled` + config version）。

## 装配计划（ModulePlan）

字段：`enabledModules`、`disabledModules`、`dependencyOrder`、`dependencies`、`disabledIntegrations`、`migrations`、`routes`、`backgroundTasks`、`externalDependencies`、`startupWarnings`。仅包含模块/集成 ID 与静态元数据，不含任何密钥或连接串明文。

## 后台任务生命周期

`LifecycleManager`（`opsinit/background_lifecycle.go`）：

- `AddStarter`：同步 `Start(ctx) error` + 显式 `Stop`（filedist runtime、observability alert evaluator）。
- `AddRunner`：阻塞循环 goroutine（argocd reconciler、deploy queue reconciler），上下文取消为主停机信号，可带 `Stop`。
- `Start`：任一任务启动失败时取消上下文、逆序停止已启动任务并返回含任务名的错误。
- `Stop`：幂等；取消上下文后逆序调用 Stop，带超时等待 goroutine 退出，超时返回 `ErrBackgroundStopTimeout`。
- `SetOnChange` 将任务状态写入治理服务，供 `GET /diagnostics` 只读展示。

K8s backup reconciler 通过 `contracts.RegisterShutdownHook("k8s-backup-reconciler", ...)` 纳入统一停机入口；CMDB 既有 scheduler/retention/webshell hook 保持不变。

## 诊断

`GET /api/v1/business/module-governance/diagnostics` 返回 `{modules, plan, backgroundTasks}`；`modules` 含 desired/runtime/dependency/configVersion/restartRequired/lastError/backgroundTasks。诊断只读，不执行模块代码，不暴露敏感参数。
