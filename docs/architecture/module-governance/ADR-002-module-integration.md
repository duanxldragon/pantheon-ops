---
title: ADR-002 模块集成（Module Integration）
doc_type: Design
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/architecture/module-governance/module-dependency-matrix.md
  - docs/architecture/module-governance/cmdb-bizscope-decoupling.md
  - docs/architecture/module-governance/k8s-cmdb-decoupling.md
---

# ADR-002 模块集成（Module Integration）

## 状态

Proposed（P0 决策；待维护者审查通过后生效）

## 背景与依据

- 任务书 §2.2 B / §2.3 / §P1-4。
- P0-3 依赖矩阵、P0-4/P0-5 解耦分析：当前多处跨模块协作是可选子功能（CMDB↔BizScope 归属、K8s install→CMDB 主机、K8s sync VM→CMDB 表、Service→K8s/CMDB、Observability→BizScope/CMDB、FileDist→CMDB 目标选择），但存在直接包依赖/直接查表，需要 capability 化并独立建模。

## 决策

### 1. 集成与启停分离

- 模块启用（ADR-001）回答“模块是否在本实例启用”；模块集成回答“两个已启用模块之间是否建立某项可选业务协作”。
- 不提供含义模糊的 `enableIntegration=true`；每个集成按具体能力定义，独立记录 `enabled`、`required/optional`、`validation_status`。

### 2. 集成模型字段

`integration_id`、`source_module`、`target_module`、`capability`、`enabled`、`required/optional`、`config_schema_version`、`config_scope`、`validation_status`、`last_validation_error`、`changed_by`、`changed_at`。

### 3. 集成清单（按 P0 代码证据校正）

