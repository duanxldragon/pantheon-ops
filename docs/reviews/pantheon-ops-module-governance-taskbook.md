# Pantheon Ops 模块化治理与可选集成改造任务书

> **任务类型**：架构治理 + 分阶段工程改造  
> **目标仓库**：`duanxldragon/pantheon-ops`  
> **基础仓库**：`duanxldragon/pantheon-base`  
> **执行方式**：由 Codex / Claude Code 等编码工具按阶段执行；每阶段先审查、再实施、再验收  
> **优先级**：P0 → P1 → P2 → P3  
> **核心原则**：基于现有代码演进，不另造模块框架，不以目录重构代替架构治理

---

## 0. 执行摘要

本任务不是把 Ops 改造成微服务，也不是把每个目录都做成可插拔插件。目标是在保留当前 Base Foundation Release + Ops Business Overlay 继承方式的前提下，将 Ops 演进为一个**模块化单体（Modular Monolith）**：

1. 模块内部高内聚，模块之间通过明确的能力契约协作。
2. Ops 内置业务模块具备可治理的启用/停用能力。
3. 模块启停与模块间业务集成是两个独立维度。
4. CMDB 的核心资产管理不应被 BizScope 强制绑定。
5. Kubernetes 核心集群/资源管理应尽可能独立；涉及 CMDB 主机安装、远程执行等能力时才显式依赖 CMDB。
6. Service、Deployment 等有天然业务依赖的模块不强行拆成“零依赖”，而是明确依赖、校验依赖、提供可解释的降级行为。
7. 所有改造必须保留 Base 的权限、菜单、审计、数据权限、设置、前端组件体系和迁移机制。
8. 停用模块不等于卸载模块，不得自动删表、删数据、清理历史记录或移除源码。
9. 运行时配置、模块注册、前端导航、后端路由、权限和后台任务必须保持一致。
10. 先完成真实代码依赖盘点与设计决策，禁止未经审查直接大规模重构。

**最终期望**：管理员能在 Ops 业务设置入口查看模块状态、启停允许独立运行的模块、管理可选集成关系；系统能根据配置安全装配模块；模块缺失或依赖不满足时能在启动前给出清晰错误，而不是运行中出现 nil panic、路由残留或后台任务泄漏。

---

## 1. 本次仓库审查基线

### 1.1 仓库继承关系

Ops 当前采用：

**完整 Pantheon Base 快照 + 声明式 Business Overlay**

当前审查读取到的 `foundation-release.lock.json` 锁定：

| 项目         | 当前值                                     |
| ------------ | ------------------------------------------ |
| Base Release | `pantheon-base-v0.26.5`                    |
| Base Commit  | `767ec3eb13ce33baafb31a30213b16977308039a` |
| 锁定时间     | `2026-12-20`                               |

必须遵守：

- 以上锁定快照是 Ops 当前兼容性基准。
- sibling `pantheon-base` 的 `main` 分支只能作为未来演进参考，不能假定 Ops 自动消费 Base main。
- Base 通用能力的缺陷应先判断是否属于 Base 所有权；需要扩展共享契约时走 Base-first，再由 Ops 正式消费新的 Foundation Release。
- 不得在 Ops 中平行复制 Base 的 `system`、`platform`、`auth`、`lowcode` 等通用模块。
- 不得通过修改继承快照里的 Base-owned 文件来绕开正式 Base Release 流程。

参考文件：

- `docs/PROJECT_INHERITANCE.md`
- `foundation-release.lock.json`
- `business-overlay.json`
- `scripts/business-overlay/`

### 1.2 当前业务代码真实边界

审查确认 `backend/modules/business/` 下存在以下目录或能力：

- `bizscope/`
- `capability/`
- `cmdb/`
- `credential/`
- `deploy/`
- `filedist/`
- `k8s/`
- `observability/`
- `cicd/`
- `metrics/`
- `secrets/`
- `service/`
- `shared/`
- `opsinit/`

**禁止把以上每个目录直接等同于一个可启停模块。**

初步分类：

| 目录/能力       | 初步定位                                          | 是否直接作为用户可启停模块         |
| --------------- | ------------------------------------------------- | ---------------------------------- |
| `bizscope`      | 业务域/业务范围能力，可能同时承担环境和数据上下文 | 待依赖盘点后决定                   |
| `capability`    | 跨模块接口、DTO、Reader/Command 契约              | 否                                 |
| `cmdb`          | CMDB 资产管理业务模块                             | 是，优先实现独立运行               |
| `credential`    | 凭据管理/安全支撑能力                             | 不应未经评估单独暴露启停           |
| `deploy`        | 部署编排/执行业务模块                             | 是，但存在 Service/CMDB 等依赖     |
| `filedist`      | 文件分发业务模块                                  | 是，需评估 CMDB 目标选择和凭据依赖 |
| `k8s`           | Kubernetes 管理业务模块                           | 是，内部功能还需分层               |
| `observability` | 可观测性业务模块                                  | 是，需评估 BizScope 关联           |
| `cicd`          | CI/CD、ArgoCD 集成能力                            | 是，需单独声明外部集成配置         |
| `metrics`       | 指标相关能力，具体运行边界待核查                  | 暂不决定                           |
| `secrets`       | 敏感信息支撑能力                                  | 不应作为普通业务开关处理           |
| `service`       | 服务/实例管理业务模块                             | 是，但有 CMDB/K8s/BizScope 等依赖  |
| `shared`        | 跨模块技术支撑能力                                | 否                                 |
| `opsinit`       | Ops 组合根/装配入口                               | 否                                 |

以上分类是任务设计起点，不是最终模块清单。P0 阶段必须结合完整代码、路由、迁移、菜单、权限、后台任务和前端页面完成最终确认。

### 1.3 当前后端组合根

当前组合根：

`backend/modules/business/opsinit/opsinit.go`

当前 `opsinit.Init(r, db)` 承担的职责包括：

- 启动前 `Preflight`；
- 注册 Observability Query Policies；
- 开发环境 Query Workspace Bootstrap 和 Ready 检查；
- 注册业务写请求幂等中间件；
- 初始化 CMDB capability；
- 初始化 BizScope，并注入 CMDB Host Reader / Ownership Command；
- 将 BizScope Reader 回注到 CMDB capability；
- 初始化 CMDB；
- 初始化 Credential，并执行迁移；
- 将 Credential Resolver、远程访问 Recorder 注入 CMDB；
- 初始化 K8s，并传入 CMDB HostService 和 BizScope；
- 初始化 Service，并传入 BizScope、CMDB、K8s、Environment Reader；
- 初始化 Deployment，并注入 CMDB、Service、Service 状态变更能力和 BizScope；
- 将 Service Instance Reference Reader 注入 CMDB；
- 初始化 Observability、迁移并注册路由；
- 初始化 CICD / ArgoCD；
- 初始化 File Distribution，注入 CMDB 目标选择能力和 Job Authorization；
- 执行 File Distribution 迁移、注册路由；
- 启动 File Distribution / ArgoCD Reconciler 等扩展运行时；
- 启动 Deployment Queue Reconciler；
- 注册 Base Shutdown Hook，执行后台任务优雅停机；
- 注册 Dashboard Section Provider；
- 注册 Ops Init Module。

这说明当前组合根不仅是简单的路由注册文件，也是数据库迁移、跨模块依赖注入、后台任务生命周期和平台扩展注册的集中位置。

**改造要求**：先拆清职责，再引入配置驱动装配；不得一次性把 `Init` 重写成未经验证的通用插件容器。

### 1.4 当前跨模块契约

现有文件：

