# Pantheon Ops 业务模块命名、导航信息架构与跨模块关联调整方案

> **文档类型**：架构审查结论 + 可执行实施任务书  
> **版本**：V1.0  
> **审查基线**：`duanxldragon/pantheon-ops` `main`，commit `16d4cb07ec2d00ac0f0bafa80b8c4b93b3a63c94`  
> **基线时间**：2026-12-29  
> **实施方式**：由编码工具按阶段执行；未经维护者确认不得直接修改生产数据、Base 仓库或发布环境  
> **核心范围**：业务模块命名、模块治理 ID、菜单分组、路由/权限兼容、模块间能力关联、迁移和验收

---

# 1. 执行摘要

本次不是一次简单的菜单改名，而是一次**业务模块身份与导航信息架构的规范化调整**。

审查确认，当前 Pantheon Ops 已经具备较完整的模块化单体基础：

- 后端通过 `backend/modules/business/opsinit` 作为组合根装配业务模块。
- `modulegovernance` 已维护内置模块目录、模块启停、依赖校验和可选集成配置。
- `business-overlay.json` 维护业务代码、迁移和前端模块的 Overlay 装配。
- 前端业务模块通过 `defineModule` 注册路由、菜单、权限和 i18n namespace。
- 菜单系统已支持 `M`（目录）、`C`（页面）、`F`（按钮/动作权限）三类节点。
- 跨模块主要通过 `business/capability` 和各模块 Reader/Capability 进行协作。

因此，不应推倒现有模块治理体系，也不应把 CMDB、Kubernetes、Applications、Deploy、GitOps 等代码合并成几个大模块。

真正需要处理的是：

1. 当前业务模块 `Service` 与前后端工程中的 `service` 分层概念重名，造成目录、包名、注册名、依赖接口和 AI 编码上下文歧义。
2. 当前菜单基本以业务模块为一级入口，用户工作场景与代码模块边界绑定过紧。
3. 当前模块 ID、菜单 `module` 字段、模块治理状态、集成 ID、能力标识、权限 key、API 路径、i18n namespace 中都存在 `service` 字符串，但它们并非同一种语义，不能全局替换。
4. 当前业务关联关系已有真实实现，但有少量跨模块私有表读取和具体实现依赖，需要纳入关联边界治理。
5. 新菜单必须支持模块独立启停、角色授权和空目录自动隐藏，不能把菜单分组归属到某一个具体业务模块。

## 1.1 最终决策建议

| 领域                                    | 最终建议                                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Service 业务模块                        | **正式更名为 Applications**                                                                        |
| 后端目录                                | `backend/modules/business/applications`                                                            |
| 前端目录                                | `frontend/src/modules/business/applications`                                                       |
| 前端模块导出                            | `ApplicationsModule`                                                                               |
| 新模块治理 ID                           | `business.applications`                                                                            |
| 中文菜单                                | **应用管理**                                                                                       |
| 英文菜单                                | **Applications**                                                                                   |
| Service 业务实体                        | 保留“业务服务 / Business Service”概念，不做机械替换                                                |
| Service Instance                        | 保留“服务实例”概念                                                                                 |
| Go/前端内部 service 层                  | 继续使用 `service` / `services`，它们是工程分层，不是业务模块                                      |
| 原 `business.service`                   | 作为迁移兼容 ID，迁移完成后仅保留兼容读取/历史映射                                                 |
| 原 `business:service:*` 权限            | **暂时保留**，避免角色授权失效                                                                     |
| 原 `/business/service` API              | **暂时保留**，作为既有 API 契约                                                                    |
| 原 `/business/service-catalog` 页面路径 | 可暂时保留，避免书签和历史链接失效                                                                 |
| BizScope 中文名称                       | 建议从「业务域」改为 **业务范围**，英文继续 `Business Scope`；不建议未经模型验证改成 Business Unit |
| 菜单分组                                | 采用系统菜单 `M` 目录节点，不创建新的业务模块来承载分组                                            |
| 业务模块边界                            | 保持独立；菜单分组不等于模块合并                                                                   |

## 1.2 本次必须坚持的边界

- 不合并业务模块。
- 不重命名数据库业务表。
- 不修改已有业务对象的 JSON 字段和 API DTO 契约。
- 不删除或重建已有菜单记录。
- 不重置用户角色、菜单授权和权限配置。
- 不把所有 `service` 字符串批量替换成 `applications`。
- 不为了新菜单在 Base 中引入一套平行模块系统。
- 不把 `ModuleGovernance` 当成业务导航分组管理器。
- 不让 CMDB、BizScope、Kubernetes、Applications、Deploy、Observability 之间产生新的强制循环依赖。

---

# 2. 审查基线与真实代码事实

## 2.1 基线说明

本次以 GitHub `main` 最新可见提交为审查基线：

`16d4cb07ec2d00ac0f0bafa80b8c4b93b3a63c94`

提交信息：`feat(business): close residual roadmap gaps (F6/F7/MOD-007/RC1) (#323)`。

本次重点读取和交叉检索了：

- `backend/modules/business/service/module.go`
- `backend/modules/business/service/seed.go`
- `backend/modules/business/service/capability.go`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/opsinit/module_plan.go`
- `backend/modules/business/modulegovernance/catalog.go`
- `backend/modules/business/modulegovernance/integration.go`
- `backend/modules/business/bizscope/module.go`
- `backend/modules/business/deploy/deploy.go`
- `frontend/src/modules/business/service/index.ts`
- `frontend/src/modules/business/index.ts`
- `frontend/src/modules/businessOverlay.ts`
- `business-overlay.json`
- `docs/architecture/module-governance/module-inventory.md`
- `docs/architecture/module-governance/module-dependency-matrix.md`
- `docs/designs/NAVIGATION_IA_STRATEGY.md`
- `docs/reviews/roadmap-2026-12/S1-ARCHITECTURE-AUDIT.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`

注意：历史架构审查文档可能以 12 月 26 日或更早 commit 为基线。对于历史问题，本方案要求执行者在实施前对当前 HEAD 复核，不得把旧报告中的 open 状态直接当作当前事实。

## 2.2 Service 模块的真实状态

当前 Service 并非一个通用后端 service layer，而是一个完整业务目录模块：

- 应用（Application）
- 业务服务（Service）
- 服务实例（Service Instance）
- 实例目标解析（VM/CMDB Host 或 Kubernetes Workload）
- 实例状态管理和生命周期变更
- 与 Deploy 的部署引用、状态回写和删除保护

当前主要实现位置：

```text
backend/modules/business/service/
frontend/src/modules/business/service/
```

后端模块入口：

```go
const serviceModuleKey = "business.service"

