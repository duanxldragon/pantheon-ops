---
title: ADR-003 组合根（Composition Root）
doc_type: Design
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/architecture/module-governance/module-inventory.md
  - docs/architecture/module-governance/module-lifecycle-inventory.md
  - docs/architecture/module-governance/frontend-backend-module-registration.md
---

# ADR-003 组合根（Composition Root）

## 状态

Proposed（P0 决策；待维护者审查通过后生效）

## 背景与依据

- 任务书 §1.3 / §P1-8~P1-13。
- P0 证据：`opsinit/opsinit.go:41-156` 当前 `Init` 集中承担 Preflight、Query Policies、开发 Bootstrap/Ready、幂等中间件、CMDB capability、BizScope、Credential、K8s、Service、Deploy、Observability、CICD、FileDist、后台任务、Dashboard/菜单扩展注册；`module-lifecycle-inventory.md` 列出 6 个 Shutdown Hook 与多处 `context.Background()`/未注册 hook 的后台任务。

## 决策

### 1. 组合根职责边界

`opsinit` 只负责装配与生命周期，不承载业务规则：

1. Preflight；
2. 加载模块治理配置（ADR-001/002）；
3. 构建只读装配计划（Module Plan）；
4. 验证模块/集成依赖；
5. 执行必要迁移（Migrate 与 Start 分离）；
6. 创建共享 capability/provider；
7. 按拓扑顺序初始化模块；
8. 注册路由（按模块状态）；
9. 启动后台任务（按模块状态，统一 parent context）；
10. 注册 Dashboard/Menu/Permission 等扩展；
11. 注册统一 Shutdown Hook（Base `contracts.RegisterShutdownHook` 仍为唯一停机入口）。

不引入通用 DI 框架、插件框架或反射加载。

### 2. 模块运行时接口与轻量 Adapter

按任务书 P1-9 语义，采用轻量 Adapter 包装现有 `Init*` 函数，不大规模改写 Handler/Service：

```go
type Module interface {
    Descriptor() ModuleDescriptor
    ValidateDependencies(ctx context.Context, runtime RuntimeContext) error
    Migrate(ctx context.Context, db *gorm.DB) error
    RegisterRoutes(router *gin.RouterGroup, runtime RuntimeContext) error
    Start(ctx context.Context, runtime RuntimeContext) error
    Stop(ctx context.Context) error
    Health(ctx context.Context) ModuleHealth
}
```

- 现有同步 `Init*` 函数由 Adapter 包装；内部 `contracts.RegisterBackendModules` 的 `MigrateFunc`/`BootstrapFunc`/`Register` 拆分到 `Migrate` 与 `RegisterRoutes`。
- `Stop` 幂等、等待退出并支持超时；`Start` 失败清理已启动资源。
- 依赖方先于调用方启动、停机逆序。
- 不强迫所有模块重写；仅暴露最小 `Start/Stop/Worker` 句柄或 Adapter。

### 3. 装配计划（Module Plan）

只读输出（可诊断、不含密钥明文）：

- 将启用模块、被停用模块、依赖模块；
- 被关闭的集成；
- 将执行的迁移；
- 将注册的路由；
- 将启动的后台任务；
- 需要外部连接的模块；
- 可能导致启动失败的配置项。

### 4. 安全初始化与回滚顺序

按任务书 P1-11 12 步：Preflight → 读取配置 → 验证模块 ID/依赖图 → 验证集成配置 → 生成装配计划 → 初始化基础 capability/provider → 执行已启用模块迁移 → 初始化模块 Service → 注册路由 → 注册菜单/权限/Dashboard 扩展 → 启动后台任务 → 报告实际运行状态。

失败策略：

- 依赖校验失败不继续注册部分模块；
- 某模块启动失败不报告全系统装配成功；
- 已启动模块按逆序 Stop；
- 迁移失败遵循现有数据库迁移策略，不自动执行危险 down；
- 记录模块 ID、阶段、错误码、脱敏原因；
- 不遗留 goroutine/ticker/连接池/watcher；
- 路由已注册但后续失败时终止整个服务启动，不留半可用服务。

### 5. 后台任务生命周期

- 统一 parent context（由组合根持有，接入 Base Shutdown Hook）。
- 每个模块明确 `Start(ctx)`/`Stop(ctx)`；Stop 等待退出 + 超时；重复 Stop 不 panic；Start 失败清理子任务。
- 禁用模块不启动任务。
- 多实例行为在 ADR/文档说明（见 P0-6：filedist/cmdb schedule/k8s sync 有分布式协调；Deploy queue/ArgoCD/Observability/K8s RBAC/K8s backup 当前无 leader election，需说明或收敛）。
- 修复 P0-6 发现的缺口：`observability.alertEvaluator`、`k8s/backup` 未注册 Shutdown Hook；`observability`/`k8s rbac`/`k8s sync`/`k8s backup` 使用 `context.Background()`；Deploy queue/CMDB schedule/recording 无条件启动。