`backend/modules/business/capability/capability.go`

本次审查确认已有契约覆盖：

- `BizScopeReader`
- `ActiveBizScopeLister`
- `CMDBHostReader`
- `CMDBOwnershipCommand`
- `CMDBHostFingerprintRecorder`
- `K8sTargetReader`
- `ServiceInstanceStateApplier`
- `ServiceInstanceReferenceReader`
- `DeploymentReferenceReader`

以及相关投影和请求 DTO，例如：

- `BizScopeRef`
- `HostRef`
- `HostPage`
- `HostIDsQuery`
- `HostScopeQuery`
- `AvailableHostQuery`
- `BindOwnershipRequest`
- `UnbindOwnershipRequest`
- `K8sTargetQuery`
- `K8sTargetRef`
- `ServiceInstanceStateTransition`

这些契约已为模块边界治理提供基础。后续优先扩展/修订现有契约，不重复建立第二套 `interfaces`、`ports` 或 `integration` 总线。

### 1.5 当前前端扩展机制

当前已存在：

- `frontend/src/modules/business/`
- `frontend/src/modules/businessOverlay.ts`
- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `frontend/src/core/router/modules.ts`
- Base `ModuleConfig` 契约
- `business-overlay.json` 对应的 overlay 生成/构建机制

要求：

- 不新建与现有 `ModuleConfig`、业务 overlay registry 平行的前端注册体系。
- 不在 Ops 内复制 Base 的核心路由、菜单或 UI 组件注册机制。
- 前端页面、菜单、路由的动态可见性必须与后端真实启用状态一致。
- 前端隐藏菜单不构成安全控制，后端 API 必须独立校验模块可用状态和权限。

### 1.6 Base 动态模块治理不是 Ops 业务模块开关

Base 已有 `/system/modules` 和 `/api/v1/system/dynamic-modules` 等动态低代码模块治理能力，涉及生成、注册、卸载、待激活、彻底删除、源码和托管表回收等流程。

**严禁复用该系统管理 Ops 内置业务模块。**

两者的区别：

| 维度               | Base Dynamic Module    | Ops Business Module            |
| ------------------ | ---------------------- | ------------------------------ |
| 对象               | 低代码生成模块         | Ops 内置业务能力               |
| 生命周期           | 生成、注册、卸载、删除 | 启用、停用、依赖校验、集成开关 |
| 是否涉及源码生成   | 是                     | 否                             |
| 是否可能回收托管表 | 是，按动态模块规则     | 否，停用不得删表               |
| 管理入口           | Base `/system/modules` | Ops 业务设置入口               |
| 所有权             | Base                   | Ops                            |

不能把 Ops 业务模块开关写入 `system/dynamicmodule`，也不能修改动态模块状态来实现 Ops 业务停用。

### 1.7 Base 业务运行时设置契约

Base 已有业务运行时设置契约：

`backend/pkg/contracts/business_runtime_settings.go`

本次审查确认其包括：

- `RegisterBusinessSettings`
- `RegisteredBusinessRuntimeSettingsReader`
- `BusinessRuntimeSettingsReader`

当前 Reader 属于只读型业务运行时设置读取能力，适用于普通、非公开、非加密配置；它不是万能配置 CRUD、密钥管理或凭据管理 API。

因此：

- Ops 可以建设自己的“运维平台设置”业务入口。
- 不得复制 Base `/system/setting` 成第二套系统设置中心。
- 普通、非敏感、可声明默认值的模块运行参数优先评估复用 Base Business Runtime Settings。
- 敏感凭据和密钥继续使用现有 Credential / Secrets / Base 安全能力。
- 若缺少业务设置写入、租户覆盖、版本管理等能力，先审查 Base 现有契约是否支持；确实缺失时提出 Base-first 合约扩展。
- 不得在 Ops 中绕开 Base 直接创建一套无边界的通用配置 CRUD。

---

## 2. 总体架构目标与设计原则

### 2.1 目标架构

目标为：

**Base Foundation + Ops Business Modules + Ops Composition Root + Ops Runtime Governance**

逻辑结构：

```text
Pantheon Base Foundation
├── Auth / IAM / RBAC / Audit / Tenant / Data Scope
├── System Settings / Business Runtime Settings
├── Shared Backend Contracts
├── Shared Frontend ModuleConfig / Router / UI
└── Dynamic Low-code Module Governance (不参与 Ops 模块启停)

Pantheon Ops Business Overlay
├── Ops Module Governance
│   ├── Module Catalog
│   ├── Module Runtime State
│   ├── Dependency Validation
│   ├── Integration Configuration
│   └── Audit / Status / Diagnostics
├── Business Modules
│   ├── CMDB
│   ├── BizScope
│   ├── Kubernetes
│   ├── Service
│   ├── Deployment
│   ├── Observability
│   ├── CICD
│   └── File Distribution
├── Shared Capabilities (capability/shared)
└── Composition Root (opsinit)
```

以上是逻辑职责图，不是要求创建这些同名目录。实际文件路径必须由 P0 盘点确认。

### 2.2 必须区分的两个维度

#### A. 模块启停（Module Activation）

回答：“这个业务模块是否在当前 Ops 实例中启用？”

例如：

- CMDB：启用/停用
- Kubernetes：启用/停用
- Observability：启用/停用
- CICD：启用/停用

影响范围：

- 是否注册模块路由；
- 是否暴露模块页面/菜单；
- 是否注册该模块权限资源；
- 是否启动模块后台任务；
- 是否执行该模块的启动校验；
- 是否允许其他模块依赖它。

模块停用意味着业务功能不可用，但不意味着删除数据。

#### B. 模块集成（Module Integration）

回答：“两个已启用模块之间，是否建立某项可选业务协作？”

例如：

- CMDB ↔ BizScope：主机归属关联；
- Kubernetes ↔ CMDB：通过 CMDB 主机执行安装/远程操作；
- Observability ↔ BizScope：按业务域过滤或关联可观测数据；
- File Distribution ↔ CMDB：从 CMDB 选择分发目标；
- Service ↔ Kubernetes：将服务实例关联到 K8s Workload。

集成配置应按具体能力定义，不能只提供一个含义模糊的 `enableIntegration=true`。

**约束**：

- 模块启用不代表所有集成都启用。
- 关闭某个集成，不代表模块停用。
- 集成关闭后必须明确历史关联数据如何展示、是否只读、是否允许新建关联。
- 集成依赖的目标模块未启用时，集成必须不可启用，并返回明确原因。

### 2.3 模块分类和依赖策略

模块按运行依赖分为：

1. **独立核心模块**：不依赖其他 Ops 业务模块也能提供核心功能。
2. **可选集成模块**：核心功能可独立，但部分能力依赖其他模块。
3. **强依赖业务模块**：没有依赖模块无法提供核心业务价值。
4. **内部支撑能力**：不直接面向用户启停，由组合根或模块内部管理。
5. **外部集成能力**：依赖外部系统连接信息，如 ArgoCD、Kubernetes API、SSH 等。

每个模块必须声明：

- 模块 ID、名称、版本、描述；
- 模块分类；
- 是否允许管理员停用；
- 必需依赖；
- 可选依赖；
- 依赖能力名称；
- 提供能力；
- 初始化阶段；
- 路由注册入口；
- 菜单/权限注册方式；
- 数据迁移入口；
- 后台任务/Worker；
- Shutdown/Close 行为；
- 健康检查；
- 配置作用域；
- 停用影响；
- 失败处理策略。

不允许仅凭目录名称推导模块依赖。

### 2.4 运行时启停语义