func InitServiceModule(
    r *gin.RouterGroup,
    db *gorm.DB,
    deps Dependencies,
) Reader
```

前端入口：

```ts
export const ServiceModule = defineModule({
  name: "service",
  scope: "business",
  // routes / menus / permissions / i18nNamespaces
});
```

前端聚合注册还在以下文件中显式引用 `ServiceModule`：

- `frontend/src/modules/business/index.ts`
- `frontend/src/modules/businessOverlay.ts`
- `business-overlay.json`

当前模块 ID 还被以下机制使用：

- `modulegovernance/catalog.go`
- `modulegovernance/integration.go`
- `opsinit/module_plan.go`
- `opsinit/opsinit.go`
- `system_menu.module`
- 模块治理持久化状态
- 模块集成配置
- 依赖关系和启停验证
- 测试、脚本和架构文档

**结论：只改菜单名称不能解决问题；只改目录名称也不够。必须同步治理 ID、前后端模块注册、依赖引用和持久化兼容。**

## 2.3 当前 Service 菜单和 API 不是同一条路径

当前菜单路径：

```text
/business/service-catalog
/business/service-catalog/applications
/business/service-catalog/services
/business/service-catalog/instances
```

当前 API group：

```text
/business/service
```

当前前端菜单使用 `business:service:list`，动作权限使用：

```text
business:service:view
business:service:create
business:service:update
business:service:delete
```

这几个路径/标识分别属于导航、API、页面权限和动作权限。它们不应该被当作一个字符串统一替换。

## 2.4 Service 模块还拥有真实业务数据

当前数据对象至少包括：

- `biz_application`
- `biz_service`
- `biz_service_instance`

`biz_service` 对应的是应用下面的业务服务实体，不是后端工程里的 service 层。

因此：

- 业务模块应改名为 Applications。
- 数据表暂时保留原名。
- 业务服务实体可以继续叫 Service，必要时在 Go 类型/API 文档中使用 `BusinessService` 消除歧义。
- 服务实例继续叫 Service Instance。
- Kubernetes 的 Service 继续明确为 Kubernetes 原生资源。

## 2.5 模块治理已有稳定 ID 和集成目录

当前治理目录中定义：

```text
business.cmdb
business.bizscope
business.k8s
business.service
business.deploy
business.filedist
business.observability
business.cicd
```

当前 Service 相关集成 ID：

```text
service.k8s.target
service.cmdb.host
service.bizscope.scope
deploy.service.state
```

这些 ID 不只是代码常量。集成状态、模块状态和依赖校验均围绕它们工作。重命名必须有数据库兼容迁移。

## 2.6 当前菜单系统支持目录节点

仓库现有导航规范 `docs/designs/NAVIGATION_IA_STRATEGY.md` 已定义：

| 菜单类型 | 含义                            |
| -------- | ------------------------------- |
| `M`      | 目录节点，不承载页面业务逻辑    |
| `C`      | 页面节点，具备路由和页面权限    |
| `F`      | 按钮/动作权限，不参与侧边栏导航 |

因此，资源管理、应用交付等分组应使用 `M`，不应新增一个假的 `ResourceModule` 或 `ApplicationDeliveryModule` 来装菜单。

---

# 3. 业务模块命名规范

## 3.1 推荐模块清单

| 业务能力                 | 当前内部名称  | 推荐业务模块名称         | 推荐模块 ID                 | 中文导航     |
| ------------------------ | ------------- | ------------------------ | --------------------------- | ------------ |
| 资产管理                 | CMDB          | CMDB                     | `business.cmdb`             | CMDB         |
| 业务范围与环境           | BizScope      | BizScope（暂保留内部名） | `business.bizscope`         | 业务范围     |
| 应用、业务服务、实例目录 | Service       | **Applications**         | **`business.applications`** | **应用管理** |
| 部署编排与执行           | Deploy        | Deploy                   | `business.deploy`           | 部署管理     |
| Kubernetes 管理          | K8s           | Kubernetes               | `business.k8s`              | Kubernetes   |
| ArgoCD 集成              | CICD          | CICD（内部暂保留）       | `business.cicd`             | GitOps       |
| 监控、告警、日志、追踪   | Observability | Observability            | `business.observability`    | 可观测性     |
| 文件库与分发             | Filedist      | File Distribution        | `business.filedist`         | 文件管理     |

内部支撑包继续保留，不作为用户可启停业务模块：

- `credential`
- `secrets`
- `metrics`
- `capability`
- `shared`
- `opsinit`
- `modulegovernance`

## 3.2 为什么选 Applications

候选名称比较：

| 候选                 | 结论     | 原因                                                             |
| -------------------- | -------- | ---------------------------------------------------------------- |
| `Applications`       | **采用** | 能覆盖应用、业务服务和服务实例，名称简短，适合模块身份           |
| `AppCatalog`         | 不优先   | 偏目录实现细节，未来若加入应用关系、拓扑和生命周期能力，名称略窄 |
| `ApplicationCatalog` | 不采用   | 太长，不适合侧边栏和模块标识                                     |
| `Services`           | 不采用   | 与 Go/前端 service 层及 Kubernetes Service 混淆                  |
| `Workloads`          | 不采用   | 偏运行时工作负载，无法准确覆盖应用和业务服务目录                 |
| `ServiceManagement`  | 不采用   | 继续保留 Service 命名冲突                                        |

## 3.3 命名层级必须区分

推荐命名：

```text
业务模块：Applications
模块 ID：business.applications
后端目录：business/applications
前端目录：business/applications
前端模块导出：ApplicationsModule

业务对象：
  Application
  BusinessService（建议逐步明确类型名）
  ServiceInstance

后端工程分层：
  handler/
  service/       # 如果现有模块内部继续使用该分层，可以保留
  repository/
  model/
  capability/

前端工程分层：
  pages/
  components/
  services/      # API 调用层，继续保留
  hooks/
