---
title: Ops 模块化治理 P0-5 Kubernetes 核心与 CMDB 子能力边界
doc_type: Assessment
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
  - docs/architecture/module-governance/module-inventory.md
  - docs/architecture/module-governance/module-dependency-matrix.md
---

# P0-5 Kubernetes 核心与 CMDB 子能力边界

任务书：§3 P0-5。只读审查，基线 `HEAD 0e10578806b85f44d4d976fb4868be2af2b5b68f`。

## 1. 子目录逐项核查

| 子目录             | 是否依赖 CMDB          | 依赖方式/证据                                                                                                                                                                                                                                                                                                  | 结论                                                 |
| ------------------ | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `cluster`          | 否（依赖 BizScope）    | `cluster.NewClusterService(db, readers...)`；`getBusinessScope` 仅在创建/更新带 `BusinessScopeID>0` 或 `applyBusinessScopeUpdate` 时调用 `bizScopeReader.GetActive`（`cluster_service.go:200-213,298-320,751-758`）；`GetMeta` 返回 `cluster.BusinessScopeID, cluster.DeptID`（`:713`）                        | 核心；BizScope 可选（归属展示/校验）                 |
| `workload`         | 否                     | `NewWorkloadService(clusterSvc, namespaceSvc)`；仅用 cluster/namespace 与 RBAC                                                                                                                                                                                                                                 | 核心                                                 |
| `namespace`        | 否                     | `NewNamespaceService(clusterSvc, db)`；仅用 cluster                                                                                                                                                                                                                                                            | 核心                                                 |
| `configmap`        | 否                     | `NewConfigMapService(clusterSvc, namespaceSvc)`                                                                                                                                                                                                                                                                | 核心                                                 |
| `secret`           | 否                     | `NewSecretService(clusterSvc, namespaceSvc)`                                                                                                                                                                                                                                                                   | 核心                                                 |
| `release`（helm）  | 否                     | `NewReleaseService(db, clusterSvc, namespaceSvc)`；`SetReferenceChecker(releaseSvc)` 用于集群删除引用检查                                                                                                                                                                                                      | 核心                                                 |
| `ingress`          | 否                     | `NewIngressService(db, clusterSvc, namespaceSvc)`                                                                                                                                                                                                                                                              | 核心                                                 |
| `service`          | 否                     | `NewServiceService(clusterSvc, namespaceSvc)`                                                                                                                                                                                                                                                                  | 核心                                                 |
| `storage`          | 否                     | `NewStorageService(db, clusterSvc, namespaceSvc)`                                                                                                                                                                                                                                                              | 核心                                                 |
| `helm`             | 否                     | `NewHelmService(db)` + `SetK8sServices(clusterSvc, namespaceSvc)`                                                                                                                                                                                                                                              | 核心                                                 |
| `sync`             | **是（部分）**         | `SyncEngine` 持有 `scopeReader bizcap.BizScopeReader`（血缘解析 `lineage.go:129-141`）；`VMProbeAdapter.Discover` 直接 `db.Model(&host.Host{}).Updates(connectivity_state/observed_at)`（`infra_adapters.go:130-179`，import `cmdb/host`）                                                                     | 核心引擎 + CMDB 适配器子能力（直接写表，需 P2 收敛） |
| `install`          | **是（强，具体类型）** | `InitK8sModule` 传 `hostService *host.HostService` → `install.InitInstallModule(installGroup, db, hostService)`（`k8s.go:123,154`）；`InstallService.Create` 用 `s.hostService.WithTenantContext(...).List(host.HostListQuery{...})` 校验 `hostIP` 存在（`install.go:212-218`）；`hostService==nil` 时跳过校验 | 子功能（主机安装），依赖 CMDB；核心不应被其拖累      |
| `backup`（Velero） | 否                     | `InitBackupModule(backupGroup, db, clusterSvc, namespaceSvc)`；`StartAll(context.Background(), db, clusterService)` 启动 reconciler（`backup/backup.go:29`）                                                                                                                                                   | 核心/可选（外部 Velero CRD）；当前无 Shutdown Hook   |
| `rbac`             | 否                     | `InitK8sRBACModule(r, db, clusterSvc)`；Base `businessauth.OwnerLifecycleReader`、`UserStatusChangeHook`；`rbacSvc.Start(context.Background())`（`k8s.go:215,223`）                                                                                                                                            | 核心                                                 |
| `pkg`              | 否                     | client factory / pool / impersonation identity                                                                                                                                                                                                                                                                 | 支撑                                                 |

## 2. `InitK8sModule` 中 HostService 与 BizScope 实际使用场景

`k8s/k8s.go:123-252`：