### 6. 新治理/设置路径的 Ops-owned overlay 归属

- 候选后端路径：`backend/modules/business/modulegovernance`（需 P1-1 确认后加入 `business-overlay.json` → `businessPaths`，并刷新 `.business-overlay-report.json`）。
- 候选前端路径：`frontend/src/modules/business/modulegovernance`（模块设置入口页面）。
- 新迁移放该模块 `migrations/`，双副本 + `businessMigrations` 登记，编号从 `000061` 起。
- 不落在 Base-owned 路径（`backend/modules/system/**`、`backend/pkg/contracts/**` 等）。
- 前端复用 `businessOverlay.ts`、`businessOverlayComponentRegistry.ts`、`ModuleConfig` 与 overlay generator；不新建平行注册体系。**先修正 P0-7 发现的 `business-overlay.json` components 缺 3 键（`CmdbScriptList`/`CmdbScheduleList`/`CmdbAgentList`）与前端双聚合入口不一致**。

## 备选方案及不采用原因

| 备选                                             | 不采用原因                                 |
| ------------------------------------------------ | ------------------------------------------ |
| 一次性重写 `opsinit.Init` 为通用插件容器/DI 框架 | 任务书禁止；风险高、验证面大               |
| 运行时动态卸载/热替换模块                        | 首期采用启动时装配（ADR-001）              |
| 让每个模块自行创建永久 goroutine                 | 无法统一停机，P0-6 已发现泄漏/无 hook 问题 |
| 在 `opsinit` 中写业务规则                        | 组合根只负责装配（任务书 P3-1）            |
| 反射扫描目录动态加载                             | 任务书禁止                                 |

## 对现有代码的影响

- `backend/modules/business/opsinit/{opsinit.go,extension_lifecycle.go,module.go,dashboard_provider.go}` 拆分/改造。
- 各业务模块最小暴露生命周期句柄；不重写业务实现。
- `backend/modules/business/capability/capability.go` 按需扩展契约（仅 Ops 自有）。
- Base `contracts/lifecycle.go`（Shutdown Hook）保持只读消费；若契约不足，走 Base-first。
- 前端按状态过滤 `registeredModules`（P0-7）。

## 兼容策略与数据迁移

- 默认配置下所有当前模块启用，行为不变；Base Shutdown Hook 仍为统一停机入口。
- 新增治理表迁移按 ADR-004；不改已发布迁移。
- 现有路由/菜单/权限/前端组件键保持不变。

## 风险

1. `opsinit.Init` 改造涉及所有模块启动顺序与后台任务，需严格回归（默认配置行为不变、启动失败回滚、race、goroutine 泄漏）。
2. `contracts.RegisterBackendModules` 的 `MigrateFunc`/`BootstrapFunc` 同时执行迁移+启动（如 `k8s.go:211-226` 在 migrate 中 `Start`），拆分时需避免重复启动/漏启动。
3. `observability` Query Workspace/Query Policies/Ready/Preflight 为启动安全约束（`opsinit.go:36-55`），不得因模块开关跳过（任务书 §P2-3）。
4. 前端 `business/index.ts` 与 `businessOverlay.ts` 双聚合入口需先确认使用关系再统一。
5. 工作区不干净（Phase 4 未提交）影响改造基线核对。

## 验收方式

- 单元/生命周期测试：装配计划、拓扑顺序、循环依赖、Start 成功/失败、部分子任务启动后失败、Stop 正常/超时/重复、多模块逆序停止、context cancel、goroutine 泄漏检查。
- 集成测试：默认配置行为不变；禁用模块不注册路由、不启动任务；重启后运行状态与期望状态一致；Base Shutdown Hook 正常。
- CGO `-race` 通过；overlay/继承/边界/编码门禁通过。

## 未解决问题

1. 新治理包最终路径名（`modulegovernance` 或其他）需 P1-1 与现有命名规范确认。
2. 是否将 `contracts.RegisterBackendModules` 的迁移/启动拆分逻辑留在 `opsinit` 还是 Base 契约扩展（若需 Base 改动则 Base-first）。
3. 多实例下 Deploy queue/ArgoCD/Observability/K8s RBAC/K8s backup 是否需要 leader election 或仅文档说明（任务书要求仅在真实需要时提出）。
4. `opsinit` 当前 `Preflight` 仅检查 Observability Query Workspace，模块治理 preflight 是否新增只读检查需 P1-13 细化。
