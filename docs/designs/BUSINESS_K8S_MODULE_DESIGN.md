---
title: Kubernetes 业务模块设计
doc_type: Design
layer: business/k8s
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
updated_at: 2026-12-30
---

# Kubernetes 业务模块设计

English version: [BUSINESS_K8S_MODULE_DESIGN.en.md](./BUSINESS_K8S_MODULE_DESIGN.en.md)

> 状态说明：Active（Service CRUD 和外部运行矩阵为 V1 冻结目标）

[Web 集群交付目标设计](#14-web-集群交付目标设计) 与 [执行队列](../../.harness/tasks/2026-12-30-ops-delivery-001/EXECUTION_QUEUE.md) 约束后续建设。下列 1–13 节保留原阶段合同，未验收的新能力不能对外宣称可用。

## 1. 目标与事实源

`business/k8s` 在明确的 Cluster ownership、NamespaceBinding、权限和并发控制下管理多集群运行态与发布。

- `Cluster` 是已登记集群的稳定业务身份，保存编码、环境、BizScope/department 归属、受保护 credential metadata 和同步摘要。
- Kubernetes API 是 Namespace、Node、Deployment、StatefulSet、DaemonSet、Service、ConfigMap、Secret 和 Pod 运行态的唯一事实源。
- `NamespaceBinding` 是 namespace mutation 的业务授权边界，保存 BizScope、environment 和 allowed actions。
- `Release` 是不可变发布意图与观测记录，不是 Workload 副本。
- Service Catalog 只引用 cluster/namespace/workload，不复制运行态对象。

## 2. 跨模块边界

- Cluster 通过 `BizScopeReader.GetActive` 验证业务域，不直读 BizScope 表。
- Service 通过 `K8sTargetReader` 验证 target，不直接依赖 Cluster/Namespace service。
- Cluster 删除通过 `ReferenceChecker` 检查 Release 和 ServiceInstance 引用。
- 所有 Kubernetes 调用先验证 Token、Casbin、DataScope、Cluster ownership 和 NamespaceBinding。
- VM Deploy 与 Kubernetes Release 共享 Service 身份和审计语义，但不共享执行器或任务表。

## 3. 功能范围

| 能力      | 当前基线                                                               | V1 要求                                                                          |
| --------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Cluster   | list/get/create/update/delete、sync、nodes、credential metadata/rotate | 并发安全 ClientPool、凭据不回显、外部连接证据                                    |
| Namespace | list/create/delete + NamespaceBinding                                  | ownership/action 校验，Delete 使用 resourceVersion                               |
| Workload  | list、pods、events、logs、scale、restart                               | scale/restart stale write 返回 409                                               |
| ConfigMap | 结构化读取/写入                                                        | scope、audit、resourceVersion 一致                                               |
| Secret    | 结构化管理                                                             | API/日志/审计永不返回 value                                                      |
| Release   | create、rollback、reconcile、rollout 观测                              | 幂等、不可变 intent、超时后只 reconcile                                          |
| Service   | 尚未闭环                                                               | list/get/create/update/delete，结构化 type/selectors/ports，强制 resourceVersion |

## 4. Cluster 与凭据

- kubeconfig 通过受保护写通道存储；读接口只返回 provider、version、fingerprint、updatedAt 等 metadata。
- credential rotate 创建新版本并使新连接使用新版本；旧 client entry 安全淘汰。
- 删除 Cluster 前检查 Release、ServiceInstance 和其他 owner 引用，并记录审计。
- Sync 有明确超时，不把 API timeout 写成集群不存在。

### 4.1 ClientPool 并发合同

1. 不得在持有 `RLock` 时修改 `lastUsed`。
2. entry replace、credential rotation 和 cleanup 使用一致锁策略。
3. kubeconfig parse、client build 和网络调用不持有全局写锁。
4. 同 cluster 并发初始化使用 double-check insertion 或 singleflight 等价协调。
5. 测试覆盖同集群、不同集群、rotation、cleanup、expired entry 和 race。

## 5. NamespaceBinding

NamespaceBinding 至少包含：`cluster_id`、`namespace`、`business_scope_id`、`environment`、`allowed_actions` 和审计字段。

- Create Namespace 先创建/验证 binding，再调用 Kubernetes；外部失败时清理未生效 binding。
- 每个 namespace mutation 调用 `RequireWrite(cluster, namespace, action)`。
- 不存在、inactive、cross-scope 或 action 未授权的 binding 默认拒绝。
- 删除 Namespace 要求 `resourceVersion`，并检查 ServiceInstance/Release 引用和资源清理影响。

## 6. Workload 与 Pod

- Workload list 支持 cluster、namespace、kind、keyword 等筛选。
- 详情上下文显示 replicas、ready、image、generation、resourceVersion、conditions 和 Pod 摘要。
- Scale 只允许 Deployment/StatefulSet，并要求 expected resourceVersion。
- Restart 在 apply 前验证 expected resourceVersion，记录目标和审计。
- Pod logs 只在授权 namespace 内读取，设置大小/时间限制并执行统一脱敏。
- Workload events 只读返回工作负载自身及其 Pod / ReplicaSet 的事件，按最近发生时间倒序，单次最多 200 条；复用 namespace read 与 `business:k8s:workload:view`，不新增写权限。
- API timeout、forbidden、not found、conflict 和 rollout failure 使用不同错误 key。

## 7. ConfigMap、Secret 与 Service

### ConfigMap

- 使用结构化 key/value API，不接受任意 shell 或未验证 YAML。
- Create/Update/Delete 验证 NamespaceBinding 和 resourceVersion。

### Secret

- Create/Update 接受受保护输入；list/get 只返回 name、type、keys、resourceVersion 和 metadata。
- Secret value 不进入响应、错误、日志、审计、导出或 evidence。

### Service（V1 冻结目标）

- 路径位于 `/api/v1/business/k8s`，按 cluster + namespace 定位。
- list/get/create/update/delete `corev1.Service`。
- Create/Update 只接受结构化 `type`、`selectors` 和 `ports`；不接收任意 YAML 字符串。
- Update/Delete 必须携带 `resourceVersion`；stale write 返回 HTTP 409 与稳定错误 key。
- Cluster、Namespace ownership 和 DataScope 检查是 mutation 前置条件。
- 每个 mutation 有独立 action permission、审计 metadata、loading/error/conflict UI 状态。

## 8. Release 状态机

```text
pending -> applying -> succeeded
                    -> failed
                    -> timed_out -> succeeded | failed
```

1. 在 Cluster 锁内提交不可变 `pending` intent、请求快照、操作者、目标和幂等键。
2. 条件更新为 `applying`，读取并持久化变更前观测。
3. 调用 Kubernetes Update，保存 target generation/revision。
4. 有界观察 rollout；单次 Update 成功不代表 Release 成功。
5. 终态使用条件转换；重复收口幂等，冲突终态显式失败。
6. `timed_out` 或结果不确定时只做 Reconcile，不盲目重复 mutation。

同一 `idempotencyKey` + 同一请求快照返回既有 Release；相同键配不同快照返回 409。

## 9. UI 与交互

- Cluster 列表/详情展示业务域、环境、连接状态、credential metadata、节点和 namespace 上下文。
- Workload 页支持筛选、Pod 查看、日志、scale 和 restart；动作只在 permission + binding + state 满足时出现。
- Release 页显示 immutable target、请求 revision、状态、rollout 副本、最后 condition、错误摘要和 reconcile。
- Service 管理放在 cluster/namespace 上下文内，避免新增孤立一级导航。
- 409 冲突显示“资源已变化”，保留用户输入并提供刷新后重试，不静默覆盖。
- Secret 页面不提供 reveal/copy value 行为。
- loading、empty、error、forbidden、conflict、timeout、partial cleanup 都是独立状态。

## 10. 权限与审计

权限按 Cluster、Namespace、Workload、ConfigMap、Secret、Service、Release 的 view/create/update/delete/scale/restart/logs/rollback/reconcile 分离。

所有 mutation 审计至少记录 actor、action、cluster、namespace、kind/name、business scope、request ID、resourceVersion、before/after 摘要和 result。秘密数据只保存 redacted summary。

## 11. 外部运行验收

在隔离且明确授权的测试集群执行：

1. 登记 Cluster 并验证 kubeconfig 不回显。
2. 创建带 task ID 后缀的 Namespace。
3. 创建/更新/删除 Nginx Deployment + Service。
4. 创建/更新/删除 Redis Deployment + Service，并从临时 Pod 验证 DNS/TCP。
5. 验证 forbidden RBAC、DataScope denial、stale resourceVersion 和 API timeout。
6. 删除所有测试资源并记录 cleanup。

证据必须记录命令/API、对象、actor、时间、响应、耗时和清理结果；禁止使用生产 namespace。

## 12. 非目标

T01（2026-11-20-ops-review-baseline-and-decisions）冻结补充：Cluster/凭据、NamespaceBinding、Velero 均归 T04 核心租户隔离主范围（迁移 000041），Helm/Install/Release 为 T14 扩展范围（迁移 000042）；Helm 仅 DB 登记快照不执行真实安装；资产关系（Pod→Node→VM）无实体承接，收窄为独立后续能力。详见 [T01 证据](../../.harness/evidence/2026-11-20-ops-review-baseline-and-decisions/baseline-verification-20261123.json)。

- V1 不建立 Kubernetes 对象到 CMDB 的全量同步。
- V1 不实现 GitOps、Helm controller、跨集群调度或 Cluster Admin 默认授权。
- V1 不把 Kubernetes Release 合并进 VM Deploy 执行器。
- P1 前不建立通用 Resource/Kubernetes fact copy。

## 13. 验收

- ClientPool 并发/race 测试通过，无 `RLock` 写入或慢操作持全局写锁。
- Cluster、Namespace、Workload、ConfigMap、Secret、Release 的权限/DataScope/ownership 负向用例通过。
- Service 结构化 CRUD、409 和 secret non-disclosure 通过。
- Release 幂等、timeout/reconcile、rollback 和引用删除竞态结果确定。
- 外部 Nginx/Redis matrix、错误矩阵和 cleanup evidence 完整。
- 菜单、权限、i18n、migration、frontend build 和 V1 冻结门禁通过。

发布状态以 [V1 冻结检查表](../V1_RELEASE_CHECKLIST.md) 为准。

## 14. Web 集群交付目标设计

### 14.1 产品与代码边界

产品、菜单、表单、通知、帮助和交付报告使用 Kubernetes 全称。保留既有 business/k8s 目录、business.k8s 模块 ID、路由、权限、表名、翻译键、Go/TypeScript 符号和第三方协议字段。重命名不能造成历史链接失效、权限重置或数据迁移。运行时展示名任务见 KUB-01。

集群交付位于 Ops 的 Kubernetes 模块内。一个 Go 进程托管 API 和限并发后台作业，一个前端工程，共用数据库和 Redis。平台可先在单台管理机启动，启动不要求已有目标集群。禁止为开发另起管理服务。复用 Base 认证、租户、审计及 Ops 凭据引用与任务基础设施。集群交付拥有节点计划、执行状态和集群生命周期，跨模块通过窄接口传递稳定 ID、受限操作和版本，禁止直读其他模块私表或回环 HTTP。未来抽取以契约测试、数据所有权清单和可替换适配器为前提。

模块目录已将 CMDB 与 BizScope 列为可选，但现有主机安装依赖 CMDB，已有集群内安装也不能证明裸机可交付。保留这些路径，新增独立的节点录入和凭据引用入口。直接录入只保存执行所需的节点身份、地址、主机指纹和授权引用，不建立第二套资产台账。CMDB 启用后可授权选机；停用后已引用资产不得自动转换为无约束直连。原生管理不能强依赖 Deploy、应用、组件中心或可观测性。

项目关闭时，已绑定范围仍须验证原授权，无法验证时拒绝写操作；新建的非项目集群必须显式授予集群与命名空间权限。所有阶段复核租户、数据权限、操作权限和目标，禁止默认全局管理权限。停用模块阻止新任务，已有任务进入可恢复的安全停止点，保留审计和清理入口。

### 14.2 Web 交付流程

| 阶段       | 操作及验收                                                                                                                                                                                                                               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 入口       | 新建集群、导入已有集群分流。导入只验证身份、连接、版本与权限，禁止初始化节点。展示纳管来源、可操作范围与缺失能力                                                                                                                         |
| 基础与介质 | 选择名称、版本、系统、架构、运行时、在线或离线。离线先校验介质摘要、来源、架构、依赖和镜像齐备，可直接预载；不得依赖待建集群中的 Harbor                                                                                                  |
| 节点与拓扑 | 手动录入、批量导入或授权选机。分配控制面、工作节点和存储，检测重复主机、已有集群成员、磁盘、时间、系统依赖和凭据权限。首批限定单控制面与内置 etcd，高可用另验                                                                            |
| 网络与存储 | 统一 API 地址、负载均衡、节点网卡、Pod 与 Service 网段、DNS、CNI、数据目录和存储类。检测地址冲突、证书地址及端口。不得自动清盘                                                                                                           |
| 扩展       | 按兼容矩阵选择入口、存储、监控、日志和备份。必选依赖缺失阻断，可选组件失败单独标记降级                                                                                                                                                   |
| 计划       | 逐项列出通过、警告、阻断、未知及处理建议。必选未知不能通过。展示受影响主机、配置差异与不可回退动作。预检后单独确认，快照变化返回冲突并重算                                                                                               |
| 执行       | 以受支持版本的 kubeadm 配置生成计划，准备系统和运行时、分发镜像、初始化首个控制面、安装网络、加入其余节点、安装扩展、验收。明确阶段依赖，不能等待未装网络的节点全部 Ready 才安装网络                                                     |
| 恢复       | 每集群互斥、每节点检查点、任务租约、脱敏日志和断线续看。浏览器断开不终止任务。进程重启先查远端事实，再续跑安全步骤。禁止盲目重做 init、join 或 reset。取消不等于卸载                                                                     |
| 交接       | 独立验证 API、节点 Ready、系统 Pod、跨节点网络、DNS、声明的存储与工作负载。初始化 Namespace、配额、RBAC、ServiceAccount 和仓库绑定。按所选蓝图实测私有镜像拉取、配置访问、最小权限及应用健康。分别显示集群就绪、初始化进度与应用交付状态 |

运行凭据只经授权引用获取。加入令牌、私钥、证书密钥和管理员配置不得进入页面、任务快照、日志或报告。超时、控制面不可达和执行结果不确定时保留现场并暂停。删除纳管记录、退役节点、销毁集群和恢复控制面是不同操作，分别检查依赖、备份和授权。禁止销毁承载当前管理端的集群。

### 14.3 组合验收与替代范围

- 最小组合只启用必要公共能力和 Kubernetes。空环境可打开 Web 向导，接入已有集群，可通过受控节点执行能力交付新集群，原生仓库绑定可使用已有 Secret。禁用 CMDB、Deploy、组件中心、可观测性后服务端和页面均需回归。
- 组合模式可选 CMDB、项目环境、Harbor、Nacos 与告警。组件中心维护账号和权限，Kubernetes 管理命名空间内的 Secret 与绑定；切换模式不改变原资源所有权。
- 反向组合停用 Kubernetes 后，主机和传统部署仍可工作，集群入口、后台同步和新增写操作按模块策略停用。验证同一产物、单管理进程和内存峰值。
- 对照 KubeSphere 的工作空间授权、资源浏览和排障，以及 Rancher 的多集群纳管、项目授权和生命周期，按客户实际使用场景保留差距表。迁移演练应覆盖既有项目、授权、入口、存储、扩展、监控、备份和回退。原控制器负责的资源先只读对照，逐项确认唯一写入者后切换。未完成真实环境对照前不宣称等价替代。
- 轻量开发用模拟执行器与已有远端测试集群。已有集群的资源操作测试不能替代隔离虚拟机上的 kubeadm 新装、断网、节点故障和恢复演练。高可用控制面、负载均衡、etcd 仲裁及逐版本升级分别验收。

参考 [kubeadm 初始化](https://kubernetes.io/docs/reference/setup-tools/kubeadm/kubeadm-init/)、[Kubernetes 高可用拓扑](https://kubernetes.io/docs/setup/production-environment/tools/kubeadm/high-availability/)、[KubeSphere 集群可见性](https://www.kubesphere.io/docs/v4.1/07-cluster-management/09-cluster-settings/02-cluster-visibility/) 和 [Rancher 已有集群接入](https://ranchermanager.docs.rancher.com/v2.14/how-to-guides/new-user-guides/kubernetes-clusters-in-rancher-setup/register-existing-clusters)。