- `hostService *host.HostService`：仅传给 `install.InitInstallModule(installGroup, db, hostService)`（`:154`）。其余子模块（cluster/namespace/workload/release/configmap/secret/service/helm/ingress/storage/backup/rbac/sync）均不接收 `hostService`。
- `readers ...bizcap.BizScopeReader`：
  - `cluster.NewClusterService(db, readers...)`（`:127`）→ 创建/更新集群带业务域时 `GetActive`（`cluster_service.go:201,299,320,751-758`）。
  - `syncEngine.SetBizScopeReader(readers[0])`（`:197-199`）→ `lineage.go:129-141` 解析血缘中的业务域名（缺失时跳过/降级，见 `lineage.go:129` `if e.scopeReader == nil`）。
  - `install` 不接收 BizScope；`rbac` 不接收。

## 3. 任务书 6 个设计问题的结论

1. **集群连接、集群同步、Workload、Namespace 等核心功能是否依赖 CMDB？**
   **否**。`cluster`/`namespace`/`workload`/`configmap`/`secret`/`service`/`ingress`/`storage`/`helm`/`release`/`rbac` 均不持有 `host.HostService`，也不 import `cmdb`。`sync` 引擎核心不依赖 CMDB，但内置 `VMProbeAdapter` 直接读写 `biz_cmdb_host`。
2. **安装集群/节点、远程执行、主机凭据是否依赖 CMDB？**
   **是**。`install` 通过 `*host.HostService.List` 校验主机存在（`install.go:212-218`）；远程执行/凭据在 install 执行器链路（`install_executor.go`）及 `cmdb` 远程访问能力中。`k8s` 自身无主机凭据解析实现，依赖 CMDB 主机记录/凭据引用。
3. **业务域字段是否是权限控制必需，还是仅是归属展示/过滤？**
   **归属/过滤为主**：`cluster.BusinessScopeID` 用于创建/更新校验（`getBusinessScope`）与按业务域筛选（`cluster_service.go:124-125`）；数据权限由 `GetClientset(clusterID, dataScope)` 的 `common.DataScopeReq` 提供（`cluster_service.go:38` 等），不依赖 BizScope Reader 本身。血缘中的业务域名仅为展示（`lineage.go:129-141`，reader 缺失时降级）。
4. **不启用 CMDB 时，K8s 核心管理能否安全运行？**
   **能**，前提是 `InitK8sModule` 允许 `hostService` 为可选/可 nil（当前签名必填具体类型，`k8s.go:123`）并让 `install` 子功能返回明确“CMDB 未启用/集成关闭”错误；`sync` 的 `VMProbeAdapter` 需在 CMDB 不可用时禁用或改走 capability。核心路由/迁移/后台任务（rbac/sync/release）不依赖 CMDB。
5. **不启用 BizScope 时，K8s 数据权限是否仍可正确执行？**
   **是**。数据权限走 Base `DataScope`（`GetClientset(..., dataScope)`、`TenantScopedBusinessGroup`）；BizScope 仅用于集群业务域归属校验与血缘名称展示。BizScope 关闭时带 `BusinessScopeID` 的集群创建/更新应返回明确错误，其余核心管理仍可执行；不得把 BizScope 未启用解释为放宽 DataScope。
6. **哪些 K8s 子功能必须显式标注依赖？**
   - `k8s/install`：依赖 CMDB（主机校验/主机安装/远程执行）；集成 ID 候选 `k8s.cmdb.remote_install`。
   - `k8s/sync` 的 VM 发现适配器：依赖 CMDB 主机表/连通性（当前直接写表，需改为 capability 或禁用适配器）。
   - `k8s/cluster` 的业务域归属与 `k8s/sync` 血缘业务域名：可选依赖 BizScope。
   - `k8s/backup`：依赖外部 Velero CRD；与 CMDB 无关。

## 4. 设计结论（供 ADR-001/002/003）

- K8s 核心（cluster/namespace/workload/configmap/secret/service/ingress/storage/helm/release/rbac/backup）不依赖 CMDB/BizScope。
- `InitK8sModule` 的 `hostService` 参数应收敛为可选依赖（如 `install.TargetResolver` 接口或可空 `*host.HostService`），仅在 `install` 子功能使用；核心不因 CMDB 未启用整体无法启动。
- `k8s/sync/infra_adapters.go` 直接写 `biz_cmdb_host` 表属跨模块直接写表，应在 P2 改为 capability（如 `CMDBHostConnectivityRecorder`）或在 CMDB 关闭时禁用 VM 适配器。
- 子功能状态应区分：可用 / 集成未启用 / 依赖模块未启用 / 外部连接未配置 / 初始化失败；不把整个 K8s 模块标为 disabled。
- 后台任务（rbac/sync/backup）纳入模块生命周期与统一 parent context（见 P0-6）。