```

重要约束：

- 顶层业务模块目录不能继续叫 `service`。
- 前端模块不能继续导出 `ServiceModule`。
- 后端业务模块入口不能继续叫 `InitServiceModule`。
- 后端 `service` 层和前端 `services` API 层不需要改名。
- 不得将 `biz_service` 表名机械改为 `biz_business_service`。
- 不得将 Kubernetes `Service` 类型重命名为 Applications。

## 3.4 Go 类型和接口命名

建议分两步处理。

### 第一阶段：模块迁移必须完成

- `package service` → `package applications`
- `InitServiceModule` → `InitApplicationsModule`
- `serviceModuleKey` → `applicationsModuleKey`
- `ServiceModule` → `ApplicationsModule`
- `moduleIDService` → `moduleIDApplications`
- `moduleService` → `moduleApplications`
- 组合根变量 `opsservice` → `opsapplications`
- 组合根函数 `initServiceModule` → `initApplicationsModule`

### 第二阶段：业务接口语义清晰化

当前 `service.Reader` 对外提供：

```go
GetApplication(...)
GetService(...)
GetInstance(...)
```

建议演进为：

```go
type CatalogReader interface {
    GetApplication(...)
    GetBusinessService(...)
    GetServiceInstance(...)
}
```

如果为了兼容不适合直接改变方法名，可先保留旧方法并增加更明确的包装接口/别名。

建议对外能力名称：

```text
ApplicationCatalogReader
BusinessServiceReader
ServiceInstanceReader
ServiceInstanceStateApplier
ServiceInstanceReferenceReader
```

注意：`ServiceInstanceStateApplier` 中的 Service 是业务实体 Service Instance，不是模块名，因此可以保留。不要为了消除模块重名，把所有领域概念都改成 Application。

---

# 4. 模块 ID、权限、API 和持久化兼容策略

这是本次改造风险最高的部分，必须单独设计迁移，不能批量替换。

## 4.1 标识分类与处理决策

| 标识                 | 当前值                              |     是否更名 | 处理方式                                    |
| -------------------- | ----------------------------------- | -----------: | ------------------------------------------- |
| 业务模块目录         | `business/service`                  |           是 | 迁移为 `business/applications`              |
| 前端模块 name        | `service`                           |           是 | 改为 `applications`                         |
| 前端模块导出         | `ServiceModule`                     |           是 | 改为 `ApplicationsModule`                   |
| 模块治理 ID          | `business.service`                  |           是 | 迁移到 `business.applications`              |
| `system_menu.module` | `business.service`                  |           是 | 保留 menu ID，事务更新 module 字段          |
| 菜单标题 i18n key    | `operations.service.menu`           |     建议迁移 | 新增 Applications key，旧 key 保留兼容      |
| 页面权限             | `business:service:list`             | **暂不更名** | 保留现有授权                                |
| 动作权限             | `business:service:*`                | **暂不更名** | 保留现有授权                                |
| API 路径             | `/business/service`                 | **暂不更名** | 保留 v1 契约                                |
| 前端页面路径         | `/business/service-catalog`         |     暂不更名 | 保留书签和历史路由                          |
| 路由名称             | `service-list` 等                   |     可分阶段 | 优先保留；若更名必须更新全部引用            |
| 数据表               | `biz_application` 等                |   **不更名** | 数据模型保持兼容                            |
| 错误码               | `business.service.*`                | **暂不更名** | 属于已有错误契约                            |
| i18n namespace       | `business.service`                  |     暂不删除 | 新旧 namespace 双读/过渡                    |
| 集成 ID              | `service.*`、`deploy.service.state` |           是 | 新 ID + 旧 ID 迁移映射                      |
| 能力 key             | `service.reader` 等                 |     建议更名 | 新能力 key，兼容旧 provider 映射            |
| 测试 scope           | `service`                           |           是 | 新增 `applications` scope，必要时保留旧别名 |

## 4.2 模块治理 ID 迁移

新旧映射：

```text
business.service  -> business.applications
```

涉及至少：

- `modulegovernance/catalog.go`
- `opsinit/module_plan.go`
- `opsinit/opsinit.go`
- `biz_ops_module_state`
- `system_menu.module`
- 模块治理测试、脚本和文档

迁移要求：

1. 先检查 `biz_ops_module_state` 的真实 schema 和唯一键。
2. 检查是否存在旧 ID 与新 ID 同时存在的情况。
3. 仅有旧记录时，更新为新 ID，保留 desired state、version、时间、操作者等字段。
4. 新旧记录同时存在且状态一致时，按明确规则合并，不能重复产生模块状态。
5. 新旧记录状态冲突时，迁移必须失败并输出可操作诊断，不允许静默选择 enabled 或 disabled。
6. 保留审计历史，不要重写历史审计事件；查询展示层可将旧 ID 映射为新名称。
7. 新代码在过渡期能够识别旧 ID，避免升级过程因历史状态无法解析而错误启用模块。
8. 提供可验证的 down migration 或等效回滚脚本，支持回滚旧版本前恢复旧 ID。

**模块启停状态必须保持原值。** 禁用状态不能因为重命名被重置为默认启用。

## 4.3 集成 ID 迁移

建议新 ID：

| 旧 ID                    | 新 ID                         |
| ------------------------ | ----------------------------- |
| `service.k8s.target`     | `applications.k8s.target`     |
| `service.cmdb.host`      | `applications.cmdb.host`      |
| `service.bizscope.scope` | `applications.bizscope.scope` |
| `deploy.service.state`   | `deploy.applications.state`   |

同时更新：

- `modulegovernance/integration.go`
- `opsinit` 中 integration checker
- `biz_ops_integration_state` 持久化记录
- `SourceModule` / `TargetModule`
- 依赖校验和集成设置 API
- 测试、文档、诊断输出

迁移要求与模块 ID 相同：

- 迁移前检查新旧 ID 冲突。
- 保留原 enabled 状态、配置版本和验证状态。
- 冲突时 fail-closed 并中止迁移。
- 保留审计历史。
- 支持回滚。
- 新代码可以读取历史 ID，但只对外写入 canonical 新 ID。

`cicd.argocd.reconcile` 等非 Service 集成不在本次更名范围。

## 4.4 权限 key 暂时不改

继续使用：

```text
business:service:list
business:service:view
business:service:create
business:service:update
business:service:delete
```

原因：

- 权限 key 已进入菜单、角色授权、权限路由注册、测试和用户配置。
- 改权限 key 的风险远高于改模块身份。
- 模块 ID 和权限 ID 不要求同名。

后续若要统一改为 `business:applications:*`，必须另建权限迁移任务，不能混在本次重命名中。

## 4.5 API 路径暂时保留

当前 API group：

```text
/business/service
```

本次建议保留，不要求立即新增 `/business/applications`。

理由：

- API 路径是外部契约，不等同于代码包名。
- 先完成模块身份规范化，避免同时改变 API、权限、菜单、客户端。
- 如果未来确实要统一 API 命名，可新增 `/business/applications` canonical group，旧路径继续 alias 一段兼容期，并验证两条路径走相同 tenant、DataScope、RBAC 和审计中间件。

禁止通过简单复制 handler 的方式创建第二套权限绕过路径。

## 4.6 前端路由兼容

建议第一阶段继续保留：

```text
/business/service-catalog
/business/service-catalog/applications
/business/service-catalog/services
/business/service-catalog/instances
```

菜单展示名称改为「应用管理 / Applications」即可。

如果未来改成 `/business/applications`：

- 新路径作为 canonical。
- 旧路径使用 redirect/alias。
- 保留 `activeMenu`、面包屑、Tab 缓存和权限检查。
- 不允许旧路径绕过新路径的权限守卫。
- 更新全局搜索、深链接、测试和用户手册。

## 4.7 i18n 和错误码

当前 `business.service.*` 已经用于业务错误、验证错误和页面提示。不要在目录重命名时批量更换错误码。

建议：

- 新菜单标题使用 `operations.applications.menu`。
- 新模块页面文案可逐步使用 `business.applications.*`。
- 历史错误码 `business.service.*` 保留。
- 过渡期前端可同时声明旧、新 namespace，或在资源加载层提供明确 alias。
- 5 个 locale（仓库实际启用的语言）都必须同步。
- 删除旧 namespace 前先确认数据库 `system_i18n`、前端资源、服务端错误映射、测试和外部客户端不再依赖。

---

# 5. 菜单信息架构规划

## 5.1 菜单目标

从“一个业务模块对应一个一级菜单”调整为：

**业务模块独立注册功能入口，导航体系按用户工作场景组织入口。**

模块仍然是独立治理单元；菜单分组只是用户界面组织方式。

## 5.2 推荐菜单树

```text
资源管理                         [M]
├── CMDB                         [C]
│   ├── 主机管理
│   ├── 主机分组
│   ├── 标签管理
│   ├── 脚本管理
│   ├── 计划任务
│   ├── Agent 管理
│   └── 其他现有 CMDB 页面
│
└── Kubernetes                   [C]
    ├── 集群管理
    ├── 集群访问控制
    ├── 集群同步
    ├── 工作负载
    ├── Service 资源
    ├── Ingress
    ├── 存储管理
    ├── 备份管理
    └── 其他现有 K8s 页面

应用交付                         [M]
├── 应用管理                     [C] Applications
│   ├── 应用
│   ├── 业务服务
│   └── 服务实例
│
├── 部署管理                     [C] Deploy
│   ├── 部署包
│   ├── 部署模板
│   ├── 部署任务
│   └── 部署凭据
│
└── GitOps                       [C]
    └── ArgoCD 应用

可观测性                         [C 或现有模块根节点]
├── 监控中心
├── 告警中心
├── 日志检索
└── 链路追踪

业务范围                         [C]
├── 业务范围管理
├── 主机归属
└── 环境管理

文件管理                         [C]
├── 文件库
└── 文件分发

