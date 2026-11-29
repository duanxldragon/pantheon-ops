# Ingress 快照采集入口与同步权限

先读[父计划](../2026-11-20-ops-review-remediation/plan.md)、[本包 task packet](../../../docs/harness/tasks/2026-11-27-ops-ingress-snapshot-collection.task.md)、[manifest](./manifest.json)与[状态](./STATUS.md)。

本包由 T19 主机侧验收的 k21 发现拆出：`biz_k8s_ingress` 没有任何采集/创建写入路径，真实集群里的 Ingress 永远进不了快照；同时前端使用的 `business:k8s:ingress:sync` 权限键在 seed 中不存在，同步按钮永不显示。

修复方向：对齐同仓 `storage.SyncPVCs` 的既有模式，新增按 cluster + 可选 namespace 的采集同步，采集范围限定为可读命名空间；补 `sync` 权限键并在 permission_routes、seed、i18n、前端四处对齐。不扩大到"从产品侧创建 Ingress"。

实机验收固定 `115.190.251.143:6443`（既有 k3s），不使用本地 docker-desktop kube-context。

执行验证时创建 `.harness/evidence/2026-11-27-ops-ingress-snapshot-collection/commands.json`、`summary.md`、`review.md`，并同步 manifest 与 task packet 的 Review File。

需要集群写能力或 base 契约变更时停止并上报；安全可逆步骤自主完成。
