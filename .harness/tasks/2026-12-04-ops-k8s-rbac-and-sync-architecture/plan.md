# 多集群 K8s RBAC 权限体系与统一资源同步架构演进计划

## 1. 背景与评估修正结论

本计划承接 [pantheon-ops权限整改.txt](../../../docs/reviews/pantheon-ops权限整改.txt)，结合 `pantheon-base` v0.19.1 与 `pantheon-ops` 当前源码现状做了 4 项关键落地修正：

1. **认证路径排序对调（Impersonation 先行、OIDC 后置按需）**：
   - `pantheon-base` 已按 `SYSTEM_AUTH_CONTRACT.md` 移除 `auth/oidc`，采用 HttpOnly Cookie + Redis Opaque Token。
   - **Stage 2 优先落地受控 Impersonation + K8s 原生 RBAC**（零外部 Keycloak 依赖、无需重启存量集群 `kube-apiserver`、不侵入 Base 认证架构、立即让 K8s 原生 RBAC 生效并记录双身份审计）。
   - **Stage 4（`deferred`）保留内网 OIDC 身份独立化**，先完成集群 API Server OIDC 兼容性 PoC 再按需激活，无缝复用 Stage 1/2 的 RoleBinding 与同步控制器，支撑 `kubectl` 直连。
2. **用户禁用/租户停用权限回收（零侵入 Base）**：
   - Stage 2 同步控制器定时调用 Base 既有的 `businessauth.OwnerLifecycleReader` 扫描已禁用/删除用户与停用租户，自动转 `Revoking` 回收 K8s RBAC（配合 Impersonation 实时阻断平台新请求）；Base 侧可在 `2026-12-04-base-general-admin-backlog` 按需补充 `UserStatusChangeHook` 升级为事件秒级触发。
3. **K8s 反向同步与 CMDB 边界（防写放大与多副本脑裂）**：
   - 仅持久化**低频拓扑骨架与权限对象**（`Cluster` / `Node` / `Namespace` / `Workload` / `Service` / `Ingress` / `PV/PVC` / `RBAC Binding`）；高波动的 `Pod` 与 `Event` 保持实时直连 K8s API 或短 TTL 缓存，不写入 CMDB 主表。
   - 所有同步/对账协程持**单集群分布式租约锁**并统一接入 Base 方案 B 的 `contracts.RegisterShutdownHook`；先稳健跑通 **List + ResourceVersion + 定期对账**，再对低频资源按需开启 SharedInformer Watch。
4. **排期边界**：作为独立架构演进父任务排在 `2026-12-04-ops-grok-ux-remediation` 核心批次之后（依赖 Batch 0 P0 止血与 Batch 2 Base 方案 B 消费），不阻塞当前批次收口。

## 2. 五阶段子任务映射与执行顺序

| 阶段 | 子任务 | 优先级 / 激活 | 核心范围 | 前置依赖 |
| --- | --- | --- | --- | --- |
| **Stage 1** | [多集群授权模型与预定义角色](../2026-12-04-ops-k8s-authz-model-and-rbac-grants/manifest.json) | P1 / `core` | 租户-集群授权、用户-集群/Namespace Grant 7 态模型、四类预定义 K8s 角色模板（Viewer / Operator / NS Admin / Cluster Admin，严格非 `cluster-admin`）、高危权限隔离、完整审计与管理 UI（替代/升级旧 `NamespaceBinding`） | `ops-p0-security-and-blockers`、`ops-grok-ux-k8s-context` |
| **Stage 2** | [受控 Impersonation 与声明式 RBAC 同步](../2026-12-04-ops-k8s-impersonation-and-rbac-sync/manifest.json) | P1 / `core` | 受控 Impersonation 客户端构造（服务端会话映射 `pantheon:t<tid>:u<uid>`、严禁信任前端身份、双身份审计）+ 声明式异步 RBAC 控制器（创建/更新/撤销、撤销高优告警、失败重试、幂等、`pantheon-ops.io/*` 标签防误删外部 RBAC、外部高危 RBAC 漂移检测、联动 Base `OwnerLifecycleReader` 回收禁用用户权限） | Stage 1、`ops-base-plan-b-consumption` |
| **Stage 3** | [统一同步中心与 K8s 骨架资源自动发现](../2026-12-04-ops-sync-center-and-k8s-discovery/manifest.json) | P1 / `core` | Ops 内部统一同步与一致性模块（数据源/任务状态/差异/告警/单集群租约锁 + Base `ShutdownHook`）+ 三类数据所有权 + K8s 骨架资源 List/定期对账/可控 Watch + `Discovered/Managed/Drifted/Unreachable/Deleted` 生命周期 + 建立 `业务域→应用→Deployment→Node→VM` 关联 + 同步中心控制台 | Stage 2、`ops-real-executors-k8s-and-obs` |
| **Stage 4** | [内网 OIDC 身份认证独立化](../2026-12-04-ops-k8s-oidc-identity-federation/manifest.json) | P2 / `deferred` | 多集群 API Server OIDC 兼容性 PoC → Base 不可变用户 ID ↔ 内网 OIDC IdP（如 Keycloak）↔ 多集群身份映射、Token 有效期与撤销策略、彻底解除 KubeSphere 身份依赖并支持 `kubectl` 直连 | Stage 2 + 维护者激活 |
| **Stage 5** | [扩展其他基础设施自动发现](../2026-12-04-ops-infra-discovery-expansion/manifest.json) | P2 / `deferred` | 复用 Stage 3 统一同步中心，按需扩展虚拟机、数据库、Redis/MQ 中间件自动发现与 CMDB 资产关系同步 | Stage 3 + 维护者激活 |

## 3. 明确暂缓项（防止范围失控）

沿用原方案第十一章护栏：不做完整自定义 K8s RBAC 规则编辑器、不做任意 Role/ClusterRole 手工编辑、不做跨集群批量写运维、不做第二套用户/组织/租户体系、不做复杂双向冲突自动合并平台、不同时无验证并发建设 OIDC 与第三套身份模式。

## 4. 共同验收与安全红线

- 平台管理员不得自动获得 K8s 集群 `cluster-admin`；平台管理权限与 K8s 资源操作权限分离。
- 平台代理 ServiceAccount 必须提供最小权限 manifest（严禁 `cluster-admin`），明确限制 Secret 读取、RBAC 修改、特权 Pod、宿主机访问与 Impersonation 范围。
- 任何同步器绝对不得删除非 `pantheon-ops.io/managed-by` 标记的外部 RoleBinding/ClusterRoleBinding；发现外部高危 RBAC 变更必须触发审计与安全告警。
- 每阶段收口均需隔离多集群/多租户真实回归、Windows MinGW+CGO `go test -race ./...`、前端 lint/type-check/build/smoke 与独立安全评审。