平台治理                         [现有系统区域]
└── 模块治理
```

说明：

- `[M]` 是纯目录，不是业务模块，不拥有业务数据或业务 API。
- `[C]` 是实际页面入口。
- CMDB、Kubernetes、Applications、Deploy、CICD、Observability、BizScope、Filedist 仍是独立业务模块。
- `ModuleGovernance` 仍是平台治理能力，不应混入普通运维工作菜单。
- 可观测性、业务范围、文件管理如果现有模块已经有完整根节点，不必额外再套一层同名目录，避免出现“可观测性 → 可观测性”的重复导航。

## 5.3 目录节点的所有权

这是本次菜单改造的关键设计。

禁止：

- 将「资源管理」目录节点的 `module` 设置为 `business.cmdb`。
- 将「应用交付」目录节点的 `module` 设置为 `business.applications`。
- 将目录节点归属到任意一个子模块。

否则，当 CMDB 或 Applications 被关闭时，可能导致其他仍启用模块的菜单一并隐藏。

建议增加一个纯导航 owner，例如：

```text
business.navigation
```

它只负责分组节点，不进入业务模块启停 Catalog，不提供 API，不拥有业务表，不作为可选依赖。

如果 Base 的 `system_menu.module` 校验不允许此类 pseudo owner，则由执行者先检查 Base 的菜单契约，采用兼容现有约束的 central navigation owner；不得擅自把目录节点归属到某个真实业务模块。

## 5.4 菜单 seed 实施机制

当前各模块自行 seed 根菜单，建议改为：

1. 由导航装配层先创建/更新目录节点（`M`）。
2. 业务模块仍然拥有自己的 `C` 和 `F` 菜单。
3. 各业务模块通过 `ParentPath` 或明确的 `navigationGroup` 元数据将自己的根菜单挂到目录节点。
4. 子模块不 import 其他业务模块。
5. 导航目录 seed 必须幂等。
6. 所有业务菜单仍由原模块 seed 负责，保留原菜单 ID。
7. 目录节点不得承载页面权限或动作权限。
8. 菜单分组的排序统一在导航配置中定义，模块内部子菜单排序仍由各模块负责。

建议导航分组映射：

| 导航分组 | 子模块                     |     分组排序 |
| -------- | -------------------------- | -----------: |
| 资源管理 | CMDB、Kubernetes           |            1 |
| 应用交付 | Applications、Deploy、CICD |            2 |
| 可观测性 | Observability              |            3 |
| 业务范围 | BizScope                   |            4 |
| 文件管理 | Filedist                   |            5 |
| 平台治理 | ModuleGovernance           | 业务菜单之后 |

如果单模块组不需要额外的 `M` 节点，可继续使用模块现有根页面作为入口。

## 5.5 空目录与权限规则

目录节点必须满足：

- 只有存在至少一个当前用户有权限且模块已启用的子页面时才显示。
- 所有子模块禁用或用户没有任何子页面权限时，目录节点自动隐藏。
- 目录节点本身不作为权限绕过入口。
- 子页面的 `pagePerm` 和 `F` 动作权限仍由原模块控制。
- 不能因为父级目录变化而给用户新增权限。
- 模块禁用时继续由 `hideDisabledModuleMenus` 或等价机制隐藏该模块菜单。
- 模块重新启用时原菜单 ID 和角色授权恢复，不创建重复菜单。

需要同时验证后端返回菜单树和前端菜单树的行为，不能只靠 CSS 隐藏空目录。

---

# 6. 业务模块职责与关联设计

## 6.1 业务关系总览

```text
                         ┌────────────────────┐
                         │      BizScope      │
                         │  业务范围 / 环境    │
                         └─────────┬──────────┘
                                   │ 可选归属/环境
                 ┌─────────────────┼─────────────────┐
                 │                 │                 │
                 ▼                 ▼                 ▼
              CMDB              Kubernetes       Applications
           主机/资产/分组       集群/Workload      应用/业务服务/实例
                 │                 │                 │
                 │                 └──────┬──────────┘
                 │                        │ 实例目标解析
                 └──────────────┬─────────┘
                                ▼
                              Deploy
                         部署任务/执行/回写

      FileDist ──可选引用──> CMDB 目标选择
      Observability ──可选关联──> CMDB / BizScope / Applications / K8s
      GitOps ──独立管理──> ArgoCD Application
```

这张图表达的是能力关联，不代表模块之间共享数据库模型或互相直接调用具体实现。

## 6.2 CMDB

**职责：** 基础设施资产的权威所有者。

负责：

- 主机
- 主机分组
- 标签
- Agent
- 脚本与计划任务
- 远程运维、录屏、文件和命令能力
- 主机生命周期和资产状态

提供能力：

- `CMDBHostReader`
- 主机目标选择能力
- 主机归属/引用检查能力
- 远程执行相关能力（按现有接口）

关联原则：

- CMDB 不强制依赖 BizScope。
- 未启用 BizScope 时，主机 CRUD、分组、标签和基础资产能力仍可使用。
- 主机归属 BizScope 是可选集成。
- Applications 的 VM 服务实例可引用 CMDB 主机。
- Deploy 的目标主机选择和执行依赖 CMDB 能力。
- FileDist 可选择性使用 CMDB 主机作为分发目标。
- Observability 可选择 CMDB 主机作为监控目标。

禁止 Applications 或 Deploy 直接读写 CMDB 私有表。

## 6.3 BizScope：业务范围与环境

当前真实模型包含：

- `biz_business_scope`
- `biz_business_environment`
- `BusinessScopeID`
- `Environment` 等业务归属字段

它不是 DDD Bounded Context，也不应简单改名为 Domain。

**推荐中文展示：业务范围；英文：Business Scope。**

不建议直接使用 Business Unit，除非后续模型明确引入组织单元、部门层级和组织归属语义。

职责：

- 业务范围定义
- 环境定义
- 业务范围与主机的归属关系
- 为其他模块提供范围和环境解析
- 业务范围引用保护

关联：

- CMDB：主机归属业务范围（可选集成）。
- Kubernetes：集群业务范围归属（可选集成）。
- Applications：应用/服务实例的业务范围和环境解析（按现有约束）。
- Deploy：部署任务业务范围解析。
- Observability：业务范围过滤和关联。

独立性要求：

- BizScope 关闭时，CMDB 基础主机管理仍可用。
- 历史归属字段不能因模块关闭被清空。
- 依赖 BizScope 的新建/绑定操作必须明确失败，不能静默放宽数据权限。
- 业务范围删除必须检查所有权威模块中的引用，不能因模块关闭或查询失败而误删。

## 6.4 Applications：应用目录与服务实例

职责：

- Application 目录
- Business Service 定义
- Service Instance
- 服务实例目标解析
- 服务实例期望状态、观测状态、健康状态和生命周期版本
- 提供 Deploy 所需的实例读取、状态变更和引用保护能力

业务关系：

```text
Application
   └── Business Service
          └── Service Instance
                 ├── VM Target
                 │     └── CMDB Host
                 │
                 └── Kubernetes Target
                       └── Cluster / Namespace / Workload