首期采用**进程启动时装配**，不追求在运行中热卸载 Go 模块。

管理员修改模块启停配置后：

1. 保存期望状态；
2. 执行依赖和冲突校验；
3. 生成待应用变更；
4. 明确提示需要重启或由现有部署流程重新启动；
5. 重启后按新配置装配；
6. 启动成功后报告实际状态；
7. 若装配失败，保持失败状态并提供诊断信息，不得伪装成已启用。

除非代码审查证明当前服务架构已支持安全热加载，否则不得在本任务中实现运行时动态卸载路由、释放 Go 包或热替换模块实例。

### 2.5 停用、卸载、删除必须严格区分

| 操作     | 允许行为                                 | 禁止行为                   |
| -------- | ---------------------------------------- | -------------------------- |
| 停用     | 不再装配路由/后台任务，阻止业务 API 使用 | 删除表、删除记录、删除源码 |
| 启用     | 校验依赖并在下一次启动装配               | 未校验就暴露接口           |
| 关闭集成 | 停止该集成的新增协作，按策略保留历史引用 | 擅自清理历史关联数据       |
| 数据归档 | 独立审批、备份、可追溯                   | 作为停用的副作用           |
| 卸载源码 | 本任务不提供                             | 把停用实现为源码删除       |

---

## 3. P0：只读摸底、依赖图和架构设计（必须先完成）

**优先级：P0 / 阻断后续开发**

### P0-1：确认仓库与 Foundation 基线

**目标**：确认实际执行工作区、分支、commit 和 Base 消费基线。

检查：

- `git status`
- `git branch --show-current`
- `git rev-parse HEAD`
- `foundation-release.lock.json`
- `VERSION`
- `business-overlay.json`
- `.business-overlay-report.json`（如存在）
- `docs/PROJECT_INHERITANCE.md`
- `scripts/business-overlay/` 相关入口
- CI 中 overlay 检查和重建任务

交付：

`docs/architecture/module-governance/repository-baseline.md`

必须记录：

- Ops 当前 HEAD 和工作区是否干净；
- Base 锁定 release / commit；
- Base sibling HEAD（仅供差异参考）；
- 关键继承文件所有权；
- 当前 overlay 声明的业务路径、迁移、前端注册表和生成文件；
- 变更应落 Ops 还是 Base；
- 当前质量门禁及实际执行状态。

验收：

- 不允许用 Base main 代替 lock 基线；
- 不允许把生成文件误认为 Ops 自有文件；
- 不允许在未理解 overlay 规则时新增或移动文件。

### P0-2：建立真实模块资产清单

**目标**：从代码而非目录名称确认业务模块。

至少检查：

- `backend/modules/business/*`
- 每个模块的入口文件、初始化函数、路由注册；
- model、service、repository、handler；
- migration、seed；
- 菜单、权限注册；
- 后台 goroutine、ticker、queue、reconciler；
- 外部客户端和连接配置；
- 前端业务页面、路由、组件注册；
- 业务模块相关 smoke / unit / integration tests；
- `business-overlay.json` 中对应路径声明。

交付：

`docs/architecture/module-governance/module-inventory.md`

建议清单字段：

| 字段                  | 含义                                                      |
| --------------------- | --------------------------------------------------------- |
| module_id             | 稳定模块 ID，例如 `business.cmdb`，最终以现有命名规范为准 |
| display_name          | 管理界面显示名称                                          |
| source_path           | 真实代码目录                                              |
| owner                 | Ops / Base                                                |
| entrypoint            | 初始化入口                                                |
| routes                | 注册路由                                                  |
| frontend              | 页面/路由/组件                                            |
| permissions           | 权限资源                                                  |
| menus                 | 菜单资源                                                  |
| migrations            | 迁移来源                                                  |
| background_tasks      | 后台任务                                                  |
| provides              | 对外提供的能力                                            |
| required_dependencies | 必需依赖                                                  |
| optional_dependencies | 可选依赖                                                  |
| external_dependencies | 外部系统                                                  |
| disable_safe          | 是否能安全停用                                            |
| open_questions        | 未确认项                                                  |

必须把内部支撑目录与用户可启停模块分开列出。

### P0-3：建立模块依赖矩阵和调用证据

**目标**：不能仅从 `opsinit.go` 的参数列表推断依赖，必须继续向下追踪调用。

重点检查：

1. `bizscope` 与 `cmdb`
2. `credential` 与 `bizscope` / `cmdb`
3. `k8s` 与 `cmdb/host` / `bizscope`
4. `service` 与 `bizscope` / `cmdb` / `k8s`
5. `deploy` 与 `cmdb` / `service` / `bizscope`
6. `observability` 与 `bizscope`
7. `filedist` 与 `cmdb` / `credential` / Job Authorization
8. `cicd` 与 ArgoCD、Credential、Secrets
9. `metrics` 与 Observability 或其他模块的真实关系
10. `secrets`、`shared`、`credential` 的所有权和调用边界

每条依赖必须记录：

- 调用方；
- 被调用方；
- 接口/方法；
- 发生场景；
- 是否属于核心功能；
- 是否只在某个子功能使用；
- 是否有替代实现；
- 依赖关闭时的预期行为；
- 当前是否存在直接跨模块内部包引用；
- 是否已有 capability 契约；
- 证据文件路径和关键符号。

交付：

`docs/architecture/module-governance/module-dependency-matrix.md`

矩阵示例（仅作为待验证项，不是既定结论）：

| 调用方            | 依赖方   | 能力                  | 依赖类型            | 目标处理                       |
| ----------------- | -------- | --------------------- | ------------------- | ------------------------------ |
| CMDB              | BizScope | 主机业务归属/范围过滤 | 可选集成候选        | 核心资产可独立，归属能力可选   |
| K8s               | CMDB     | 主机安装/远程执行     | 子功能依赖候选      | K8s 核心资源管理独立           |
| K8s               | BizScope | 环境/业务范围上下文   | 待验证              | 判断是否是数据权限必需条件     |
| Service           | CMDB     | 主机实例关联          | 可能强依赖/可选能力 | 按实例类型拆分                 |
| Service           | K8s      | Workload 目标引用     | 可选集成候选        | 非 K8s 实例不得依赖 K8s        |
| Deployment        | Service  | 服务实例状态/执行引用 | 强依赖候选          | 明确依赖，不强行去除           |
| Deployment        | CMDB     | 主机目标与部署能力    | 依执行类型决定      | 目标类型化                     |
| Observability     | BizScope | 业务域关联/过滤       | 可选集成候选        | 关闭时保留安全的数据范围语义   |
| File Distribution | CMDB     | 目标主机选择          | 可选集成候选        | 可保留手动目标模式，需安全评估 |

**特别注意**：数据权限、租户隔离、部门范围过滤不是普通可选集成。任何拆分不得导致原有数据越权。

### P0-4：分析 CMDB 与 BizScope 的独立运行边界

重点检查 CMDB：

- Host Model 是否要求 `BusinessScopeID` 非空；
- 数据库字段是否允许 NULL / 0；
- 创建、更新、导入、同步、批量操作是否强制 BizScope；
- 列表和详情是否通过 BizScope Reader 做数据过滤；
- `VisibleIDs` 的用途；
- `ListByBusinessScope`、`ListAvailable` 的调用方；
- 主机绑定/解绑是否为 CMDB 的核心职责还是 BizScope 集成能力；
- 删除 BizScope 时 `HasBusinessScopeReferences` 的保护语义；
- `HostRef` 中业务域投影字段是否可空；
- 现有历史数据如何兼容。

设计结论必须回答：

