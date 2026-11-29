# 部署远端命令边界与业务残余收口

先读[父计划](../2026-11-20-ops-review-remediation/plan.md)、[本包 task packet](../../../docs/harness/tasks/2026-11-29-ops-deploy-remote-command-boundary.task.md)、[manifest](./manifest.json)与[状态](./STATUS.md)。

本包承接 T19 收口时显式转出的 `T19-REMOTE-CHILD`：取消/超时只关 SSH 会话，远端进程仍存活，而主机租约已释放，新任务可立即复用同一主机。修复方向是"未知即阻止 + 人工确认"，不是远端 kill：

- 租约表加 `remote_attempt_id`（迁移 000047），派发前落库、结束清零；
- 边界未清时该主机禁止新任务启动、任务删除与主机记录删除；
- `mark-result` 绑定 `remoteAttemptId` 作为持权限操作者的确认入口，写审计；
- 对账按边界收敛为 failed，30s 周期运行。

同时把 T20 交付的运行态缺口补齐：服务实例详情深链、状态筛选值对齐、部署入口按实例可部署性收敛、agent 执行器拒绝、能力调用上的租户上下文传播（worker 无请求上下文时按任务租户重建）。

不做：远端进程回收协议、真实 Argo CD provider、Velero/多租户端到端环境项、`platform/system/*` 与共享 UI 规范。

执行验证时更新 `.harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/` 下的 `commands.json`、`summary.md`、`review.md`，并保持 manifest、task packet 的 Review File 与实际一致。

需要真正的远端回收能力或 base 契约变更时停止并上报；安全可逆步骤自主完成。
