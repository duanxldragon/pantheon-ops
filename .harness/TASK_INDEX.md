# 当前任务索引

由 `.harness/tasks/*/manifest.json` 生成；仅展示当前任务树。状态以 manifest 为准，completed 不代表产品或生产验收。

planned: 2 · in-progress: 3 · completed: 36 · abandoned: 0（当前树共 41 项；不统计月度归档）

| 当前任务                                                                                                                                    | 状态        | 优先级 | 最新证据                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------ | ----------------------------------------------------------------------------------- |
| [ArgoCD 归属、Webhook 与状态收敛](./tasks/2026-11-20-ops-argocd-ownership-and-webhook/manifest.json)                                        | in-progress | P1     | [summary](./evidence/2026-11-20-ops-argocd-ownership-and-webhook/summary.md)        |
| [模板编辑与回滚追溯体验](./tasks/2026-11-20-ops-deploy-template-and-task-experience/manifest.json)                                          | in-progress | P2     | [summary](./evidence/2026-11-20-ops-deploy-template-and-task-experience/summary.md) |
| [试点交付包、安装回滚与审查收口](./tasks/2026-11-20-ops-review-delivery-and-closeout/manifest.json)                                         | planned     | P0     | 未提供 summary                                                                      |
| [服务目录与实例部署关联闭环](./tasks/2026-11-20-ops-service-deploy-business-closure/manifest.json)                                          | in-progress | P0     | [summary](./evidence/2026-11-20-ops-service-deploy-business-closure/summary.md)     |
| [真实环境残余验收（多租户、受限角色、SA 轮换、Ingress、Velero、race Redis）](./tasks/2026-11-25-ops-residual-live-acceptance/manifest.json) | planned     | P0     | 未提供 summary                                                                      |

按目标任务读取 manifest、task packet 和最新 summary；历史入口为 [ARCHIVE](./ARCHIVE.md)。