1. CMDB 是否能在完全不启用 BizScope 时创建、查看、更新、导入、同步主机？
2. 无 BizScope 时，主机的租户、部门、数据权限如何保证？
3. 业务域关联关闭后，已有 `BusinessScopeID` 怎么处理？
4. CMDB 页面是否隐藏业务域相关操作，还是展示只读关联信息？
5. 业务域过滤关闭后，是否会扩大数据可见范围？若会，必须阻断。

交付：

`docs/architecture/module-governance/cmdb-bizscope-decoupling.md`

### P0-5：分析 Kubernetes 核心与 CMDB 子能力边界

重点检查 `backend/modules/business/k8s/` 下：

- cluster
- workload
- namespace
- configmap
- secret
- release / helm
- ingress
- service
- storage
- sync
- install
- backup
- rbac
- pkg

追踪 `InitK8sModule` 中 HostService 和 BizScope 的实际使用场景。

设计结论必须回答：

- 集群连接、集群同步、Workload、Namespace 等核心功能是否依赖 CMDB？
- 安装集群/节点、远程执行、主机凭据是否依赖 CMDB？
- 业务域字段是否是权限控制必需，还是仅是归属展示/过滤？
- 不启用 CMDB 时，K8s 核心管理能否安全运行？
- 不启用 BizScope 时，K8s 数据权限是否仍可正确执行？
- 哪些 K8s 子功能必须显式标注依赖？

交付：

`docs/architecture/module-governance/k8s-cmdb-decoupling.md`

### P0-6：检查模块生命周期和后台任务

至少枚举：

- File Distribution runtime；
- ArgoCD Reconciler；
- Deployment Queue Reconciler；
- Observability 查询/维护相关初始化；
- 其他模块启动的 goroutine、ticker、watch、worker、queue；
- Base Shutdown Hook 的注册和执行顺序。

交付：

`docs/architecture/module-governance/module-lifecycle-inventory.md`

每个后台任务记录：

- 所属模块；
- 启动条件；
- context 来源；
- stop/cancel 方法；
- 是否等待退出；
- 超时处理；
- 启动失败时是否清理已启动资源；
- 是否可在模块停用时完全不启动；
- 多实例部署是否会重复执行；
- 是否需要分布式锁/leader election（仅在真实需要时提出）。

### P0-7：检查前端与后端注册一致性

检查：

- `frontend/src/modules/businessOverlay.ts`
- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `frontend/src/core/router/modules.ts`
- Ops 菜单/权限注册代码
- 各模块页面和 API
- Base `ModuleConfig`、菜单契约和权限契约
- `business-overlay.json` 和 overlay generator 对注册文件的处理

交付：

`docs/architecture/module-governance/frontend-backend-module-registration.md`

回答：

- 前端模块是否能在统一模块配置中识别；
- 当前路由是否静态聚合；
- 如何根据后端实际模块状态隐藏/禁用入口；
- 权限和菜单是否由模块自身注册；
- API 是否可被绕过前端直接访问；
- 停用模块后旧页面 URL 和旧 API 的预期行为；
- 是否需要模块状态 API，以及如何避免前端缓存导致显示不一致。

### P0-8：配置能力与设置入口边界审查

检查：

- Base `backend/pkg/contracts/business_runtime_settings.go`
- Base `system/config/setting` 现有 API、模型、权限和页面；
- Ops `credential`、`secrets`；
- Ops 现有配置项和环境变量；
- tenant/global settings 作用域；
- 是否有加密、脱敏、审计和版本机制。

交付：

`docs/architecture/module-governance/settings-boundary.md`

必须区分：

| 配置类型                | 归属/处理                               |
| ----------------------- | --------------------------------------- |
| Base 系统级配置         | Base System Settings                    |
| 普通 Ops 业务运行参数   | 优先评估 Base Business Runtime Settings |
| 模块启停期望状态        | Ops Module Governance                   |
| 模块间集成开关          | Ops Module Governance                   |
| 密钥、密码、Token、私钥 | Credential / Secrets / Base 安全能力    |
| 外部系统连接信息        | 对应业务模块配置 + 敏感信息安全存储     |
| 仅开发/部署环境变量     | 部署配置，不伪装成数据库业务设置        |

### P0-9：提交架构决策记录（ADR）

交付：

`docs/architecture/module-governance/ADR-001-module-activation.md`

`docs/architecture/module-governance/ADR-002-module-integration.md`

`docs/architecture/module-governance/ADR-003-composition-root.md`

`docs/architecture/module-governance/ADR-004-settings-and-scope.md`

ADR 必须明确：

- 采用的设计；
- 不采用的备选方案及原因；
- 对现有代码的影响；
- 兼容策略；
- 数据迁移需求；
- 风险；
- 验收方式；
- 尚未解决的问题。

### P0 阶段验收门槛

P0 完成后必须提供：

1. 仓库基线报告；
2. 模块资产清单；
3. 依赖矩阵（每条关键依赖有代码证据）；
4. CMDB/BizScope 解耦方案；
5. K8s/CMDB 解耦方案；
6. 生命周期清单；
7. 前后端注册机制说明；
8. 设置边界说明；
9. ADR；
10. 推荐实施顺序与风险清单。

**P0 未通过，不得开始 P1 代码改造。**

---

## 4. P1：模块治理模型与 Ops 设置入口

**优先级：P1 / 核心功能**

### P1-1：定义稳定模块目录（Module Catalog）

目标：建立 Ops 内置模块的唯一描述来源。

必须先确认放置路径是否属于 `business-overlay.json` 允许的 Ops-owned path。不得直接新增 Base-owned 路径。

模块描述至少包括：

```go
type ModuleDescriptor struct {
    ID          string
    Name        string
    Description string
    Category    string

    RequiredModules []string
    OptionalModules []string
    Provides        []string
    Requires        []string

    CanDisable bool
    Scope      string
}
```

以上仅为字段语义示例。具体结构应按现有代码风格、Go 版本和 contracts 规则确定，不要求照抄此结构。

要求：

- 模块 ID 稳定且唯一；
- 模块描述不存储敏感信息；
- 目录清单和实际装配入口一致；
- 不能让任意未知模块通过数据库记录就被装载；
- 内置模块的真实入口仍由编译期代码控制；
- 不引入反射式任意包加载；
- 依赖关系可静态校验；
- 对内部支撑模块明确 `CanDisable=false` 或不进入用户可见 Catalog。

### P1-2：定义模块期望状态与实际状态

建议至少区分：

- `enabled`：管理员期望启用；
- `disabled`：管理员期望停用；
- `starting`：本次启动正在装配；
- `active`：当前进程已成功装配；
- `blocked`：依赖不满足或配置冲突；
- `failed`：初始化失败；
- `restart_required`：配置已变更，但当前进程仍运行旧状态。

不要把数据库里的 `enabled=true` 直接显示为运行中 `active`。

状态信息至少包含：

- module_id；
- desired_state；
- runtime_state；
- config_version；
- last_started_at；
- last_error_code；
- last_error_message（脱敏）；
- restart_required；
- dependency_status；
- updated_by / updated_at（如复用审计体系可由审计记录提供）。

### P1-3：模块依赖校验器

保存启停配置时执行：

- 模块 ID 是否存在；
- 是否允许停用；
- 必需依赖是否启用；
- 是否存在循环依赖；
- 是否存在互斥模块；
- 可选集成是否满足前置模块条件；
- 当前是否有不可中断任务（如确有需要）；
- 配置是否与当前部署模式冲突。

启动时必须再次校验，不能只依赖保存时校验。

错误示例：