```

当前 `InstanceRef` 已包含：

- `ServiceID`
- `ApplicationID`
- `BusinessScopeID`
- `Environment`
- `TargetType`
- `HostID`
- `K8sClusterID`
- `Namespace`
- `WorkloadKind`
- `WorkloadName`
- `DesiredState`
- `ObservedState`
- `HealthState`
- `LifecycleVersion`

必须保留互斥目标约束：

- VM 实例使用 CMDB Host 目标。
- Kubernetes 实例使用 Cluster + Namespace + Workload 目标。
- 不允许同一实例同时绑定 VM Host 和 K8s Workload。
- 目标解析必须校验租户、DataScope、业务范围和资源状态。
- 关联能力关闭时，相关目标类型操作返回稳定 `integration_disabled`，不能退化成不校验目标。

Applications 的独立性：

- 应用目录本身不要求先启用 CMDB 或 Kubernetes。
- 不需要关联运行目标的应用/业务服务目录记录可以独立维护。
- VM 目标依赖 CMDB 集成。
- Kubernetes 目标依赖 K8s 集成。
- 业务范围和环境依赖 BizScope 集成。
- 不允许因 Deploy 停用而影响应用目录 CRUD。

## 6.5 Deploy：部署编排与执行

职责：

- 部署包
- 部署模板
- 部署任务
- 部署凭据
- 目标选择
- 任务执行、状态推进、重试、取消和回滚
- 执行记录和部署历史

当前治理目录明确 Deploy 对 Service（本次更名后为 Applications）和 CMDB 有强依赖。

建议关系：

- Deploy 引用 Applications 的 Service/Instance。
- Deploy 不拥有 Application、Business Service 或 Service Instance 的数据。
- Deploy 通过 `CatalogReader` / `ServiceInstanceStateApplier` 等能力读取和回写。
- Deploy 使用 CMDB 能力解析 VM 主机和执行目标。
- BizScope 作为可选业务范围集成。
- Deploy 不直接查询 `biz_application`、`biz_service`、`biz_service_instance`。
- Applications 不反向依赖 Deploy。
- 删除 Service/Instance 时由 owner 与 Deploy 双方按现有引用保护协议协调，不能由 Deploy 私自删除应用目录数据。

如果 Deploy 被关闭：

- Applications 目录仍可使用。
- 历史部署记录和任务数据保留。
- 不启动 Deploy 后台任务。
- 不再接受新的部署操作。
- 不能影响服务实例当前状态的读取。

## 6.6 Kubernetes

职责：

- 集群
- Namespace
- Workload
- Kubernetes 原生 Service
- Ingress
- Storage
- RBAC
- 同步
- 备份
- 安装和发布相关能力

命名规范：

- 菜单中的 Kubernetes 原生对象统一使用 `Service 资源`。
- 不要使用单独的「服务管理」。
- Applications 中的「业务服务」与 Kubernetes Service 是不同实体。

关联：

- Kubernetes 可独立管理集群。
- 主机安装/远程安装能力可选使用 CMDB。
- 集群业务范围归属可选使用 BizScope。
- Applications 的 Kubernetes Service Instance 可引用 K8s Workload。
- Deploy 可以引用 Kubernetes 目标，但不能绕过 Applications 的服务实例关联规则。
- Observability 可通过 cluster、namespace、workload、pod 等资源标签建立关联。

架构整改关注：

历史 S1 审查曾指出 K8s install 直接持有具体 CMDB `*host.HostService`。执行者必须在当前 HEAD 复核该问题是否已解决；若仍存在，优先通过 capability 接口隔离，不得在模块改名过程中扩大具体实现依赖。

## 6.7 GitOps（当前 CICD 模块）

当前实际能力主要是 ArgoCD 集成、应用管理和对账，并不等同于完整 CI/CD 流水线平台。

因此：

- 用户菜单建议显示「GitOps」。
- 子菜单显示「ArgoCD 应用」。
- 内部包 `cicd`、模块 ID `business.cicd` 暂时保留。
- 不要为了显示名称改包路径和治理 ID。
- 未来加入 Jenkins/GitLab CI/流水线编排后，再评估是否扩大为「持续交付」或「CI/CD」。

GitOps 与 Deploy 的关系：

- GitOps 管理 Git 声明式期望状态和 ArgoCD 应用协调。
- Deploy 管理显式部署任务、模板、执行过程和结果。
- 两者可以关联应用，但不能混为一个执行引擎。
- 不能把 ArgoCD 的同步状态冒充 Deploy 任务状态。

## 6.8 Observability

职责：

- 监控中心
- 告警中心
- 日志检索
- 链路追踪
- 监控目标、数据源和查询入口

关联建议：

- 以统一资源标签/标识关联 CMDB Host、K8s Cluster/Namespace/Workload、Applications Service Instance。
- 业务范围过滤是可选集成。
- 主机监控目标与 CMDB 是可选集成。
- 不能要求 Applications 必须启用才能使用监控、日志和链路查询。
- 不应由 Observability 反向拥有业务应用或 CMDB 资产数据。

历史架构审查曾指出 Observability 直接 import `cmdb/host`、`bizscope` 并查询私有表。执行者必须在当前 HEAD 复核 ARCH-F-01；若仍存在，单独通过 capability/只读查询能力修复，不要把跨模块表读取当成新导航架构的正常实现。

## 6.9 FileDist

职责：

- 文件库
- 文件元数据
- 文件分发任务
- 目标选择和传输状态

关联：

- 文件库可以独立管理。
- FileDist 可以选择性通过 CMDB 选择主机目标。
- 手工目标路径必须继续执行原有授权、目标校验和 Job Authorization。
- CMDB 关闭时，CMDB 选择型目标功能明确不可用；不能绕过授权改成无约束手工目标。
- 不把 FileDist 变成 CMDB 的子模块。

## 6.10 ModuleGovernance

职责：

- 内置模块 Catalog
- 模块 desired/runtime state
- 模块依赖校验
- 可选集成开关
- 后台任务状态
- 模块治理审计

它是治理能力，不是业务模块目录分组，也不是用户业务导航的根容器。

菜单上放在平台治理/系统设置区域，不能把资源管理、应用交付等分组放进 ModuleGovernance。

---

# 7. 跨模块依赖矩阵与边界规则

## 7.1 推荐依赖矩阵

| 调用方        | 被调用方        | 能力                             | 依赖级别                      | 关闭后的预期                                  |
| ------------- | --------------- | -------------------------------- | ----------------------------- | --------------------------------------------- |
| CMDB          | BizScope        | 主机业务范围归属/筛选            | 可选                          | 主机基础管理继续；归属操作明确不可用          |
| Kubernetes    | CMDB            | 主机校验、远程安装、VM 发现      | 可选子能力                    | 集群管理继续；相关安装/发现功能不可用         |
| Kubernetes    | BizScope        | 集群业务范围归属                 | 可选                          | 不允许新建/修改带范围的关联；其他集群功能继续 |
| Applications  | CMDB            | VM Host 目标解析                 | 可选                          | 非 VM 目标和应用目录继续；VM 目标操作拒绝     |
| Applications  | Kubernetes      | K8s Workload 目标解析            | 可选                          | VM 实例和应用目录继续；K8s 目标操作拒绝       |
| Applications  | BizScope        | 业务范围/环境解析                | 可选或按具体业务规则 required | 不得静默放宽范围校验                          |
| Deploy        | Applications    | 服务实例读取、状态回写、引用保护 | **强依赖**                    | Deploy 不可启用；Applications 不受影响        |
| Deploy        | CMDB            | 主机目标解析和执行               | **强依赖**                    | Deploy 不可启用或相关执行能力不可用           |
| Deploy        | BizScope        | 部署业务范围解析                 | 可选                          | 不使用范围关联的部署仍可按既有规则工作        |
| FileDist      | CMDB            | 主机目标选择                     | 可选                          | 文件库和手工授权目标仍按安全规则运行          |
| Observability | CMDB            | 主机监控目标                     | 可选                          | 手工监控目标和其他数据源继续                  |
| Observability | BizScope        | 业务范围过滤                     | 可选                          | 不做范围过滤，但不能绕过 DataScope            |
| GitOps        | ArgoCD 外部服务 | GitOps API                       | 外部依赖                      | 连接不可用时明确报错，不影响其他模块          |

依赖矩阵以当前 `modulegovernance/catalog.go`、`integration.go`、`opsinit` 和实际调用为准。任何执行者发现代码与矩阵不一致，必须先记录差异，不得直接放宽依赖。

## 7.2 必须保持的依赖方向

推荐方向：

```text
CMDB / BizScope / Kubernetes
             ▲
             │ capabilities
             │
        Applications
             ▲
             │ Catalog + State capabilities
             │
           Deploy