| integration_id                   | 提供方              | 使用方                   | 具体能力                                                                                       | 默认                                 | 关闭后行为                                                                                                                                                                               |
| -------------------------------- | ------------------- | ------------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cmdb.bizscope.ownership`        | `business.bizscope` | `business.cmdb`          | 主机业务域归属（绑定/解绑/按业务域筛选/删除引用检查）                                          | enabled（兼容现有行为）              | CMDB 核心 CRUD/导入/同步/查询仍可用；带 `businessScopeId` 的写入/导入/绑定/解绑返回 `integration_disabled`；历史业务域字段只读展示；`credential` 非 admin 查询保持 fail-closed（不放宽） |
| `k8s.cmdb.remote_install`        | `business.cmdb`     | `business.k8s`           | K8s install 主机校验/主机安装/远程执行（`install.InitInstallModule` 使用 `*host.HostService`） | enabled                              | 仅 `k8s/install` 子功能不可用并返回明确错误；K8s 核心集群/Workload/Namespace/Release 等不受影响                                                                                          |
| `k8s.cmdb.vm_discovery`          | `business.cmdb`     | `business.k8s`           | Sync Center VMProbeAdapter 探测并回写主机连通性（当前直接写 `biz_cmdb_host`）                  | enabled（P2 改为 capability 后）     | VM 适配器禁用或跳过；K8s 同步中心其他适配器仍可用                                                                                                                                        |
| `k8s.bizscope.scope`             | `business.bizscope` | `business.k8s`           | 集群业务域归属校验与 Sync 血缘业务域名称解析                                                   | enabled                              | 带 `BusinessScopeID` 的集群创建/更新返回 `integration_disabled`；血缘业务域名降级为不显示；数据权限仍走 Base DataScope                                                                   |
| `service.k8s.target`             | `business.k8s`      | `business.service`       | 服务实例关联 K8s Workload 目标（`K8sTargetReader.ResolveTarget`）                              | enabled                              | K8s 类型实例创建/解析返回 `integration_disabled`；非 K8s 实例（VM）仍可用                                                                                                                |
| `service.cmdb.host`              | `business.cmdb`     | `business.service`       | 服务实例关联 CMDB 主机（`CMDBHostReader.GetByIDs`）                                            | enabled                              | CMDB 主机类型实例解析返回 `integration_disabled`；非 CMDB 实例仍可用                                                                                                                     |
| `service.bizscope.scope`         | `business.bizscope` | `business.service`       | 服务实例业务域/环境解析（`BizScopeReader.GetActive` + `EnvironmentReader.EnvironmentCodes`）   | enabled（待维护者确认是否 required） | 需 P0-4/ADR-004 明确：`service.go:161-164` 当前在 `bizScope==nil` 时报错；若关闭则必须保持租户/DataScope 数据权限不降级                                                                  |
| `filedist.cmdb.targets`          | `business.cmdb`     | `business.filedist`      | 从 CMDB 按业务域+主机选择分发目标（当前直接 import `cmdb.TargetSelectionCapability`）          | enabled                              | CMDB 目标选择入口不可用；手工目标（`Targets`）仍可经安全校验使用；不绕过 Job Authorization                                                                                               |
| `observability.bizscope.filter`  | `business.bizscope` | `business.observability` | 业务域过滤/关联（当前直接查 `bizscope.BizScope` 表）                                           | enabled                              | 关闭后不显示/不校验业务域关联；核心采集/查询可用；不绕过 tenant/dept/data scope                                                                                                          |
| `observability.cmdb.host_target` | `business.cmdb`     | `business.observability` | 监控目标绑定 CMDB 主机（`cmdbHostForTarget`）                                                  | enabled                              | 主机目标绑定不可用；手工目标类型仍可用                                                                                                                                                   |
| `deploy.cmdb.hosts`              | `business.cmdb`     | `business.deploy`        | 部署目标主机解析/安装组件回写/主机指纹（`DeployCMDBCapability`）                               | enabled                              | host 目标部署不可用；按目标类型判断                                                                                                                                                      |
| `deploy.bizscope.scope`          | `business.bizscope` | `business.deploy`        | 部署业务域解析（`bizScopeReader.GetActive`；当前 nil 回退 `bizscope.NewService(db)`）          | enabled                              | 需消除隐式回退；关闭时返回 `integration_disabled` 或按 ADR-004 定义                                                                                                                      |
| `deploy.service.state`           | `business.service`  | `business.deploy`        | 部署任务关联服务实例/状态回写/引用检查（`service.Reader` + `ServiceInstanceStateApplier`）     | **required（强依赖）**               | 不可关闭；Service 停用时 Deploy 不可启用（ADR-001 必需依赖）                                                                                                                             |

> 任务书示例 `cmdb.bizscope.ownership`、`k8s.cmdb.remote_install`、`service.k8s.target`、`filedist.cmdb.targets`、`observability.bizscope.filter` 均保留；其余为 P0 代码证据补充。

### 4. 关闭集成的通用语义

- 关闭集成 = 停止该集成的新增协作；历史关联数据保留、只读展示，不自动清理（任务书 §2.5）。
- 关闭后调用对应能力返回稳定 `integration_disabled` 或等价业务错误；禁止 nil interface panic、禁止空实现返回成功（任务书 §13.1 第 10/11 条）。
- 目标模块未启用时集成不可启用，保存与启动均返回明确原因。
- 集成校验：`validation_status`、`last_validation_error`；`changed_by/changed_at` 记录（或复用审计）。
- 数据权限（tenant/DataScope/dept）不是可选集成，不得因集成关闭而放宽或绕过。

## 备选方案及不采用原因

| 备选                             | 不采用原因                                           |
| -------------------------------- | ---------------------------------------------------- |
| 单一 `enableIntegration` 布尔    | 无法表达具体能力与依赖，任务书明确禁止               |
| 把集成开关塞进模块启停           | 两个维度混用，模块启用不代表所有集成启用             |
| 通过删除历史关联数据来“关闭集成” | 违反停用/关闭不删数据硬约束                          |
| 保留直接包依赖/直接查表          | 无法独立控制集成，且违反 P3-1 跨模块 capability 目标 |

## 对现有代码的影响

- 现有 capability 契约（`capability/capability.go`）优先复用/扩展：`BizScopeReader`、`CMDBHostReader`、`CMDBOwnershipCommand`、`K8sTargetReader`、`ServiceInstanceStateApplier`、`ServiceInstanceReferenceReader`、`DeploymentReferenceReader`。
- 需新增/收敛的直接依赖（P1-15/P2）：
  - `filedist` 直接 import `cmdb`（`TargetSelectionCapability`/`TargetSelection`/`DeployHostTarget`/`ErrTargetSelectionConflict`）→ 收敛为 capability 契约。
  - `observability` 直接查 `bizscope.BizScope` 表与 `cmdb/host` → 改为 `BizScopeReader`/`CMDBHostReader` 或可选集成。
  - `k8s/install` 持有 `*host.HostService` 具体类型 → 收敛为可选依赖/接口。
  - `k8s/sync/infra_adapters.go` 直接写 `biz_cmdb_host` → 新增/复用 capability 或禁用适配器。
  - `deploy` 对 `bizscope.NewService(db)` 的隐式回退 → 改为显式依赖/集成校验。
- 配置存储：与 ADR-004 共用治理存储（Ops 专用表或 Base 扩展）。

## 兼容策略与数据迁移

- 默认所有集成 `enabled`，保持现有功能（任务书 §10.5）。
- 新增集成配置表/迁移仅当 ADR-004 确认；不修改历史关联数据。
- 现有菜单/权限/路由保持；关闭集成时前端按状态隐藏/只读（P1-16/P2）。

## 风险

1. 关闭 `service.bizscope.scope` 与 `deploy.bizscope.scope` 可能破坏数据权限或业务准入；需 P0-4/ADR-004 明确 required 或降级策略，不得放宽数据范围。
2. 关闭 `filedist.cmdb.targets` 时手工目标输入方式需安全评估（现有产品设计是否支持、Job Authorization 是否覆盖）。
3. 关闭 `observability.bizscope.filter` 后历史业务域关联展示与查询范围需明确定义。
4. 集成 ID 与现有菜单/权限/错误 key 命名需对齐。

## 验收方式

- 单元测试：集成模型校验、目标模块未启用拒绝、关闭后 `integration_disabled`、不 panic、不删数据。
- 集成测试：任务书 §11.2 场景表（CMDB 开/BizScope 关、K8s 开/CMDB 关、Service 开/K8s 关、Deployment 开/Service 关、FileDist 开/CMDB 关、CICD 开/ArgoCD 未配置）。
- 前端：集成关闭后页面提示/隐藏/只读，API 403/不可用错误。

## 未解决问题

1. `service.bizscope.scope`、`deploy.bizscope.scope` 是 `required` 还是 `optional`（需维护者确认数据权限语义）。
2. `k8s.cmdb.vm_discovery` 关闭时 Sync Center 行为（禁用适配器 vs 返回明确错误）。
3. 关闭 `filedist.cmdb.targets` 后手工目标模式的安全边界与产品是否支持。
4. `business.cicd` 与 ArgoCD 外部连接配置的建模（是集成还是模块配置）在 P2-5 细化。