- `business.deploy` 依赖 `business.service`，Service 停用时禁止启用 Deployment；
- Kubernetes 核心管理启用但 CMDB 关闭时，若仅主机安装子能力依赖 CMDB，则应关闭/阻止该子能力，而不是直接阻止整个 K8s 核心模块；
- CMDB 关闭时，任何依赖 CMDB Host Reader 的模块都必须被阻止或采用已验证的替代模式。

具体依赖关系以 P0 证据和 ADR 为准。

### P1-4：模块集成配置模型

模块集成必须是独立模型，不能塞入模块启停 bool。

集成描述至少包含：

- integration_id；
- source_module；
- target_module；
- capability；
- enabled；
- required/optional；
- config_schema_version；
- config_scope；
- validation_status；
- last_validation_error；
- changed_by / changed_at。

示例语义：

| 集成 ID（示例）                 | 提供方   | 使用方            | 具体能力                     |
| ------------------------------- | -------- | ----------------- | ---------------------------- |
| `cmdb.bizscope.ownership`       | BizScope | CMDB              | 主机业务域归属               |
| `k8s.cmdb.remote_install`       | CMDB     | K8s               | 通过 CMDB 主机和凭据执行安装 |
| `service.k8s.target`            | K8s      | Service           | 服务实例关联 K8s Workload    |
| `filedist.cmdb.targets`         | CMDB     | File Distribution | 从 CMDB 选择分发目标         |
| `observability.bizscope.filter` | BizScope | Observability     | 业务域过滤/关联              |

以上 ID 需由 P0 盘点校正，不可照抄后直接实现。

### P1-5：配置存储与迁移

先复用 Base 的业务设置能力，只有经 P0 证明不适合存储模块治理状态时，才设计 Ops 专用表。

如果新增 Ops 表：

- migration 源文件必须放在真实 Ops-owned 模块 migration 目录；
- 迁移必须登记到 `business-overlay.json` 的业务迁移清单；
- 使用当前迁移编号规范；
- `.up.sql` / `.down.sql` 成对；
- 不得修改 Base migration；
- 不得重编号已发布迁移；
- 迁移需支持已有数据升级；
- 初始默认状态必须安全且兼容当前行为；
- 禁止默认停用现有线上功能导致升级后业务中断。

建议逻辑表（仅在确实需要独立表时）：

- 模块期望状态；
- 模块集成配置；
- 配置版本/变更记录（若审计体系无法满足）。

必须避免与 Base Settings、Audit、Tenant 表重复。

### P1-6：建设 Ops 业务设置入口

入口归属 Ops Business Overlay，不得创建第二个 Base System Settings。

页面建议逻辑分区：

1. **模块管理**
   - 模块名称、描述、分类；
   - 当前期望状态；
   - 当前运行状态；
   - 是否需要重启；
   - 依赖状态；
   - 启用/停用操作；
   - 停用影响说明。

2. **模块集成**
   - 集成名称；
   - 提供模块和使用模块；
   - 具体能力；
   - 开启/关闭状态；
   - 依赖校验；
   - 关闭影响说明。

3. **模块诊断**
   - 启动失败原因；
   - 依赖缺失；
   - 配置版本；
   - 上次成功启动时间；
   - 后台任务状态（只展示必要信息，不暴露敏感参数）。

4. **平台业务配置**
   - 仅展示 Ops 全局业务配置入口/链接；
   - 模块特有配置仍归各模块页面；
   - 密钥和凭据继续走安全配置页面。

交互要求：

- 停用时二次确认，并解释不会删除数据；
- 启用时展示依赖检查结果；
- 保存后明确是否需要重启；
- 对 `active` 与 `enabled` 做清晰区分；
- 不允许把失败状态显示为绿色启用；
- 对不可停用的内部支撑能力不显示开关；
- 对必需依赖不满足的操作禁用并说明原因；
- 页面权限和动作权限分开；
- 所有写操作记录审计。

### P1-7：权限、菜单与审计

复用 Base 的 IAM、RBAC、Casbin、菜单和审计体系。

建议权限语义（具体 key 按现有命名规范和冲突检查确定）：

- 查看模块治理；
- 修改模块启停；
- 修改模块集成；
- 查看模块诊断。

要求：

- 菜单仅由有权限的管理员看到；
- API 必须独立做动作授权；
- 不允许仅靠前端按钮隐藏；
- 变更前后状态、操作人、时间、结果、失败原因必须可追溯；
- 不在审计日志中写入密码、Token、私钥等敏感值；
- 多租户/全局作用域必须在 P0 决策中明确，不允许把实例级模块启停错误设计成普通租户配置。

### P1 阶段验收

- 模块 Catalog 与真实模块一致；
- 模块启停和集成配置分开；
- 保存时依赖校验有效；
- 启动时依赖校验再次执行；
- 前端显示期望状态与实际状态；
- 设置入口使用 Base 权限、菜单和审计；
- 未经授权的 API 写操作返回 403；
- 停用不删表、不删数据、不删源码；
- 未完成运行时动态卸载时，页面明确提示重启生效。

---

## 5. P1：改造 Ops 组合根与模块生命周期

### P1-8：拆分组合根职责

当前 `opsinit.Init(r, db)` 过度集中，需按职责拆分，但不要引入通用 DI 框架。

目标职责：

1. Preflight；
2. 加载模块治理配置；
3. 构建模块装配计划；
4. 验证依赖；
5. 执行必要迁移；
6. 创建共享 capability/provider；
7. 按拓扑顺序初始化模块；
8. 注册路由；
9. 启动后台任务；
10. 注册 Dashboard / Menu / Permission 等扩展；
11. 注册统一 Shutdown Hook。

具体文件拆分路径以当前代码结构为准，新增文件必须纳入 overlay manifest。

### P1-9：定义模块运行时接口

可以考虑定义类似以下语义的接口，但必须结合各模块真实初始化方式，避免强迫所有模块大规模重写：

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

注意：

- 以上是设计参考，不是强制复制的最终签名；
- 模块若当前是同步 Init 函数，可先由轻量 Adapter 包装；
- 不得为统一接口而大规模改写所有 Handler/Service；
- `Migrate` 是否与 `Start` 分离必须明确；
- 路由注册失败、迁移失败、后台任务启动失败都必须可识别；
- Stop 必须幂等；
- Start 失败时清理已经启动的资源；
- 模块停用时不得启动它的 Worker；
- 依赖方必须先于调用方启动，停机顺序反向执行。

### P1-10：构建装配计划（Module Plan）

启动时先形成只读计划，再执行装配。

计划至少包括：

- 将启用模块；
- 被停用模块；
- 依赖模块；
- 被关闭的集成；
- 将执行的迁移；
- 将注册的路由；
- 将启动的后台任务；
- 需要外部连接的模块；
- 可能导致启动失败的配置项。

计划输出应可诊断，不能包含密钥明文。

### P1-11：安全的初始化和回滚顺序

建议顺序：

1. Preflight；
2. 读取配置；
3. 验证模块 ID 和依赖图；
4. 验证集成配置；
5. 生成装配计划；
6. 初始化基础 capability/provider；
7. 执行已启用模块所需迁移；
8. 初始化模块 Service；
9. 注册模块路由；
10. 注册菜单/权限/Dashboard 扩展；
11. 启动后台任务；
12. 报告实际运行状态。

失败策略：

- 不允许在依赖校验失败后继续注册部分模块；
- 某模块启动失败时，不允许对外报告全系统装配成功；
- 对已启动模块按逆序 Stop；
- 迁移失败时遵循现有数据库迁移失败策略，不自动执行危险 down migration；
- 启动失败必须记录模块 ID、阶段、错误码和脱敏原因；
- 不允许遗留 goroutine、ticker、连接池或 watcher；
- 路由已注册但后续启动失败时，应由启动失败终止整个服务启动，不能在运行中留下半可用服务。

