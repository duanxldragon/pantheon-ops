# 当前任务索引

由 `.harness/tasks/*/manifest.json` 生成；仅展示当前任务树。状态以 manifest 为准，completed 不代表产品或生产验收。

planned: 9 · in-progress: 3 · completed: 29 · abandoned: 0（当前树共 41 项；不统计月度归档）

| 当前任务                                                                                                                                    | 状态        | 优先级 | 最新证据                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------ | ---------------------------------------------------------------------------------- |
| [ArgoCD 归属、Webhook 与状态收敛](./tasks/2026-11-20-ops-argocd-ownership-and-webhook/manifest.json)                                        | planned     | P1     | 未提供 summary                                                                     |
| [部署凭据资源授权与管理页面](./tasks/2026-11-20-ops-deploy-credential-ownership-and-ui/manifest.json)                                       | in-progress | P1     | [summary](./evidence/2026-11-20-ops-deploy-credential-ownership-and-ui/summary.md) |
| [模板编辑与回滚追溯体验](./tasks/2026-11-20-ops-deploy-template-and-task-experience/manifest.json)                                          | planned     | P2     | 未提供 summary                                                                     |
| [扩展业务与异步链路租户隔离](./tasks/2026-11-20-ops-extension-and-async-tenant-isolation/manifest.json)                                     | planned     | P1     | 未提供 summary                                                                     |
| [文件分发队列、恢复与取消](./tasks/2026-11-20-ops-filedist-durable-lifecycle/manifest.json)                                                 | planned     | P1     | 未提供 summary                                                                     |
| [试点交付包、安装回滚与审查收口](./tasks/2026-11-20-ops-review-delivery-and-closeout/manifest.json)                                         | planned     | P0     | 未提供 summary                                                                     |
| [服务目录与实例部署关联闭环](./tasks/2026-11-20-ops-service-deploy-business-closure/manifest.json)                                          | planned     | P0     | 未提供 summary                                                                     |
| [CMDB 主机与服务实例、业务域关联视图](./tasks/2026-11-25-ops-cmdb-asset-relation-views/manifest.json)                                       | planned     | P1     | 未提供 summary                                                                     |
| [安装包、模板与执行器能力一致性](./tasks/2026-11-25-ops-install-assets-executor-consistency/manifest.json)                                  | planned     | P1     | 未提供 summary                                                                     |
| [真实环境残余验收（多租户、受限角色、SA 轮换、Ingress、Velero、race Redis）](./tasks/2026-11-25-ops-residual-live-acceptance/manifest.json) | planned     | P0     | 未提供 summary                                                                     |
| [服务实例到部署的前端入口与完整分页](./tasks/2026-11-25-ops-service-instance-deploy-entry/manifest.json)                                    | in-progress | P0     | [summary](./evidence/2026-11-25-ops-service-instance-deploy-entry/summary.md)      |
| [Give the Backend Tests gate a real MySQL and Redis](./tasks/2026-11-26-ops-backend-tests-database-services/manifest.json)                  | in-progress | P1     | [summary](./evidence/2026-11-26-ops-backend-tests-database-services/summary.md)    |

按目标任务读取 manifest、task packet 和最新 summary；历史入口为 [ARCHIVE](./ARCHIVE.md)。