```

更准确地说，模块间不通过 import 具体业务实现建立依赖，而是：

- 由 `opsinit` 组合根装配具体实现。
- 模块消费 `business/capability` 中的接口或 owner 模块导出的窄接口。
- 模块只拥有自己的表、模型和迁移。
- 通过能力契约传递必要的 DTO。
- 所有跨模块读取继续执行 tenant context、DataScope 和权限约束。

## 7.3 禁止事项

- Applications 直接查询 `biz_cmdb_host`。
- Applications 直接查询 `biz_k8s_*` 表。
- Deploy 直接查询 `biz_application` 或 `biz_service_instance`。
- Observability 直接读取其他模块私有表。
- BizScope 通过硬编码表名无限扩展引用检查。
- CMDB 为了显示业务范围而强制依赖 BizScope。
- K8s 因为菜单归入资源管理就变成 CMDB 子模块。
- Deploy 反向控制 Applications 的生命周期。
- 通过数据库外键或共享 ORM Model 把所有模块绑在一起。

## 7.4 历史审查发现需要复核的边界债务

以下问题来自历史 S1 审查，执行者必须基于当前 HEAD 重新验证：

| 历史发现                                        | 文件/位置                        | 要求                                                         |
| ----------------------------------------------- | -------------------------------- | ------------------------------------------------------------ |
| Observability 直接读取 CMDB/BizScope 私有表     | `observability/observability.go` | 当前仍存在则列为独立 P1 修复，通过 capability 解耦           |
| K8s install 持有具体 CMDB HostService           | `k8s/install`、`opsinit`         | 当前仍存在则改为窄 capability 或形成正式 ADR 例外            |
| BizScope 直接查应用/K8s/Deploy 表做删除引用检查 | `bizscope/bizscope_service.go`   | 当前仍存在则改为 owner 引用查询能力或记录明确例外            |
| OpsInit Dashboard 直接读多个模块表              | `opsinit/dashboard_provider.go`  | 当前仍存在则评估模块禁用降级，优先改为 read-model/capability |
| Deploy 对 CMDB 具体实现的直接引用               | Deploy 相关文件                  | 当前仍存在则按历史 ARCH-F-10 复核                            |

这些整改不应全部塞进本次模块改名的同一个实现提交。先复核，按 P1/P2 分拆；只有阻塞重命名安全性的项目才作为前置任务。

---

# 8. 可落地实施计划

建议使用一个 feature branch 完成跨层改造，逻辑上拆成多个阶段和提交。不要让主分支长期处于“前端已改名、后端未改名”或“模块 ID 已变、数据库迁移未就绪”的半完成状态。

## P0：实施前全仓库引用审计与迁移设计

**目标：** 建立完整的旧名称引用清单和持久化影响清单。

### 必须检查

1. 所有 `backend/modules/business/service` 路径。
2. 所有 `frontend/src/modules/business/service` 路径。
3. `ServiceModule`、`InitServiceModule`、`moduleIDService`、`moduleService`。
4. `business.service`、`service.*` 集成 ID。
5. `business:service:*` 权限 key。
6. `/business/service` API group。
7. `/business/service-catalog` 页面路由。
8. `service-list` 等 routeName。
9. `business/service/ServiceCatalog` component key。
10. `business.service` i18n namespace。
11. `business-overlay.json` 的 businessPaths、迁移清单、前端路径。
12. `modulegovernance` Catalog、Integration、ModulePlan、测试和脚本。
13. 数据库表 `biz_ops_module_state`、`biz_ops_integration_state`、`system_menu`、`system_role_menu`、`system_i18n` 的真实 schema。
14. 所有历史迁移、模块启停状态、集成状态和菜单授权数据。

### 交付物

- `service-to-applications-reference-inventory.md`
- `service-to-applications-db-migration-design.md`
- 新旧 ID 映射表
- 菜单路径和授权影响表
- 依赖/集成影响表

### P0 验收

- 旧标识引用清单完整。
- 所有持久化 ID 都有迁移策略。
- 不存在“全局替换 service”的执行计划。
- 明确回滚步骤。
- 维护者确认迁移方案后才能进入 P1。

## P1：后端 Applications 模块重命名

**目标：** 将业务模块身份和代码包从 `service` 改为 `applications`，保持领域行为不变。

### 修改范围

```text
backend/modules/business/service/
    ↓
backend/modules/business/applications/
```

同步修改：

- package 声明
- module entrypoint
- 模块常量
- 组合根 import alias
- 组合根初始化函数
- `modulegovernance` Catalog 引用
- `opsinit/module_plan.go`
- `opsinit/opsinit.go`
- Deploy 对 Reader/Capability 的引用
- CMDB 反向引用保护的接口类型（如有）
- permission route 注册入口
- 测试文件、测试 helper 和 package path
- 相关脚本 scope

### 不允许修改

- `biz_application` 等表名。
- 业务服务实体语义。
- 服务实例字段和 JSON contract。
- 原权限 key。
- 原 API group。
- tenant/DataScope 行为。
- 原业务状态机、部署引用保护和事务语义。

### 代码组织建议

可以采用：

```text
backend/modules/business/applications/
├── module.go
├── seed.go
├── handler.go
├── model.go
├── capability.go
├── permission_routes.go
├── application_service.go
├── service.go                 # 仅当其确实表达业务 Service 逻辑时保留
├── instance_service.go
├── repository/                # 如当前结构已有则按现状迁移
├── migrations/
└── ...tests
```

以上仅是语义示意。执行者必须以现有真实目录为准，不得为了套模板进行大规模文件拆分。

### P1 验收

- 后端可编译。
- Applications 模块可独立初始化。
- Deploy 仍可正确注入 Applications Reader 和状态能力。
- 模块启停行为保持一致。
- 相关 Go 测试通过。
- `go test -race` 覆盖关键 owner/Deploy 关联路径。

## P2：前端模块重命名与 Overlay 同步

**目标：** 前端模块身份和目录统一为 Applications。

### 修改范围

```text
frontend/src/modules/business/service/
    ↓