### P1-12：后台任务生命周期统一

把现有后台任务纳入模块生命周期管理：

- File Distribution runtime；
- ArgoCD Reconciler；
- Deployment Queue Reconciler；
- P0 发现的其他任务。

要求：

- 使用统一 parent context；
- 每个模块有明确启动/停止边界；
- Stop 等待任务退出；
- Stop 有超时；
- 重复 Stop 不 panic；
- Start 失败清理已启动子任务；
- 禁用模块不启动任务；
- 多实例行为有说明；
- Base Shutdown Hook 仍作为统一停机入口；
- 不允许模块自行创建无法追踪的永久 goroutine。

### P1-13：启动状态和健康诊断

增加只读诊断能力：

- 模块配置期望状态；
- 当前进程实际状态；
- 依赖满足情况；
- 最后一次启动结果；
- 后台任务是否运行；
- 是否需要重启；
- 失败原因；
- 配置版本。

不得把诊断 API 变成可执行任意模块代码的管理接口。

### P1 阶段验收

- 现有默认配置下，所有当前生产使用模块行为保持不变；
- 模块启动顺序由明确依赖图决定；
- 模块失败时无半启动残留；
- 后台任务能优雅停止；
- 禁用模块不注册路由、不启动任务；
- 不能禁用的内部支撑模块不暴露开关；
- 重启后运行状态与期望状态一致；
- Base Shutdown Hook 正常工作；
- Go race 测试通过。

---

## 6. P1：CMDB 与 BizScope 解耦

### P1-14：CMDB 核心资产模型支持无 BizScope

基于 P0 结论实施。

目标：

- CMDB 核心 Host 资产不要求必须关联 BizScope；
- 业务域关联作为可选扩展能力；
- 未启用 BizScope 时仍能执行核心资产 CRUD、导入、同步和查询；
- 租户、部门、数据范围和权限校验不因 BizScope 关闭而失效。

实施前必须确认：

- `BusinessScopeID` 字段是否可空；
- 0 和 NULL 的历史语义；
- 外键/索引约束；
- 查询过滤逻辑；
- 数据迁移和历史记录；
- Host Ref 投影；
- 主机绑定/解绑 API 的行为。

禁止：

- 为实现可选集成而把权限过滤直接删掉；
- 把所有主机无条件暴露给所有管理员；
- 在没有数据回填方案时把字段直接改 NULL；
- 删除历史业务域关联。

### P1-15：把 BizScope 关联封装为可选能力

优先复用 `capability` 里的：

- `BizScopeReader`
- `CMDBHostReader`
- `CMDBOwnershipCommand`

根据 P0 结果决定是否增加更细粒度能力接口。

要求：

- CMDB 核心 Service 不直接依赖 BizScope 实现包；
- 关联能力通过 capability Adapter 注入；
- 未启用关联时，CMDB 核心路径不调用 BizScope；
- 调用关联功能时若能力未配置，返回明确的 `integration_disabled` 或等价业务错误；
- 不允许 nil interface 导致 panic；
- 关联开启时必须校验 BizScope 模块已启用；
- 保留绑定/解绑和引用检查的审计与并发保护语义。

### P1-16：CMDB 前端适配

当 BizScope 集成关闭：

- 主机核心列表、详情、编辑仍可使用；
- 业务域筛选/绑定/解绑操作按策略隐藏或只读；
- 已有业务域字段可展示历史值，但不能提供不可执行的操作；
- 不显示错误的“未关联”来覆盖历史关联；
- 页面根据模块状态和集成状态展示提示；
- API 端仍然独立校验。

### P1 验收场景

1. CMDB + BizScope 开启：现有行为不变。
2. CMDB 开启、BizScope 关闭：主机核心资产功能可用。
3. CMDB 开启、BizScope 关闭：关联相关操作被正确阻止。
4. BizScope 关闭后已有主机业务域历史值不丢失。
5. 多租户、部门和数据权限测试通过。
6. BizScope 重新启用后关联功能可恢复。
7. 数据迁移可在备份/测试库验证，down migration 不删除业务数据。

---

## 7. P2：Kubernetes 核心模块与 CMDB 子功能解耦

**优先级：P2 / 在 P0 证据充分后实施**

### P2-1：划分 K8s 核心能力和 CMDB 扩展能力

目标不是把 `k8s/` 目录拆成多个新模块，而是按能力边界区分：

**K8s 核心能力候选**：

- 集群连接和管理；
- 集群同步；
- Namespace；
- Workload；
- ConfigMap；
- Secret；
- Service；
- Ingress；
- Storage；
- Helm / Release；
- 其他不依赖 CMDB 主机资产的 Kubernetes API 操作。

**CMDB 扩展能力候选**：

- 通过 CMDB 主机清单选择安装目标；
- 使用 CMDB Host 数据；
- 使用 CMDB Credential Resolver；
- SSH/远程主机安装；
- 主机指纹和凭据管理；
- 主机安装状态回写。

最终范围由实际代码调用确定。

### P2-2：调整 K8s 依赖注入

当前 `InitK8sModule` 接收 HostService 和 BizScope。

要求：

- 把 HostService 依赖缩小到真正使用它的子功能；
- 核心集群/Workload 管理不应因为 CMDB 未启用而整体无法启动；
- 远程安装能力依赖 CMDB 时，明确标记为 optional integration；
- 关闭集成时禁用对应操作并返回清晰错误；
- BizScope 仅在确实需要业务归属/范围查询时调用；
- 数据权限仍走 Base 统一机制；
- 不允许用空实现伪装成功。

### P2-3：K8s 子功能状态

如果某子功能确实不能在当前组合下使用，应明确显示：

- 可用；
- 集成未启用；
- 依赖模块未启用；
- 外部连接未配置；
- 初始化失败。

不要把整个 Kubernetes 模块标为 disabled。

### P2 验收场景

1. K8s + CMDB + BizScope 全部启用：现有功能不退化。
2. K8s 启用、CMDB 关闭：集群、Workload、Namespace 等核心功能可用（以 P0 确认的核心范围为准）。
3. CMDB 关闭：主机安装/远程执行能力明确不可用，不影响 K8s 核心页面。
4. BizScope 关闭：核心 K8s 管理仍符合数据权限要求。
5. K8s 重新启用可恢复；
6. 不存在 nil panic、路由悬挂或后台任务泄漏。

---

## 8. P2：Service、Deployment 与其他模块的依赖治理

### P2-1：Service 模块依赖分层

检查当前 `service.InitServiceModule` 依赖：

- BizScopeReader；
- CMDBReader；
- K8sReader；
- EnvironmentReader。

按服务实例目标类型拆分依赖：

- VM / 主机实例；
- Kubernetes Workload 实例；
- 其他类型实例（若代码中存在）。

要求：

- 非 K8s 类型实例不应强制要求 K8s 模块；
- 非 CMDB 主机类型实例不应强制要求 CMDB；
- BizScope 关联是否必需由 P0 的数据权限和业务语义决定；
- 状态变更仍由 Service 自己拥有；
- 继续复用 `ServiceInstanceStateApplier`、`ServiceInstanceReferenceReader` 等现有 capability。

### P2-2：Deployment 依赖治理

Deployment 对 Service 的状态变更、实例引用、队列执行等存在天然业务关系。

要求：

