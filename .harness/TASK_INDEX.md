# 当前任务索引

由 `.harness/tasks/*/manifest.json` 生成；仅展示当前任务树。状态以 manifest 为准，completed 不代表产品或生产验收。

planned: 5 · in-progress: 4 · completed: 40 · abandoned: 0（当前树共 49 项；不统计月度归档）

| 当前任务                                                                                                                                              | 状态        | 优先级 | 最新证据                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------ | ----------------------------------------------------------------------------- |
| [ArgoCD 归属、Webhook 与状态收敛](./tasks/2026-11-20-ops-argocd-ownership-and-webhook/manifest.json)                                                  | in-progress | P1     | [summary](./evidence/2026-11-20-ops-argocd-ownership-and-webhook/summary.md)  |
| [试点交付包、安装回滚与审查收口](./tasks/2026-11-20-ops-review-delivery-and-closeout/manifest.json)                                                   | planned     | P0     | 未提供 summary                                                                |
| [真实环境残余验收（多租户、受限角色、SA 轮换、Ingress、Velero、race Redis）](./tasks/2026-11-25-ops-residual-live-acceptance/manifest.json)           | in-progress | P0     | [summary](./evidence/2026-11-25-ops-residual-live-acceptance/summary.md)      |
| [Tenant runtime enforcement for business modules (phase 2 of T14, split per module)](./tasks/2026-11-25-ops-tenant-runtime-enforcement/manifest.json) | planned     | P1     | 未提供 summary                                                                |
| [11月27日 Ops 业务审查与执行计划](./tasks/2026-11-27-ops-business-audit-replan/manifest.json)                                                         | in-progress | P1     | 未提供 summary                                                                |
| [Ops 业务表只读清点与 biz_ 名称映射](./tasks/2026-11-27-ops-business-table-inventory/manifest.json)                                                   | planned     | P1     | 未提供 summary                                                                |
| [T13A 部署步骤、参数与执行顺序契约](./tasks/2026-11-27-ops-deploy-orchestration-contract/manifest.json)                                               | planned     | P1     | 未提供 summary                                                                |
| [T13B 安装部署编排页面与操作流程](./tasks/2026-11-27-ops-deploy-orchestration-workflow/manifest.json)                                                 | planned     | P1     | 未提供 summary                                                                |
| [T14 Phase 2 ArgoCD 运行态租户隔离](./tasks/2026-11-27-ops-t14-argocd-tenant-enforcement/manifest.json)                                               | in-progress | P1     | [summary](./evidence/2026-11-27-ops-t14-argocd-tenant-enforcement/summary.md) |

按目标任务读取 manifest、task packet 和最新 summary；历史入口为 [ARCHIVE](./ARCHIVE.md)。
