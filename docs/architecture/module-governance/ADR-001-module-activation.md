---
title: ADR-001 模块启停（Module Activation）
doc_type: Design
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/architecture/module-governance/module-inventory.md
  - docs/architecture/module-governance/module-dependency-matrix.md
  - docs/architecture/module-governance/module-lifecycle-inventory.md
---

# ADR-001 模块启停（Module Activation）

## 状态

Proposed（P0 决策；待维护者审查通过后生效）

## 背景与依据

- 任务书 §2.2 A / §2.3 / §2.4 / §2.5。
- P0 证据：`module-inventory.md`（8 个候选模块 + 6 类内部支撑）、`module-dependency-matrix.md`、`module-lifecycle-inventory.md`、`cmdb-bizscope-decoupling.md`、`k8s-cmdb-decoupling.md`。
- 锁定基线：`pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`。

## 决策

### 1. 模块清单与分类

| module_id                | 名称               | 分类                               | CanDisable                   | 说明                                                                                                                 |
| ------------------------ | ------------------ | ---------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `business.cmdb`          | CMDB 资产管理      | 独立核心模块（带可选集成）         | 是                           | host/group/label + 远程访问子功能；核心 CRUD/导入/同步可无 BizScope 运行（P0-4）                                     |
| `business.bizscope`      | 业务域与环境       | 可选集成模块（数据权限上下文候选） | 是（待维护者确认）           | 作为 BizScopeReader/EnvironmentReader 提供方；关闭后消费方按 fail-closed 或显式降级（见 ADR-002）                    |
| `business.k8s`           | Kubernetes 管理    | 独立核心模块（带可选集成）         | 是                           | 核心集群/Workload/Namespace/Release/Ingress/Storage/Helm/RBAC/Backup；`install` 与 `sync` VM 适配器依赖 CMDB（P0-5） |
| `business.service`       | 服务目录与实例     | 强依赖/可选依赖混合                | 是（Deployment 强依赖它）    | 按实例类型使用 CMDB/K8s/BizScope Reader（P0-3）                                                                      |
| `business.deploy`        | 安装部署编排与执行 | 强依赖业务模块                     | 是（依赖 Service/CMDB）      | 对 Service 为真实强依赖；host 目标依赖 CMDB；BizScope 当前有隐式回退                                                 |
| `business.filedist`      | 文件存储与分发     | 可选集成模块                       | 是                           | 核心任务/记录独立；CMDB 目标选择为可选集成（当前直接 import cmdb 包，需 capability 化）                              |
| `business.observability` | 可观测性           | 可选集成模块                       | 是                           | 核心采集/查询独立；BizScope 业务域过滤/CMDB 主机目标为可选集成（当前直接查表/直接 import）                           |
| `business.cicd`          | CICD / ArgoCD      | 外部集成能力                       | 是                           | 模块启停与 ArgoCD 外部连接配置分离（P2-5）                                                                           |
| `credential`             | 凭据基础设施       | 内部支撑                           | 否（不进入用户可见 Catalog） | 由组合根注入；停用无意义                                                                                             |
| `secrets`                | 业务加密 helper    | 内部支撑                           | 否                           | 编译期库                                                                                                             |
| `metrics`                | 业务指标 helper    | 内部支撑                           | 否                           | 编译期库                                                                                                             |
| `capability`             | 跨模块契约         | 内部支撑                           | 否                           | 接口/DTO                                                                                                             |
| `shared`                 | 跨模块技术支撑     | 内部支撑                           | 否                           | remoteaccess/tenantcontext/transaction/dashboard 等                                                                  |
| `opsinit`                | 组合根             | 内部支撑                           | 否                           | 装配入口                                                                                                             |

> 注：模块 ID 以 `business.<module>` 形式与现有 `ModuleName`/菜单 `module` 字段一致（`cmdb.ModuleName = "business.cmdb.host"` 等子模块名保留为内部注册名，Catalog 只暴露顶层模块 ID；最终命名以 P1-1 实现与现有命名规范为准）。

### 2. 允许管理员停用范围与默认

- 允许停用：`business.cmdb`、`business.bizscope`、`business.k8s`、`business.service`、`business.deploy`、`business.filedist`、`business.observability`、`business.cicd`。
- 内部支撑（credential/secrets/metrics/capability/shared/opsinit）不进入用户可见 Catalog，不暴露开关。
- **默认全部启用**（兼容现有生产行为，任务书 §10.5）。

### 3. 状态模型

- `desired_state`：`enabled` | `disabled`（管理员期望）。
- `runtime_state`：`starting` | `active` | `blocked` | `failed` | `restart_required`（实际运行；`restart_required` 由配置版本与当前装配版本差异推导）。
- 禁止把数据库 `enabled=true` 直接显示为 `active`。
- 字段：`module_id`、`desired_state`、`runtime_state`、`config_version`、`last_started_at`、`last_error_code`、`last_error_message`（脱敏）、`restart_required`、`dependency_status`、`updated_by`/`updated_at`（复用审计或记录）。
- 首期**重启生效**：保存 desired → 依赖/冲突校验 → 生成待应用变更 → 标记 `restart_required` → 重启后按新配置装配 → 报告实际状态；装配失败保持失败状态与诊断，不伪装已启用（任务书 §2.4）。