- 不为追求“模块完全独立”而取消真实强依赖；
- Deployment 启用前必须验证其必需依赖；
- 不同执行目标按类型判断 CMDB/K8s 依赖；
- 继续使用 capability，不允许直接修改其他模块内部表；
- Queue Reconciler 由 Deployment 生命周期管理；
- 停用 Deployment 后不能继续执行后台部署任务；
- 正在执行的任务停用策略必须明确：等待完成、拒绝停用，或进入可恢复中断状态；不能直接杀掉进程导致任务状态不一致；
- 执行历史和审计记录保留。

### P2-3：Observability 与 BizScope

目标：

- Observability 核心采集/查询能力不应因 BizScope 关闭而整体不可用（需 P0 确认）。
- 业务域过滤属于集成能力时应单独控制；
- 关闭集成不得绕过 tenant/dept/data scope；
- Query Workspace、Query Policies、Ready/Preflight 的现有启动安全约束必须保留；
- 不得因为模块开关而跳过安全初始化或查询策略注册。

### P2-4：File Distribution 与 CMDB

目标：

- File Distribution 核心任务/记录能力与 CMDB 目标选择能力分离；
- CMDB 目标选择是可选集成时，关闭后仍允许经过安全校验的其他目标输入方式（仅在现有产品设计支持时）；
- 不得绕过 Job Authorization；
- 凭据仍通过安全能力管理；
- 后台任务受模块生命周期管理；
- 停用后任务处理策略明确，不能遗留无限重试任务。

### P2-5：CICD / ArgoCD

目标：

- 区分 CICD 模块启停与 ArgoCD 外部集成配置；
- CICD 模块启用但 ArgoCD 未配置时，应明确显示“外部连接未配置”，而不是模块启动崩溃（若代码架构允许）；
- ArgoCD Reconciler 仅在相关集成启用且连接有效时启动；
- 关闭集成后按明确策略停止 Reconciler；
- 保留 Credential / Secrets 加密和访问控制；
- 不允许在日志中输出 Token。

### P2 验收

- 各模块依赖矩阵与实际代码一致；
- 强依赖在启用时校验；
- 可选依赖关闭后对应子能力正确降级；
- 历史任务、部署记录、服务实例引用不丢失；
- 后台任务按模块状态启动和停止；
- 跨模块访问仍走 capability 契约。

---

## 9. P3：公共能力治理与模块化质量门禁

### P3-1：跨模块依赖治理

检查是否存在：

- 直接引用其他模块内部 repository/model；
- 跨模块直接写表；
- 通过共享包放置业务逻辑；
- 业务模块相互循环 import；
- 通过全局变量共享 Service；
- 重复定义相同 DTO；
- 模块间错误码和状态语义不一致。

要求：

- 业务数据归属模块唯一；
- 跨模块查询通过 Reader/Query capability；
- 跨模块写操作通过 Command capability；
- 共享 DTO 保持最小投影，不暴露内部 Model；
- capability 不承载复杂业务编排；
- 组合根负责装配，不承载业务规则。

### P3-2：模块化静态检查

在现有 CI/质量门禁基础上评估新增检查：

- 模块 import 方向；
- 禁止跨模块访问内部 repository/model；
- 模块 ID 与 Catalog 一致；
- 模块路由注册与状态控制一致；
- 迁移文件已登记到 overlay；
- 前端模块 registry 与后端模块 Catalog 一致；
- 每个后台任务有 Stop/Shutdown；
- 不允许未登记的业务目录进入 overlay；
- 不允许 Ops 覆盖 Base-owned 路径。

不能复制 Base 已有 checker。若需共享通用规则，先在 Base 建设，再由正式 Release 供 Ops 消费。

### P3-3：文档与开发规范

补充：

- 新模块接入流程；
- 新 capability 增加流程；
- 新后台任务生命周期规范；
- 模块依赖声明规范；
- 模块集成定义规范；
- 数据迁移规范；
- 前后端模块注册规范；
- Base contract 变更流程。

### P3 验收

- 关键模块边界有自动化检查；
- 新增模块不需要修改大量无关模块；
- capability 接口可测试；
- 模块依赖图无循环；
- overlay 重建与业务质量门禁通过；
- 文档能指导后续业务模块开发。

---

## 10. 数据、权限、安全和兼容性硬约束

### 10.1 数据安全

- 停用模块不删数据、不删表、不清理附件、不删历史记录。
- 模块重新启用后，原有数据仍可访问。
- 迁移只做必要的兼容调整。
- 不修改已发布 migration。
- 不重编号已发布业务 migration。
- 新迁移必须进入 `business-overlay.json`。
- down migration 不得默认删除业务数据。
- 数据归档/清理另立任务并要求明确审批。

### 10.2 权限安全

- Base IAM/RBAC/Casbin 仍为统一权限来源。
- 模块启停不是权限控制的替代品。
- 模块停用后 API 必须返回明确不可用错误。
- 即使前端隐藏页面，也必须阻止直接 API 调用。
- 数据权限、租户隔离、部门范围不可因集成关闭而失效。
- 不允许将“BizScope 未启用”解释为“所有数据可见”。

### 10.3 配置作用域

必须明确每项配置属于：

- 实例级；
- 租户级；
- 部门级；
- 用户级。

模块启停通常属于实例级部署/产品能力配置，不应默认按租户开放。若要支持租户级功能授权，应另行定义“模块启用”与“租户可用授权”的关系。

### 10.4 配置变更与重启

首期按重启生效设计：

- 保存 desired state；
- 增加配置版本；
- 标记 restart required；
- 当前 runtime state 不伪装成新状态；
- 重启后校验实际装配结果；
- 失败保留诊断信息。

### 10.5 安全默认值

- 首次升级时默认配置必须保持当前生产行为，不得意外关闭已有模块。
- 新增模块默认是否启用需由发布说明和迁移策略决定。
- 可选集成的默认状态必须兼容现有功能。
- 不能因缺少配置就静默采用更宽松的数据访问策略。
- 密钥、密码、Token、私钥不得写入模块 Catalog 或普通设置字段。

---

## 11. 测试计划

### 11.1 单元测试

- 模块 Catalog 唯一性；
- 依赖图拓扑排序；
- 循环依赖识别；
- 必需依赖校验；
- 可选集成校验；
- 禁用不可停用模块；
- 状态转换；
- 配置版本变更；
- 启动失败回滚；
- Stop 幂等；
- 脱敏错误信息。

### 11.2 后端集成测试

至少覆盖：

| 场景                          | 预期                                  |
| ----------------------------- | ------------------------------------- |
| 默认配置                      | 当前功能保持                          |
| CMDB 开、BizScope 开          | 现有主机归属功能正常                  |
| CMDB 开、BizScope 关          | CMDB 核心资产功能正常                 |
| K8s 开、CMDB 关               | K8s 核心能力正常，CMDB 扩展受控不可用 |
| K8s 开、BizScope 关           | 不破坏数据权限                        |
| Service 开、K8s 关            | 非 K8s 实例能力按设计可用             |
| Deployment 开、Service 关     | 启动前依赖校验阻止                    |
| File Distribution 开、CMDB 关 | CMDB 目标集成关闭，核心行为按设计     |
| CICD 开、ArgoCD 未配置        | 状态明确，不泄露密钥                  |
| 任一模块初始化失败            | 不留下半启动服务                      |
| 模块停用                      | 不删数据、不启动后台任务              |
| 模块重新启用                  | 历史数据和功能恢复                    |

### 11.3 生命周期测试

- Start 成功；
- Start 失败；
- 部分子任务启动后失败；
- Stop 正常；
- Stop 超时；
- 重复 Stop；
- 多模块逆序停止；
- context cancel；
- goroutine 泄漏检查；
- race detector。

