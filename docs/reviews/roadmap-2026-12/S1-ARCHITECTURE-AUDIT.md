---
title: S1 Ops 架构与模块边界审查报告（ARCH-001～010）
doc_type: Assessment
layer: business/*
status: Active
updated_at: 2026-12-26
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/architecture/module-governance/module-dependency-matrix.md
  - .harness/tasks/2026-12-26-ops-s1-architecture-audit/intake-card.md
  - .harness/evidence/2026-12-26-ops-s1-architecture-audit/commands.json
---

# S1 Ops 架构与模块边界审查报告

- 审查基线：`pantheon-ops` main `07d54fdb21672386c6244dd24d250cd514eddc7f`（只读；未改产品代码、API、数据库、权限、菜单、i18n）
- 权威代码入口：`backend/modules/business/*`、`backend/modules/business/modulegovernance/{catalog.go,integration.go}`、`backend/modules/business/opsinit/{opsinit.go,module_plan.go}`、`frontend/src/`、`backend/pkg/database/migrations/`、`business-overlay.json`
- 关联任务包：`docs/harness/tasks/2026-12-26-ops-s1-architecture-audit.task.md`
- 问题清单：`docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`（ARCH-F-01～ARCH-F-10）

## 结论摘要

真实代码包含 15 个 `backend/modules/business` 子目录（8 个用户可见业务模块 + 6 个内部/平台支撑包 + opsinit 组合根），295 个非测试 Go 文件、264 个测试文件；业务路由注册 373 条；14 个模块登记项（8 可见 + 6 内部）；14 个可选集成契约；58 个迁移中的 52 个业务迁移与 overlay 副本字节一致。组合根启动顺序与生命周期管理已统一，k8s/filedist 的旧直读表问题已在 2026-12-24 收尾修复；但仍有 4 处跨模块私有表/具体实现耦合（observability、k8s→cmdb host、bizscope 引用检查、opsinit 工作台聚合），以及若干能力契约/多副本/文档同步债务。未发现循环依赖或阻塞启动的 P0 架构缺陷。

## ARCH-001：真实模块目录清单

数据来源：Go 包/文件扫描（非测试文件 295、测试文件 264）、路由注册扫描（373 条）、`modulegovernance/catalog.go` 与 `integration.go`、迁移表名清单、前端 overlay 模块清单。前端 overlay 模块共 10 个（含 OpsInit、ModuleGovernance），组件注册表 38 项。

| 模块               | 可见             | 后端路径                                                                                     | 包/文件/测试 | 路由数                   | 主要数据表（权威所有者）                                                                                                              | 前端入口           | 后台任务                                                                        | 外部依赖                                              | 测试入口                                                          |
| ------------------ | ---------------- | -------------------------------------------------------------------------------------------- | ------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------- |
| CMDB               | 是               | `cmdb/`（host、webshell、schedule、batch、script、inspection、agent、recording、history 等） | 15 / 77 / 54 | 67                       | `biz_cmdb_*`（host、credential、group、tag、collect、webshell_recording/_setting、agent、host_note、schedule、script、inspection 等） | `Cmdb`             | `cmdb-webshell-sessions`、`cmdb-schedule-scheduler`、`cmdb-recording-retention` | SSH/SFTP、WinRM、MySQL、Redis                         | `verify:slice --scope cmdb`、`cmdb/...` smoke 26 项               |
| K8s                | 是               | `k8s/`（cluster、namespace、rbac、sync、backup、install、workload 等）                       | 16 / 66 / 52 | 129                      | `biz_k8s_*`、`biz_sync_*`、`biz_velero_*`                                                                                             | `K8s`              | `k8s-rbac-sync`、`k8s-sync-center`、`k8s-backup-reconciler`                     | Kubernetes API、Velero、SSH（安装可选）、MySQL、Redis | `verify:slice --scope k8s`、k8s smoke 20 项                       |
| Deploy             | 是               | `deploy/`（orchestrator 等）                                                                 | 3 / 32 / 51  | 30                       | `biz_deploy_*`（task、target、record、credential_ref、template 等）                                                                   | `Deploy`           | `deploy-queue-reconciler`                                                       | SSH（经 CMDB/凭据）、MySQL、Redis                     | deploy 单测/契约测试                                              |
| Observability      | 是               | `observability/`                                                                             | 1 / 25 / 28  | 56                       | `biz_observability_*`（alert_event、target、rule 等）                                                                                 | `Observability`    | `observability-alert-evaluator`                                                 | Prometheus/日志/链路外部数据源、MySQL、Redis          | observability 测试                                                |
| CICD / Argo CD     | 是               | `cicd/`（含 argocd）                                                                         | 2 / 15 / 14  | 25                       | `biz_argocd_*`、`biz_cicd_webhook_*`                                                                                                  | `CICD`             | `argocd-reconciler`                                                             | Argo CD API、MySQL                                    | cicd 测试                                                         |
| FileDist           | 是               | `filedist/`                                                                                  | 1 / 15 / 18  | 24                       | `biz_filedist_*`                                                                                                                      | `Filedist`         | `filedist-runtime`                                                              | 目标主机（经能力选择）、MySQL                         | filedist 测试                                                     |
| Service            | 是               | `service/`                                                                                   | 1 / 11 / 15  | 19                       | `biz_service`、`biz_service_instance`、`biz_application`                                                                              | `Service`          | 无独立后台任务                                                                  | MySQL；读取 CMDB/BizScope/K8s 能力                    | service 测试                                                      |
| BizScope           | 是               | `bizscope/`                                                                                  | 1 / 11 / 4   | 18                       | `biz_business_scope`、`biz_business_environment`                                                                                      | `BizScope`         | 无                                                                              | MySQL                                                 | bizscope 测试                                                     |
| ModuleGovernance   | 内部（始终启用） | `modulegovernance/`                                                                          | 1 / 8 / 3    | 5                        | `biz_ops_module_state`、`biz_ops_integration_state`、`biz_ops_module_governance_audit`                                                | `ModuleGovernance` | 无                                                                              | MySQL                                                 | `test:module-governance`、`verify:slice --scope modulegovernance` |
| OpsInit / 工作台   | 内部（组合根）   | `opsinit/`                                                                                   | 1 / 10 / 6   | 少量运维 init/工作台入口 | 读取 `biz_*` 聚合（见 ARCH-F-04）；`biz_preflight_control` 等                                                                         | `OpsInit`          | 统一启动 `LifecycleManager`                                                     | 所有业务模块                                          | opsinit 测试                                                      |
| Credential（内部） | 否               | `credential/`                                                                                | 1 / 3 / 1    | 内部能力                 | `biz_credential_*`（经 capability 暴露）                                                                                              | —                  | 无                                                                              | 加密密钥、MySQL                                       | credential 测试                                                   |
| Secrets（内部）    | 否               | `secrets/`                                                                                   | 1 / 2 / 2    | 内部                     | `biz_secret_*`                                                                                                                        | —                  | 无                                                                              | MySQL                                                 | secrets 测试                                                      |
| Metrics（内部）    | 否               | `metrics/`                                                                                   | 1 / 1 / 1    | 内部                     | `biz_metrics_*`                                                                                                                       | —                  | 无                                                                              | MySQL                                                 | metrics 测试                                                      |
| Capability（内部） | 否               | `capability/`                                                                                | 1 / 2 / 0    | 无                       | 无（接口/DTO/目标选择契约）                                                                                                           | —                  | 无                                                                              | —                                                     | 被各模块测试覆盖                                                  |
| Shared（内部）     | 否               | `shared/`（remoteaccess 等）                                                                 | 7 / 17 / 15  | 无直接路由               | 无/工具                                                                                                                               | —                  | —                                                                               | Go 库                                                 | shared 测试                                                       |

说明：目录统计含子包边界差异；路由数按业务路由注册点扫描，不含系统域路由。数据表按前缀归属；跨模块读取问题见 ARCH-004/ARCH-007。

## ARCH-002：模块注册与组合根图

- 组合根：`backend/modules/business/opsinit/opsinit.go` 的 `Init(r, db)`；系统域先于业务模块初始化。
- 实际启动阶段（代码顺序，`opsinit.go:383-414`）：
  1. `bootstrapObservability(db)`（预检/可观测性初始化）
  2. `initGovernancePlan(r, db)`：模块治理迁移、配置/集成状态读取、预检与 ModulePlan 校验（硬依赖缺失时启动失败）
  3. `newInitLifecycle(governance)` 创建 `LifecycleManager`；`installIdempotencyMiddleware(r)` 挂载幂等中间件
  4. `initCMDBShared`：创建 CMDB 能力（capability）与 BizScope 服务；注入 CMDB→BizScope 集成检查
  5. `initHostService`：CMDB 主机服务（依赖 CMDB 与 BizScope）
  6. `initCredentialAndRemote`：凭据与远程访问（依赖 host、bizscope）
  7. `initK8sModule`：K8s（可选接收 `hostService`、CMDB 能力、BizScope 读者、lifecycle）
  8. `initServiceModule`：Service（BizScope 读者、CMDB 能力、K8s 读者）
  9. `initDeployModule`：Deploy（CMDB 能力、Service 读者、BizScope 服务）
  10. `wireHostServiceReference`：主机服务与 Service 关联回写
  11. `initObservabilityModule`、`initCICDModule`、`initFileDistModule`：各自路由/迁移/后台任务
  12. `deploy-queue-reconciler` 以 runner 形式加入 lifecycle（无独立 stop 回调）
  13. `contracts.RegisterDashboardSectionProvider(newOpsDashboardProvider(db))` 注册工作台聚合
  14. `registerOpsInitModule` 注册 OpsInit/工作台路由
  15. `startLifecycle(lifecycle)` 启动全部 starter/runner 并注册唯一 `ops-background-loops` shutdown hook；`applyRuntimeStates` 写模块运行时状态
- 路由挂载：各模块在初始化时直接注册到业务组 `r`；模块禁用（plan disabled）时对应 routes/router 不注册（菜单由前端/系统菜单联动），后台任务不加入 lifecycle。
- 退订/关闭：模块禁用不自动删除数据、不动态卸载已启动进程（需重启），`LifecycleManager.Stop` 在进程关闭时统一取消；k8s 兼容路径（无 Lifecycle）使用可取消 `fallbackCtx` + 唯一命名 shutdown hook（2026-12-24 收尾修复）。
- 不能仅按目录推断依赖：实际依赖存在跨模块能力注入、可选接口（`Options`）与直接表查询混用（见 ARCH-003）。

## ARCH-003：模块依赖矩阵

代码级 Go import 边（非测试、当前 HEAD 扫描）与运行时/数据依赖：

| 调用方           | 依赖方                                                 | 类型                                 | 入口/说明                                                                                             | 集成开关                                                                         | 不可用/关闭行为                                                                              |
| ---------------- | ------------------------------------------------------ | ------------------------------------ | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| bizscope         | capability、shared                                     | 硬（能力/DTO）                       | 目标选择/共享工具                                                                                     | —                                                                                | 内部支撑                                                                                     |
| cmdb             | capability、metrics、secrets、shared                   | 硬（内部支撑）                       | 凭据/指标/密钥能力                                                                                    | —                                                                                | 内部支撑                                                                                     |
| credential       | capability、shared                                     | 硬                                   | 目标选择/共享                                                                                         | —                                                                                | 内部支撑                                                                                     |
| deploy           | capability、cmdb、credential、metrics、service、shared | 硬 import + 运行时能力               | 导入 cmdb 以复用类型别名与 `DeployCMDBCapability`；能力注入 CMDB/Service/BizScope                     | `deploy.cmdb.hosts`、`deploy.service.state`（Required）、`deploy.bizscope.scope` | 必选依赖缺失启动诊断；集成关闭返回稳定集成错误                                               |
| filedist         | capability、secrets                                    | 硬（能力）+ 无 cmdb import（已解耦） | 目标主机经 `capability` 目标选择                                                                      | `filedist.cmdb.targets`                                                          | 关闭后目标选择失败/不可用，核心文件管理保留                                                  |
| k8s              | capability、cmdb(host)、metrics、secrets、shared       | 可选具体依赖 + 能力                  | `k8s.go`/`install.go` 持有 `*host.HostService`；同步/VM 探测经 capability                             | `k8s.cmdb.remote_install`、`k8s.cmdb.vm_discovery`、`k8s.bizscope.scope`         | `hostService` 可为 nil；集成关闭 fail-closed 返回集成错误（代码仍耦合 host 类型，ARCH-F-02） |
| modulegovernance | shared                                                 | 硬                                   | 治理/审计共用                                                                                         | —                                                                                | 始终启用                                                                                     |
| observability    | bizscope、cmdb(host)、secrets、shared                  | 直接 import + 直读表                 | `observability.go` 直接 import `cmdb/host` 与 `bizscope` 并查询 `biz_business_scope`、`biz_cmdb_host` | `observability.bizscope.filter`、`observability.cmdb.host_target`                | 集成关闭部分功能禁用，但包级/表级耦合仍在（ARCH-F-01）                                       |
| service          | capability、shared                                     | 硬（能力）                           | 消费 CMDB/BizScope/K8s 读者接口                                                                       | `service.k8s.target`、`service.cmdb.host`、`service.bizscope.scope`              | 集成关闭返回稳定错误；核心服务 CRUD 可用                                                     |
| opsinit          | 全部业务包                                             | 硬（组合根）                         | 组合根直接 import 全部模块                                                                            | —                                                                                | 启动门禁/生命周期统一                                                                        |
| cicd             | capability、shared                                     | 硬 + 外部 Argo CD                    | `cicd.argocd.reconcile`                                                                               | 外部不可达时 API 错误可定位；provider 真机验收开放（见 S0）                      |

- 可选集成清单（`modulegovernance/integration.go`，14 个）：`cmdb.bizscope.ownership`、`k8s.cmdb.remote_install`、`k8s.cmdb.vm_discovery`、`k8s.bizscope.scope`、`service.k8s.target`、`service.cmdb.host`、`service.bizscope.scope`、`filedist.cmdb.targets`、`observability.bizscope.filter`、`observability.cmdb.host_target`、`deploy.cmdb.hosts`、`deploy.bizscope.scope`、`deploy.service.state`（Required）、`cicd.argocd.reconcile`。
- 循环依赖：Go 包级无环（组合根 opsinit 汇聚；能力包为叶子）。
- 异常传播/降级风险：observability 与 bizscope 的直读表绕过集成契约错误模型；k8s 的类型耦合使"CMDB 模块不存在"只在运行时 nullable 入参层面处理；opsinit 工作台直读多模块表在模块禁用时可能返回空/部分数据（未按模块逐一显式降级）。

## ARCH-004：数据所有权地图

| 权威所有者           | 数据对象                                                                             | 表/存储                                                                                | 跨模块访问现状                                                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CMDB                 | 主机/资产、分组、标签、采集/巡检/脚本/命令任务、WebShell 会话、录屏、Agent、主机历史 | `biz_cmdb_*`                                                                           | observability 直读 `biz_cmdb_host`（ARCH-F-01）；k8s 持有 `HostService` 具体类型（ARCH-F-02）；其他模块经 capability（filedist/service/deploy 已按能力/别名） |
| BizScope             | 业务域、环境、归属关系                                                               | `biz_business_scope`、`biz_business_environment`                                       | observability 直读 `biz_business_scope`（ARCH-F-01）；bizscope 对其他模块表只读引用检查（ARCH-F-03）                                                          |
| Service              | 应用、服务、服务实例                                                                 | `biz_application`、`biz_service`、`biz_service_instance`                               | bizscope 只读引用检查 `biz_application`（ARCH-F-03）；deploy 经 Service 读者/回写接口                                                                         |
| Deploy               | 部署任务、目标快照、执行记录、模板、凭据引用                                         | `biz_deploy_*`（含 `biz_deploy_credential_ref`）                                       | bizscope 只读引用检查 `biz_deploy_task`（ARCH-F-03）；opsinit 工作台直读（ARCH-F-04）                                                                         |
| K8s / Argo CD / CICD | 集群、命名空间、工作负载、RBAC、同步、备份、Argo CD 应用、Webhook                    | `biz_k8s_*`、`biz_sync_*`、`biz_velero_*`、`biz_argocd_*`、`biz_cicd_webhook_*`        | bizscope 只读引用检查 `biz_k8s_cluster`（ARCH-F-03）；opsinit 直读 `biz_k8s_cluster`/`biz_argocd_application`（ARCH-F-04）                                    |
| Observability        | 监控目标、告警规则/事件、通知                                                        | `biz_observability_*`                                                                  | opsinit 直读 `biz_observability_alert_event`（ARCH-F-04）                                                                                                     |
| FileDist             | 文件任务、分发元数据/内容                                                            | `biz_filedist_*`                                                                       | opsinit 直读 `biz_filedist_task`（ARCH-F-04）                                                                                                                 |
| ModuleGovernance     | 模块/集成状态、治理审计                                                              | `biz_ops_module_state`、`biz_ops_integration_state`、`biz_ops_module_governance_audit` | 公开读取；opsinit 写入运行时状态                                                                                                                              |
| OpsInit / 预检       | 预检控制                                                                             | `biz_preflight_control` 等                                                             | 组合根自有                                                                                                                                                    |

模块关闭后的历史数据访问规则：现状为"禁用模块不注册路由/不启动任务、数据保留在库中供重新启用或数据库级运维访问"；没有硬删除逻辑。模块关闭时工作台/其他模块对历史数据的访问若依赖直读表（ARCH-F-01/F-04），可能出现未声明的部分可见；建议在 S4/UX-002 明确"模块关闭后历史数据仅管理员只读或不可见"的规则。

## ARCH-005：API / Capability 契约目录

- 公开能力接口位于 `backend/modules/business/capability/`（如 `CMDBHostDiscoveryCapability`、目标选择契约、`BizScopeReader`、`K8sTargetReader` 等）与各模块导出的 `*Capability`/Reader 接口；目标选择 DTO/错误/事务句柄已收敛到 `business/capability`（2026-12-24 收尾）。
- 能力主要提供方：CMDB 提供主机发现/归属/远程目标、Deploy 提供部署目标/状态、Service 提供实例/服务读取、BizScope 提供业务域过滤、K8s 提供目标读取、Secrets/Credential 提供凭据引用、Metrics 提供指标。
- 权限：各模块 `permission_routes` 绑定（bizscope、cicd/argocd、cmdb、deploy、filedist、k8s、service、shared）；handler 使用权限中间件与 DataScope/租户组；业务路由共 373 条。
- 契约缺口（P2，ARCH-F-07）：当前能力接口缺少统一的版本标注、明确的幂等/超时/错误码兼容矩阵文档（部分模块仅在代码注释/错误 key 中体现）；跨模块错误多依赖 `business.module_governance.integration_disabled` 与模块特定错误；幂等中间件全局挂载但各写接口的幂等键策略需在 FLOW-017/S5 复核。
- 跨模块私有包引用：observability 直接 import `cmdb/host` 与 `bizscope`，k8s 直接 import `cmdb/host`（ARCH-F-01/F-02）；其余模块有零散 `shared` 工具依赖（允许）。
- 私有表访问：observability、bizscope、opsinit 三处直接读其他模块表（ARCH-F-01/F-03/F-04）。

## ARCH-006：事件与异步任务地图

| 任务                            | 所属模块      | 调度/启动         | 多副本协调                                             | 取消/关闭                                | 失败/重试/审计                                | 备注                                     |
| ------------------------------- | ------------- | ----------------- | ------------------------------------------------------ | ---------------------------------------- | --------------------------------------------- | ---------------------------------------- |
| `cmdb-webshell-sessions`        | CMDB          | lifecycle starter | 会话超时清理（库状态）                                 | lifecycle Stop                           | 会话记录/审计                                 | —                                        |
| `cmdb-schedule-scheduler`       | CMDB          | lifecycle starter | 租约/续租/接管 + fencing 设计（CMDB Phase 4 定时任务） | lifecycle Stop                           | 调度历史/审计；至少一次 + 幂等                | S2 CMDB-012 需实测 fencing 与多实例竞争  |
| `cmdb-recording-retention`      | CMDB          | lifecycle starter | 保留期清理（幂等按表）                                 | lifecycle Stop                           | 录屏保留/删除                                 | 默认关闭，关闭时不清理                   |
| `k8s-rbac-sync`                 | K8s           | lifecycle starter | 集群内周期同步（无 leader 选举）                       | lifecycle Stop（4s 超时包装）            | 漂移告警/日志；用户状态钩子 `k8s-rbac-revoke` | 多副本可能重复同步，ARCH-F-06            |
| `k8s-sync-center`               | K8s           | lifecycle starter | 同步中心（无明确分布式锁）                             | lifecycle Stop                           | 同步状态记录                                  | 多副本重复调度风险                       |
| `k8s-backup-reconciler`         | K8s           | lifecycle starter | 备份状态协调                                           | lifecycle Stop                           | 备份记录                                      | 多副本重复处理风险                       |
| `observability-alert-evaluator` | Observability | lifecycle starter | 评估器（未见 leader 选举）                             | lifecycle Stop                           | 告警规则/事件/去重/恢复                       | 多副本重复评估可能重复事件，ARCH-F-06    |
| `argocd-reconciler`             | CICD          | lifecycle starter | 状态对账（无 leader 选举）                             | lifecycle Stop                           | Argo CD 应用状态                              | 外部 provider 受限                       |
| `filedist-runtime`              | FileDist      | lifecycle starter | 运行时分布式锁（MySQL 锁，按任务）                     | lifecycle Stop                           | 任务状态/重试                                 | 多副本锁语义待 S4 实测                   |
| `deploy-queue-reconciler`       | Deploy        | lifecycle runner  | `RunQueueReconciler` 队列对账（无独立 coordinator）    | 仅 ctx 取消（`AddRunner` 无自定义 stop） | 任务状态/租约/T19 远端取消风险                | 多实例对账/取消语义待 FLOW-017/019 与 S4 |

- 事件/钩子：`contracts.RegisterUserStatusChangeHook("k8s-rbac-revoke")`、dashboard section provider、shutdown hooks（`ops-background-loops`、k8s 兼容 hook 名唯一化）。未发现通用消息队列/事件总线；跨模块异步主要靠数据库状态 + 后台 reconcile。
- 死信/重试：部署/任务状态表含失败重试入口（业务级）；无统一死信队列；S4/S5 需逐任务复核重试上限、幂等键与审计。

## ARCH-007：模块内聚与跨模块耦合审查

已修复（FYI，来自 2026-12-24 收尾代码）：`k8s/sync` 的 VMProbe/血缘已改走 `capability.CMDBHostDiscoveryCapability`；`filedist` 不再 import cmdb；k8s 兼容后台上下文不再裸用 `context.Background()`。

当前发现：

1. 共享 Repository/Model：各模块使用 GORM 直接查询本模块表；跨模块直接表读取见 ARCH-F-01/F-03/F-04；未发现跨模块共享 model/repository 结构体（除 `shared` 通用工具）。
2. 一个模块直接修改另一模块数据：未发现明显跨模块写入（收尾已修复 k8s VMProbe 写入 `biz_cmdb_host`）；但直接读取绕过能力契约，仍破坏所有权。
3. 业务规则复制：目标选择/部署状态语义基本集中在 capability/deploy；observability 的 BizScope/CMDB 过滤规则在模块内重复实现（依赖直读），需在能力收敛后去重。
4. 前端拼装跨模块业务逻辑：业务页面按模块隔离，路由守卫按模块前缀；工作台聚合只读展示（`opsinit/dashboard_provider.go` 后端聚合，非前端拼装）。
5. 关闭可选模块导致其他模块启动失败：CMDB 禁用时 K8s `hostService` 为 nil、FileDist 依赖 capability 检查、Service/Deploy 使用能力可空；`deploy.service.state` 为 Required，硬依赖缺失应触发启动诊断（`initGovernancePlan` 预检）。未发现必选模块缺失时的半初始化；仍建议 S4 对所有组合逐一实测。

## ARCH-008：数据库迁移与数据兼容性

- 迁移文件：`backend/pkg/database/migrations` 共 58 个 up（含 down 成对），编号无重复、无缺失 down；overlay `businessMigrations` 52 个与服务包内同名副本 52/52 字节一致。
- 业务迁移前缀覆盖：`biz_cmdb_*`、`biz_k8s_*`、`biz_sync_*`、`biz_velero_*`、`biz_argocd_*`、`biz_cicd_webhook_*`、`biz_deploy_*`、`biz_observability_*`、`biz_filedist_*`、`biz_application/biz_service/biz_service_instance`、`biz_business_scope/environment`、`biz_ops_module_state/integration/governance_audit`、`biz_preflight_control`。
- 顺序/幂等：由统一迁移器按编号执行；up 脚本普遍使用 `CREATE TABLE IF NOT EXISTS`/索引检查；未在本轮逐条审查锁表风险、大表 ALTER、不可逆 down（ARCH-F-09，P2，留待 REL-006/ARCH-008 深审）。
- 多版本部署兼容：迁移只向前；应用回滚兼容性没有逐迁移文档；不可逆迁移需要备份/前向修复方案（REL-007/008）。
- Overlay 副本一致性自检 PASS；未发现缺失 overlay 登记的迁移或漂移。

## ARCH-009：前端路由、权限和上下文传递

- 业务前端 overlay 模块 10 个：`Cmdb`、`BizScope`、`Service`、`Deploy`、`Filedist`、`K8s`、`CICD`、`Observability`、`OpsInit`、`ModuleGovernance`；组件注册表 38 项。
- 路由守卫：`frontend/src/modules/business/modulegovernance/routeGuardRegistry.ts` 包裹业务路由；`RouteGuard.tsx` + `routeGuardState.ts` 按路径前缀映射 8 个可见业务模块（cmdb/bizscope/k8s/service/deploy/filedist/observability/cicd），根据菜单可见性与模块状态决定放行/`PageForbidden`。ModuleGovernance/OpsInit 为内部常驻页面，不在 8 个模块前缀内（对应 ARCH-F-08，需确认是否为有意的内部例外）。
- 菜单/按钮权限：业务页使用菜单动作权限控制；受限角色只读/隐藏已在既有 CMDB/k8s/module-governance smoke 中覆盖（未在本轮浏览器脚本重复执行，见 S0-F-06）。
- 上下文：页面深链按资源 ID（如 host/cluster/service/task id）导航；租户由登录态与请求头/中间件传递；DataScope 在后端查询层强制。工作台导航聚合数据来源为 opsinit 直读表（ARCH-F-04）。
- 未发现前端绕过模块禁用直接调用后端 API 的路径（后端路由未注册/集成开关在 API 层校验）；权限失败的后端负向测试需 S5 系统补齐。

## ARCH-010：架构整改决策与分级

| 发现 ID   | 级别 | 分类                   | 说明                                                                                                 | 建议归属任务                                                 |
| --------- | ---- | ---------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| ARCH-F-01 | P1   | 必须修复的边界错误     | Observability 直接 import `cmdb/host`、`bizscope` 并直读 `biz_cmdb_host`/`biz_business_scope`        | S3/S4 契约修复任务（能力化 host target / bizscope filter）   |
| ARCH-F-02 | P1   | 必须给出契约/例外决策  | K8s 组合根与 install 持有具体 `*host.HostService`（CMDB 类型）                                       | 架构决策 + K8s/CMDB 能力契约任务                             |
| ARCH-F-03 | P2   | 可在业务闭环中顺带修复 | BizScope 只读查询 `biz_application`/`biz_k8s_cluster`/`biz_deploy_task` 做引用检查                   | 与 ARCH-F-01 合并为跨模块只读能力核查                        |
| ARCH-F-04 | P2   | 契约/例外决策          | OpsInit 工作台直读 5 张模块表做聚合                                                                  | UX-002/FLOW 聚合能力或明确 Ops-owned read-model 例外         |
| ARCH-F-05 | P2   | 低风险技术债           | 2026-12-22 模块治理架构文档已落后于当前代码（k8s/filedist 已解耦）                                   | 文档同步任务（更新 `docs/architecture/module-governance/*`） |
| ARCH-F-06 | P2   | 运行时质量风险         | 多副本下 k8s/observability/argocd/deploy 任务无 leader 选举/租约；deploy reconciler 无独立 stop 回调 | MOD-006/007 运行时任务                                       |
| ARCH-F-07 | P2   | 契约文档缺口           | Capability 目录缺少统一版本/幂等/超时/错误码兼容矩阵                                                 | ARCH-005 文档任务                                            |
| ARCH-F-08 | P2   | 待确认例外             | 前端路由守卫未覆盖 ModuleGovernance/OpsInit（内部常驻）                                              | S4 MOD-010 前确认                                            |
| ARCH-F-09 | P2   | 低风险技术债           | 迁移逐条锁表/回滚/数据兼容未深审                                                                     | REL-006/007/008                                              |
| ARCH-F-10 | P2   | 低风险技术债           | Deploy 仍 import cmdb 包以使用类型别名/`DeployCMDBCapability`（兼容别名，收尾约定保留）              | 后续能力纯净度任务，非本阶段必须                             |

**不值得本阶段处理的重构建议**：不拆微服务；不重写 GraphStage/Deploy DAG；不为了形式把组合根拆成插件框架；不对已通过的 shared 工具/能力包做命名重排。

## 四条黄金路径现状与差距（供 S3 backlog 输入）

1. **主机 → BizScope → Service → Deploy → Observability**：已有真实环境证据（2026-12-08 service-catalog-monitoring-linkage：115 项真实 SSH+Prometheus、26/26 smoke）；本轮未重跑。差距：Observability 直读表（ARCH-F-01）；部署成功≠服务健康的状态区分需 FLOW-006 实测；集成关闭/主机替换场景待 FLOW-008 与 S4。
2. **K8s → Workload → Service → Deploy/Argo CD → Observability**：K8s 核心、Argo CD 集成、同步中心与可观测性跳转代码已存在；Argo CD 真机 provider 仍开放（STATUS）。差距：Sync Succeeded 与服务健康的语义区分（FLOW-012）；K8s 可观测性上下文与授权（FLOW-014）；CMDB 集成关闭独立运行（FLOW-011）需实测；架构耦合 ARCH-F-02。
3. **Deploy 预览/执行/部分失败/重试/回滚**：服务端预览、目标快照、orchestrator、状态机、DAG 画布已有实现与既有测试/UX 证据（2026-11-30 UX-01 等）；既有证据记录 T19 远端取消不停止远端命令、租约释放但远端状态未知的风险，以及长时全量套件超时记录。差距：FLOW-015 目标变化冲突保护、FLOW-017 取消/超时传递、FLOW-018 部分失败定向重试、FLOW-019 回滚真实能力（无真实能力必须禁用/标记，不得伪造成功）、FLOW-020 回写幂等审计需按当前 SHA 复验。
4. **告警 → 资源定位 → 日志/链路/变更**：告警规则/事件/去重/恢复/确认/关闭/静默与资源关联代码、AlertCenter 前端存在；差距：FLOW-021 需验证 Service/Instance/Host/Pod 资源定位闭环，FLOW-022 需验证日志/链路/最近部署变更/审计关联以及数据源不可用/无权限/模块关闭分别呈现；当前不得用假数据通过验收，若数据源不足应形成明确限制和后续计划。