frontend/src/modules/business/applications/
```

同步修改：

- `ServiceModule` → `ApplicationsModule`
- `name: 'service'` → `name: 'applications'`
- 组件 key 从 `business/service/ServiceCatalog` 迁移为 `business/applications/ApplicationsPage` 或其他明确名称
- 前端模块聚合注册
- `businessOverlay.ts`
- `frontend/src/modules/business/index.ts`
- `business-overlay.json`
- 组件注册表
- i18n namespace 声明
- 页面、路由、菜单、权限引用
- 单元测试和 Playwright/smoke 测试路径
- 验证脚本 scope

### 页面与 Tab 名称

侧边栏：

```text
应用管理 / Applications
```

内部 Tab：

| 中文     | 英文              |
| -------- | ----------------- |
| 应用     | Applications      |
| 业务服务 | Business Services |
| 服务实例 | Service Instances |

Kubernetes 页面：

```text
Service 资源 / Service Resources
```

不得再出现一个含义不明的「服务管理」入口。

### Overlay 要求

- `business-overlay.json` 中移除旧业务源码目录声明，加入新目录。
- 迁移文件仍保持原迁移顺序和唯一性。
- 前端组件 key 注册表与菜单 component 完全一致。
- 运行 clean overlay rebuild，而不是只在当前工作树构建。
- Base 源码和 `foundation-release.lock.json` 不应被本任务擅自修改。

### P2 验收

- 前端 type-check、lint、build 通过。
- clean overlay rebuild 成功。
- 所有菜单 component key 均可解析。
- 浏览器访问应用管理三个 Tab 正常。
- 旧路径跳转和 activeMenu 高亮正常。
- 中英文切换没有原始 i18n key 泄漏。

## P3：模块治理 ID 与集成 ID 迁移

**目标：** 从 `business.service` 正式迁移到 `business.applications`。

### 修改范围

- `modulegovernance/catalog.go`
- `modulegovernance/integration.go`
- `opsinit/module_plan.go`
- `opsinit/opsinit.go`
- module governance state migration
- integration state migration
- 菜单 `module` 字段迁移
- 相关诊断、API 响应、测试和文档

### 数据迁移必须满足

1. 事务执行。
2. 迁移前检测新旧 ID 冲突。
3. 状态、版本和配置不丢失。
4. 不把 disabled 自动变成 enabled。
5. 迁移重复执行幂等。
6. 冲突时失败关闭。
7. 有可验证的 down migration。
8. 审计历史保留。
9. 迁移前后模块依赖拓扑一致。
10. `system_menu.id` 和 `system_role_menu` 不因更名重建。

### 重要顺序

- 先完成代码对新旧 ID 的兼容读取。
- 再执行数据库迁移。
- 再由新代码写入 canonical ID。
- 回滚旧版本前执行反向迁移，不能直接拿旧二进制读取新 ID 数据。

### P3 验收

- 旧模块状态能迁移到新 ID。
- 旧集成开关状态保持不变。
- 旧菜单授权保持不变。
- 冲突场景可预测失败。
- migration up/down 测试通过。
- 重复迁移不会产生重复数据。

## P4：导航分组与菜单冲突治理

**目标：** 实现模块独立、导航组合的菜单体系。

### 修改范围

- 导航分组 seed/registry
- CMDB、K8s、Applications、Deploy、CICD 菜单 ParentPath/ParentKey
- Observability、BizScope、FileDist 现有菜单根节点
- 菜单排序
- 空目录隐藏
- 前端侧边栏和面包屑
- 菜单迁移测试

### 必须实现

- `M` 类型目录节点。
- 目录节点不关联页面 component。
- 目录节点不拥有业务 pagePerm。
- 目录节点 owner 不绑定某一个子模块。
- 子模块关闭只隐藏自己的菜单。
- 目录下无可见页面时隐藏目录。
- 角色无权限时不显示空目录。
- 重新启用模块时菜单恢复。
- 旧菜单 ID、角色菜单绑定保持。

### P4 验收

使用至少以下模块组合验证：

| 场景                                       | 预期                       |
| ------------------------------------------ | -------------------------- |
| CMDB + K8s 启用                            | 资源管理目录显示两个入口   |
| 仅 CMDB 启用                               | 资源管理只显示 CMDB        |
| 仅 K8s 启用                                | 资源管理只显示 Kubernetes  |
| 两者均禁用                                 | 资源管理目录隐藏           |
| Applications + Deploy 启用                 | 应用交付目录显示两个入口   |
| Applications 禁用、Deploy 因强依赖不能启用 | 依赖校验拒绝不合法组合     |
| 用户只有 Applications 页面权限             | 应用交付目录只显示有权页面 |
| 用户没有目录下任何页面权限                 | 目录隐藏                   |
| 模块重新启用                               | 原菜单 ID 和授权恢复       |

## P5：业务关系回归与架构边界验收

**目标：** 确认模块重命名没有破坏真实业务闭环。

至少执行以下业务路径：

### 路径 A：独立 CMDB

```text
启用 CMDB
不启用 BizScope
创建主机
创建分组
修改标签
查询主机
```

预期：CMDB 基础能力正常，不要求先创建业务范围。

### 路径 B：VM 应用实例

```text
启用 CMDB + Applications
创建 Application
创建 Business Service
选择 VM Host
创建 Service Instance
```

预期：目标主机经过 CMDB Reader、tenant 和 DataScope 校验。

### 路径 C：Kubernetes 应用实例

```text
启用 Kubernetes + Applications
创建 Application
创建 Business Service
选择 Cluster / Namespace / Workload
创建 Service Instance
```

预期：K8s Workload 目标解析成功；无效 Namespace、Workload 或越权目标被拒绝。

### 路径 D：部署关联

```text
启用 CMDB + Applications + Deploy
选择 Application / Service Instance
创建部署任务
执行部署
回写 Service Instance 状态
查询部署历史
```

预期：

- Deploy 通过 Applications 能力访问服务实例。
- 不直接访问 Applications 私有表。
- 状态回写和引用保护保持。
- 任务执行、重试、取消和回滚不回归。

### 路径 E：业务范围关联

```text
启用 BizScope
创建业务范围
创建环境
绑定主机
为应用/实例指定范围和环境
查询业务范围关联资源
```

预期：

- 租户隔离和 DataScope 保持。
- 停用 BizScope 后历史关系不丢失。
- 新关联操作明确失败。
- 不因集成关闭放宽权限。

### 路径 F：Observability 关联

```text
创建监控目标
关联 Host / K8s / Service Instance 标签
查询指标、日志、链路
从 K8s 页面跳转可观测性
从告警跳转 Deploy/资源详情
```

预期：关联依赖稳定标识和权限校验，不要求 Observability 拥有其他模块数据。

### 路径 G：FileDist

```text
文件库上传
选择 CMDB 主机目标
创建分发任务
执行/查询分发
```

同时验证 CMDB 目标选择关闭时，手工目标仍遵循既有授权与 Job Authorization，不能绕过安全边界。

## P6：文档、测试与交付收口

同步更新：

- 模块清单
- 模块依赖矩阵
- 模块治理 Catalog 说明
- 模块集成 ADR
- 导航 IA 文档
- Applications 模块设计文档
- 用户手册
- API/权限说明
- README 中的模块介绍
- 测试 scope 文档
- `.harness/STATUS.md`、任务索引和验收证据

历史报告不得直接篡改。旧报告需要纠正时，追加当前 HEAD 的勘误或新报告，并明确旧基线。

---

# 9. 测试和质量门禁

## 9.1 后端

至少覆盖：

- `go test ./...`（按仓库既有官方流程执行）
- Applications 模块单测
- Deploy 与 Applications 的 owner/capability 测试
- ModuleGovernance Catalog/Dependency 测试
- Integration migration up/down 测试
- 菜单 seed 幂等测试
- 模块禁用/启用测试
- tenant/DataScope 回归
- 关键 owner/Deploy 事务和并发测试
- `go vet`
- `go test -race`（按现有仓库验收范围执行）

## 9.2 前端

至少覆盖：

- type-check
- eslint
- build
- i18n audit
- component registry audit
- business overlay check
- route/activeMenu/menu highlight
- menu group visibility
- module disabled route guard
- 角色权限矩阵
- Playwright 1440px 和移动端视口
- 明暗主题
- Applications 三个 Tab
- Kubernetes Service 资源入口

## 9.3 Overlay / Foundation

必须执行：

- `check-business-overlay`
- clean overlay rebuild
- 迁移清单重复编号检查
- 迁移源与 overlay 副本一致性检查
- 生成的 backend registry/前端 registry 检查
- Foundation 继承检查
- 当前 main CI 所有必需质量门禁

不要修改 Base 来绕过 Ops 的模块重命名问题。若确实需要 Base 契约调整，单独提出 Base 变更提案并等待维护者批准。

---

# 10. 风险清单与处理

| 风险                                          | 级别 | 处理                                          |
| --------------------------------------------- | ---- | --------------------------------------------- |
| 模块治理 ID 变更导致模块状态丢失              | P1   | 数据迁移、冲突检测、回滚脚本                  |
| 集成 ID 变更导致可选集成开关重置              | P1   | 新旧 ID 映射迁移，保持 enabled/config version |
| `system_menu.module` 变更导致角色菜单授权失效 | P1   | 原位更新 module 字段，不删除重建菜单          |
| 权限 key 变更导致角色授权丢失                 | P1   | 本次不改 `business:service:*`                 |
| API 路径改名导致旧客户端失败                  | P1   | 本次保留 `/business/service`                  |
| 前端路由改名导致书签失效                      | P2   | 本次保留旧路径，未来 alias                    |
| i18n namespace 迁移造成页面显示原始 key       | P1   | 双 namespace 过渡，5 locale 验证              |
| 导航目录归属单一模块                          | P1   | 使用 central navigation owner                 |
| 模块关闭后出现空目录                          | P1   | 根据权限和 enabled children 自动裁剪          |
| 机械替换 Service 领域对象                     | P1   | 明确保留 Business Service / Service Instance  |
| Overlay 重建漏掉新目录                        | P1   | 更新 business-overlay.json 并 clean rebuild   |
| Deploy 依赖改名时状态回写断链                 | P1   | owner capability + 事务/并发回归              |
| 历史文档基线误导执行者                        | P2   | 标记审查 SHA，更新当前文档，不篡改历史        |

---

# 11. 验收标准（Definition of Done）

本任务只有同时满足以下条件才可关闭。

## 模块命名

- [ ] 后端业务模块目录为 `business/applications`。
- [ ] 前端业务模块目录为 `business/applications`。
- [ ] 前端导出为 `ApplicationsModule`。
- [ ] 后端入口为 `InitApplicationsModule`。
- [ ] 模块治理 ID 为 `business.applications`。
- [ ] 组合根、模块 Catalog、ModulePlan 和 Overlay 注册一致。
- [ ] 不再把顶层业务模块命名为 `service`。
- [ ] 业务服务和服务实例领域概念没有被错误重命名。

## 持久化兼容

- [ ] `biz_ops_module_state` 状态迁移完成。
- [ ] `biz_ops_integration_state` 集成状态迁移完成。
- [ ] `system_menu.module` 原位迁移完成。
- [ ] 旧菜单 ID 不变。
- [ ] `system_role_menu` 授权不丢失。
- [ ] 权限 key 不变。
- [ ] 数据表名和 API DTO 不变。
- [ ] 迁移幂等。
- [ ] 冲突场景 fail-closed。
- [ ] 有可执行回滚方案。

## 导航

- [ ] 资源管理目录正确包含 CMDB 和 Kubernetes。
- [ ] 应用交付目录正确包含 Applications、Deploy、GitOps。
- [ ] Kubernetes Service 显示为 Service 资源。
- [ ] Applications 显示为应用管理 / Applications。
- [ ] BizScope 显示为业务范围 / Business Scope（如最终确认该文案）。
- [ ] 目录节点不拥有业务页面权限。
- [ ] 子模块禁用不影响同目录其他模块。
- [ ] 无权限空目录隐藏。
- [ ] 模块重新启用后菜单和原授权恢复。
- [ ] 面包屑、activeMenu、全局搜索和 Tab 正常。

## 业务关联

- [ ] CMDB 可在不启用 BizScope 时独立使用。
- [ ] Applications 可独立维护应用目录。
- [ ] VM 实例通过 CMDB capability 解析目标。
- [ ] K8s 实例通过 K8s capability 解析目标。
- [ ] Deploy 通过 Applications capability 关联实例并回写状态。
- [ ] FileDist 的 CMDB 目标选择保持可选集成。
- [ ] Observability 关联不绕过 DataScope。
- [ ] BizScope 关闭时历史数据保留、新关联操作拒绝。
- [ ] 无新增跨模块私有表访问。
- [ ] 无新增循环依赖和具体实现反向依赖。

## 工程质量

- [ ] Go tests、race、vet 通过。
- [ ] 前端 type-check、lint、build 通过。
- [ ] i18n audit 通过。
- [ ] Overlay check 通过。
- [ ] Clean overlay rebuild 通过。
- [ ] 关键浏览器路径通过。
- [ ] 独立代码审查无未处理 P1/P0。
- [ ] 交付文档和证据齐全。

---

# 12. 执行者工作纪律

交给编码工具执行时，必须遵守：

1. 先阅读本方案和仓库 `AGENTS.md`、`CLAUDE.md`、模块治理文档。
2. 先做 P0 全仓库引用审计，不要直接执行批量替换。
3. 每个阶段先输出文件影响清单和风险，再实施。
4. 保留用户工作区已有改动，不覆盖、清理或重置未知改动。
5. 不擅自修改 `pantheon-base` 仓库。
6. 不擅自发布、部署或操作生产数据库。
7. 数据迁移必须在隔离数据库验证，覆盖旧数据、新旧 ID 冲突、重复执行和回滚。
8. 对旧模块 ID、权限、API、路由、i18n 分别处理，不能混为一个重命名动作。
9. 不得把历史审查文档中的 open 状态当作当前事实，先核对当前 HEAD。
10. 不得以“编译通过”代替菜单授权、模块启停、租户隔离和业务关联验收。
11. 每阶段保留命令、测试结果、迁移前后数据快照（脱敏）、浏览器证据和独立审查结论。
12. 若发现现有架构与本文方案冲突，先提交差异和 ADR 建议，停止扩大改动，等待维护者确认。

---

# 13. 最终架构结论

Pantheon Ops 应坚持：

**业务模块定义业务能力边界；导航分组定义用户工作入口；Capability 定义跨模块协作；ModuleGovernance 定义模块启停与集成策略。**

四者不能混为一谈。

本次最重要的变化是：

```text
Service 业务模块
    ↓