### 11.4 前端测试

- 模块列表状态展示；
- desired/runtime 状态区分；
- 依赖错误提示；
- 启停确认；
- 重启提示；
- 集成开关；
- 权限不足；
- API 403；
- 模块停用后旧 URL；
- 模块状态刷新；
- 页面隐藏与后端安全一致。

### 11.5 质量门禁

以仓库现有真实脚本为准，至少执行并报告：

- `npm run test:business-overlay`
- `npm run check:business-overlay`
- `npm run check:shared-design-contract`
- Go `go list -buildvcs=false -mod=readonly -deps -test ./...`
- Go unit/integration tests；
- Windows/目标环境下 `go test -race ./...`（按仓库既定要求启用 CGO）；
- frontend lint；
- frontend type-check；
- frontend build；
- 相关 Playwright smoke；
- SonarCloud / CI 质量门禁。

如果命令名称或脚本已变化，以当前仓库 `package.json`、Makefile、CI workflow 为准，先报告差异，不得编造“已通过”。

---

## 12. 实施阶段与任务依赖

| 阶段 | 内容                                                | 优先级 | 前置条件 | 交付               |
| ---- | --------------------------------------------------- | ------ | -------- | ------------------ |
| A    | 只读仓库基线和模块盘点                              | P0     | 无       | 基线、清单         |
| B    | 依赖矩阵、生命周期、前后端注册审查                  | P0     | A        | 依赖和生命周期报告 |
| C    | ADR 与目标架构决策                                  | P0     | B        | ADR-001~004        |
| D    | Module Catalog、状态、集成配置设计                  | P1     | C        | 数据模型/API 设计  |
| E    | Ops 设置入口、权限、审计                            | P1     | D        | 可管理模块配置     |
| F    | 组合根和生命周期改造                                | P1     | D        | 配置驱动装配       |
| G    | CMDB/BizScope 解耦                                  | P1     | B、C、F  | CMDB 独立运行      |
| H    | K8s/CMDB 子能力解耦                                 | P2     | G、F     | K8s 核心独立运行   |
| I    | Service/Deployment/Observability/FileDist/CICD 治理 | P2     | B、F     | 可选依赖和降级     |
| J    | 自动化边界门禁与文档                                | P3     | G~I      | 长期治理能力       |

**不得跨阶段跳过验收。** 如果 P0 发现当前代码与任务书描述不一致，先更新任务书/ADR，再实施，不得机械照搬示例。

---

## 13. 编码工具执行规则

### 13.1 必须遵守

1. 先读取真实代码，不得凭任务书示例推断实现。
2. 先只读摸底，P0 未验收不得改业务代码。
3. 不得大规模移动目录。
4. 不得新建与现有机制重复的 Module Registry、DI Container、Plugin Framework。
5. 不得将 `system/dynamicmodule` 用作 Ops 业务模块启停。
6. 不得在 Ops 中复制 Base 系统设置、IAM、审计、权限和公共 UI。
7. 不得直接修改 Base-owned 文件；需要 Base 改造时先形成 Base 任务。
8. 不得绕过 `business-overlay.json` 和 overlay generator。
9. 新增迁移必须遵守 Ops 业务迁移登记规范。
10. 不得把可选依赖简单改为 nil 而不处理调用点。
11. 不得用空实现返回成功来掩盖依赖关闭。
12. 不得因为模块停用删除数据。
13. 不得让后台 goroutine 脱离模块生命周期。
14. 不得只隐藏前端菜单而不保护 API。
15. 不得声称未执行的测试已通过。

### 13.2 每阶段提交要求

每个阶段完成后必须提供：

- 修改文件清单；
- 每个文件修改原因；
- 新增文件的 overlay 所有权确认；
- DB migration 说明；
- API/权限/菜单变化；
- 兼容性说明；
- 测试命令和真实结果；
- 未解决问题；
- 回滚方式；
- Git diff 摘要。

每个阶段独立提交，避免一个巨型 PR 混合所有模块。

### 13.3 禁止行为

- 未经 P0 证据直接拆分 CMDB/K8s；
- 以“架构更优雅”为理由重写所有模块初始化；
- 用反射扫描目录动态加载模块；
- 把每个子目录都变成开关；
- 在设置页面中堆积所有模块的业务参数；
- 为了模块独立而破坏业务数据归属；
- 为了让测试通过而删除原有安全校验；
- 通过修改 Base 快照绕过 Foundation Release；
- 未经确认执行生产数据迁移或清理。

---

## 14. 最终验收标准

当以下条件全部满足，才可认为本轮模块化治理完成：

### 架构

- [ ] Ops 仍遵循 Base Foundation Release + Business Overlay。
- [ ] 所有业务模块有清晰所有权和稳定 ID。
- [ ] 内部支撑目录不被错误暴露为用户可启停模块。
- [ ] 模块依赖图有代码证据、无循环依赖。
- [ ] 跨模块数据访问通过 capability 契约。
- [ ] 组合根只负责装配，不承载业务逻辑。

### 模块治理

- [ ] 模块启停与模块集成是两个独立维度。
- [ ] desired state 与 runtime state 分离。
- [ ] 依赖在保存和启动时都校验。
- [ ] 不满足依赖时给出明确错误。
- [ ] 首期启停重启生效，页面准确提示。
- [ ] 停用不删数据、不删表、不删源码。

### 业务解耦

- [ ] CMDB 核心资产管理不强制依赖 BizScope（以 P0 验收范围为准）。
- [ ] BizScope 关闭不破坏租户、部门、数据权限。
- [ ] K8s 核心功能不因 CMDB 关闭而整体失效（以 P0 确认范围为准）。
- [ ] K8s 主机安装等 CMDB 扩展能力依赖明确。
- [ ] Service/Deployment 等强依赖有清晰声明。
- [ ] 可选集成关闭后子能力行为明确。

### 生命周期

- [ ] 所有后台任务由模块生命周期管理。
- [ ] 初始化失败能清理已启动资源。
- [ ] Stop 幂等且可等待退出。
- [ ] Base Shutdown Hook 正常工作。
- [ ] 无明显 goroutine 泄漏和 race 问题。

### 平台集成

- [ ] 使用 Base 权限、菜单、审计和设置契约。
- [ ] Ops 设置入口不复制 Base System Settings。
- [ ] 前端模块状态与后端实际状态一致。
- [ ] 直接 API 请求不能绕过模块启停状态。
- [ ] 敏感配置不进入普通配置和日志。

### 工程质量

- [ ] overlay 重建检查通过。
- [ ] Go 依赖加载和测试通过。
- [ ] 前端 lint/type-check/build 通过。
- [ ] 关键业务 smoke 通过。
- [ ] Sonar/CI 质量门禁通过。
- [ ] 文档、ADR、模块清单与代码一致。

---

## 15. 本轮建议的实际执行顺序

**不要一开始就写代码。**

建议先把本任务交给编码工具，只执行：

1. P0-1：仓库基线；
2. P0-2：模块资产清单；
3. P0-3：模块依赖矩阵；
4. P0-4：CMDB/BizScope；
5. P0-5：K8s/CMDB；
6. P0-6：生命周期；
7. P0-7：前后端注册；
8. P0-8：配置边界；
9. P0-9：ADR。

审查结果通过后，再从 P1-1 开始实施。

**第一阶段的成功标准不是代码改了多少，而是把“哪些模块能独立运行、哪些能力只是可选集成、哪些依赖是业务上不可拆的”用真实代码证据讲清楚。**