### 4. 依赖策略

- 必需依赖（启用前校验、启动时再次校验）：
  - `business.deploy` 必需 `business.service`、`business.cmdb`（host 目标）。
  - `business.service`：核心不强制依赖；按实例类型校验（VM 类型需 CMDB；K8s 类型需 K8s；具体在 P2-1 按代码定）。
  - 可选依赖：`business.cmdb` ↔ `business.bizscope`；`business.k8s` → `business.cmdb`（仅 install/sync VM）；`business.service` → `business.k8s`/`business.cmdb`/`business.bizscope`；`business.observability` → `business.bizscope`/`business.cmdb`；`business.filedist` → `business.cmdb`。
- 循环依赖检测、互斥模块、不可停用模块、部署模式冲突校验。
- 错误返回稳定 key（如 `business.module_governance.dependency_missing`），不暴露敏感信息。

### 5. 停用语义（硬约束）

- 停用 = 不再装配路由/后台任务 + 阻止业务 API 使用；**不删表、不删数据、不删源码、不清理历史记录**。
- 停用后 API 返回明确模块不可用错误；前端隐藏不是安全控制。
- 停用后重启才生效；不实现运行时热卸载 Go 模块/路由。
- 停用不等于卸载；数据归档/清理另立任务并需审批。

## 备选方案及不采用原因

| 备选                             | 不采用原因                                                                                     |
| -------------------------------- | ---------------------------------------------------------------------------------------------- |
| 运行时热卸载路由/热替换模块      | 当前服务架构不支持安全热加载（任务书 §2.4）；风险高                                            |
| 复用 Base `system/dynamicmodule` | 对象是低代码生成模块，涉及源码/托管表回收，语义与 Ops 业务模块启停完全不同（任务书 §1.6 严禁） |
| 反射扫描目录动态加载             | 任务书禁止；破坏编译期安全与静态可校验                                                         |
| 把每个子目录做成开关             | 内部支撑（credential/secrets/metrics/capability/shared）不应暴露；增加无意义复杂度             |
| 数据库 enabled 直接当 active     | 会误导管理员；必须区分期望与实际                                                               |

## 对现有代码的影响

- 新增 Ops-owned 治理包（路径待 P1-1/ADR-003 确认，候选 `backend/modules/business/modulegovernance` 或 `backend/modules/business/opsgovernance`）承载 Catalog/状态/校验/集成模型。
- `opsinit.Init` 改为读取治理配置生成装配计划，按模块状态决定是否初始化/注册路由/启动后台任务（P1-8~P1-12）。
- 各模块路由注册从“无条件”改为“由组合根按状态调用”；后台任务受模块生命周期管理。
- 前端 `registeredModules` 增加按后端状态过滤（P1-6/P0-7）。

## 兼容策略与数据迁移

- 首次升级默认所有模块 `enabled`，保持现有行为；不默认停用任何线上功能。
- 新增 Ops 表（候选 `biz_ops_module_state`）仅当 ADR-004 确认不复用 Base Business Runtime Settings；迁移编号从 `000061` 起，双副本 + `business-overlay.json businessMigrations` 登记，`.up.sql`/`.down.sql` 成对，不修改/不重编号已发布迁移；down 不删除业务数据。
- 现有 `business-overlay.json` 路径与生成文件不变。

## 风险

1. 当前工作区含 Phase 4 未提交改动，基线不干净；P1 开工前须重新核对候选。
2. 停用模块后台任务门控涉及 `observability.alertEvaluator`、`k8s/backup`、`k8s/rbac`、`k8s/sync`、`cmdb/schedule`、`cmdb/recording`、`deploy` 队列等当前无条件启动任务（P0-6），改造面较大。
3. `business.bizscope` 是否允许停用涉及数据权限语义（`credential` fail-closed、`service.go:161-164`、`k8s/cluster`、`observability` 直接查表），需 ADR-002/004 与 P0-4 结论共同确认。
4. 模块 ID 命名需与现有 `business.*` 约定一致，避免与 `ModuleName` 子模块名冲突。

## 验收方式

- 单元测试：Catalog 唯一性、依赖拓扑排序、循环依赖、必需/可选依赖校验、禁用不可停用模块、状态转换、配置版本变更、脱敏错误。
- 集成测试：默认配置行为不变；停用模块不注册路由/不启动后台任务/不删数据；依赖不满足时保存与启动均拒绝；重启后状态一致。
- 前端：desired/runtime 区分、重启提示、依赖错误、403 反例、旧 URL 行为。
- 门禁：CGO `-race`、前端 type-check/lint/unit/build、overlay/继承/边界/编码。

## 未解决问题

1. `business.bizscope` 是否允许管理员停用，还是仅作为数据权限上下文固定启用（需维护者在 P0 审查时裁定）。
2. 模块 ID 是否统一为 `business.<module>` 还是沿用现有 `business.cmdb.host` 等子模块名（P1-1 与现有命名规范确认）。
3. 停用后 API 错误码语义（403 还是 503/特定错误 key）需在 P1-7 与现有错误附录对齐。
4. 是否需要“租户级模块授权”（任务书 §10.3 建议另行定义，首期不做）。
