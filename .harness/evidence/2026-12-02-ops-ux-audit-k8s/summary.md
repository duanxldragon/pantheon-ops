# K8s 与 GitOps

## Candidate

Base 锁定 v0.19.1 / 7f5cc804b86394724d42a60dbbb559b610fa2279，起点 cad21479。运行栈、视口、角色和进程验证见[浏览器证据](../../../docs/audits/OPS-UX-EVIDENCE/README.md)。

## Verification

集群、工作负载、发布、服务、Ingress、Storage、Backup 与 Argo CD。确认 002。 [审查产物](../../../docs/audits/OPS-UX-GAP-MATRIX.md)

补齐 9 条路径 coverage、旅程与 issue 归属；retained route-sweep 静态核对为 9×5。2026-12-03 当前候选真机续验的 K8s 页面套件 **18/18**、Velero 只读同步 **1/1** 通过；具体运行边界见[UX-06 真机回执](../2026-12-02-ops-ux-final-acceptance/live-k8s-2026-12-03.json)。页面套件中的 Service CRUD/Ingress 快照仍使用 fixtures，不等于集群写操作。详见[coverage](coverage.md)、[journeys](journeys.md)、[findings](findings.md)和[commands](commands.json)。

## 2026-12-03 115 真机对象与 Service 写操作补充

在用户授权的 115 集群（cluster ID 1，k3s v1.36.3+k3s1）上，使用同一隔离数据库副本（`pantheon_ops_accept_20261203_0842`）和当前候选后端（SHA256 `86FAB69D…`）补充了真实对象旅程：

- 临时将隔离副本的 cluster 1 指向 business scope 1 / dev，创建一次性命名空间并在真实集群落地；随后在该命名空间完成 Service **真实** create → get（拿到 resourceVersion/uid 读身份）→ update（targetPort 8080→8081）→ 过期版本更新返回 **409** → delete（带 resourceVersion/uid 前置条件）→ 再读返回 **404**。
- 清理：命名空间与 Service 均已在真实集群删除，isolated clone 无残留 binding；cluster 记录的 `business_scope_id` 已恢复为 0。
- 同候选复跑 `k8s-pages.spec.ts` **18/18**、`backup-workbench.spec.ts` **1/1**。

本次共 4 次真实集群变更（命名空间创建/删除、Service 创建/删除），均有回执。完整命令、边界与缺口见[live 115 回执](live-115-object-crud-2026-12-03.json)。

## 2026-12-03 workload / Pod 只读旅程与错误码修正

在 user 授权的 115 集群（cluster ID 1）上，用同一隔离副本补齐 workload/Pod 只读旅程：

- `GET /business/k8s/workloads?clusterId=1` 返回 4 个真实 Deployment（coredns、local-path-provisioner、metrics-server、traefik），`kube-system` 筛选仍为 4；未绑定命名空间 `default` 按 fail-closed 拒绝。
- traefik Deployment 下 1 个 Running Pod，Pod 日志 WebSocket 返回 HTTP 101 与 27 帧真实日志。
- 该轮暴露 workload 列表与 Pod 列表把 `k8s.namespace.binding_required` 映射为 envelope code 500，而 service/ingress/日志流已映射 403。已扩展 `workloadErrorCode` 并补充单元回归；重建后端后实测未绑定命名空间返回 403，绑定命名空间 200。
- configmap、secret、storage、namespace handler 的 envelope code 不一致仍作为显式 gap 保留。

完整回执见[workload/Pod 真机回执](live-115-workload-pods-2026-12-03.json)。

## Open acceptance

Namespace/workload/Pod/events/log 中的 **workload、Pod 列表与 Pod 日志读取已实测**（12/03 只读旅程），但浏览器级 workload 子视图未复跑；events 子视图与非管理员角色/RBAC 矩阵仍未完成；configmap/secret/storage/namespace 的 ownership envelope code 未统一；独立审查仍未完成；Argo CD provider 操作与后续 Velero 新设计按 2026-12-03 维护者决定延后到后续批次（[Argo CD 包 manifest `deferral`](../../tasks/2026-11-30-ops-argocd-provider-acceptance/manifest.json)）。详见[审查状态](review.md)与[任务包](../../tasks/2026-12-02-ops-ux-audit-k8s/manifest.json)。

## 2026-12-03 全量真机验收补充

在 115 真实 k3s 集群与隔离本机库上完成 provider、角色矩阵与单命令 smoke 收口：`npm run test:smoke:all` exit 0（Platform 195/195、System 119/119、Business 82/82，共 396 passed / 0 failed）。四类 OBS datasource healthy（指标/日志/链路可查，告警可投递），Deploy SSH 与 FileDist 各有一条真实成功回执，Velero 同步 1 backup / 1 schedule / 1 restore / 1 location，viewer/operator/restricted 的菜单、权限与数据范围可区分。

详见 [2026-12-03 全量真机验收](../2026-12-03-ops-live-acceptance/summary.md) 与 [自审](../2026-12-03-ops-live-acceptance/review.md)。保留的显式 gap：Argo CD provider 按 12/03 维护者决定延期；Kubernetes events 无产品子视图；Velero 使用 CRD 级样本验证同步/工作台，未执行真实对象存储备份；最终人工确认由用户在运行栈上完成。