Applications 业务模块

business.service
    ↓
business.applications

ServiceModule
    ↓
ApplicationsModule

业务菜单从模块根入口
    ↓
按工作场景挂载到导航目录
```

但以下概念仍然保留：

```text
Business Service       业务服务实体
Service Instance       服务实例
Kubernetes Service     Kubernetes 原生资源
backend service layer  后端业务逻辑层
frontend services      前端 API 调用层
```

这样既能消除顶层业务模块与工程分层的命名冲突，又不会破坏真实业务概念和已有 API。

**最终目标不是把 Pantheon Ops 改造成一个按菜单划分代码的系统，而是让一套稳定、可独立治理的业务模块，能够灵活组合成用户易于理解的运维工作台。**

---

# 附录 A：本次审查参考文件

以下文件是本次审查的主要代码和架构依据。执行者应在开始时重新打开并核对当前 HEAD：

1. `backend/modules/business/service/module.go`
2. `backend/modules/business/service/seed.go`
3. `backend/modules/business/service/capability.go`
4. `backend/modules/business/opsinit/opsinit.go`
5. `backend/modules/business/opsinit/module_plan.go`
6. `backend/modules/business/modulegovernance/catalog.go`
7. `backend/modules/business/modulegovernance/integration.go`
8. `backend/modules/business/bizscope/module.go`
9. `backend/modules/business/deploy/deploy.go`
10. `frontend/src/modules/business/service/index.ts`
11. `frontend/src/modules/business/index.ts`
12. `frontend/src/modules/businessOverlay.ts`
13. `business-overlay.json`
14. `docs/architecture/module-governance/module-inventory.md`
15. `docs/architecture/module-governance/module-dependency-matrix.md`
16. `docs/designs/NAVIGATION_IA_STRATEGY.md`
17. `docs/reviews/roadmap-2026-12/S1-ARCHITECTURE-AUDIT.md`
18. `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`

## 附录 B：关键仓库链接

- [Pantheon Ops 仓库](https://github.com/duanxldragon/pantheon-ops)
- [当前审查基线 commit](https://github.com/duanxldragon/pantheon-ops/commit/16d4cb07ec2d00ac0f0bafa80b8c4b93b3a63c94)
- [模块治理 Catalog](https://github.com/duanxldragon/pantheon-ops/blob/main/backend/modules/business/modulegovernance/catalog.go)
- [模块集成定义](https://github.com/duanxldragon/pantheon-ops/blob/main/backend/modules/business/modulegovernance/integration.go)
- [Ops 组合根](https://github.com/duanxldragon/pantheon-ops/blob/main/backend/modules/business/opsinit/opsinit.go)
- [导航 IA 规范](https://github.com/duanxldragon/pantheon-ops/blob/main/docs/designs/NAVIGATION_IA_STRATEGY.md)
- [模块依赖矩阵](https://github.com/duanxldragon/pantheon-ops/blob/main/docs/architecture/module-governance/module-dependency-matrix.md)
