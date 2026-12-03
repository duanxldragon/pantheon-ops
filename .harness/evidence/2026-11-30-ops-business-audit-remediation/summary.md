# 11 月 29 日业务审查整改父计划进度

## Candidate / contract

父任务沿用基线 `26b5f0986199e76bd3c7ae1342c222072db6697c`、Base v0.19.1 / `7f5cc804b86394724d42a60dbbb559b610fa2279`。其子包各自记录实际候选，不能把不同提交、环境的结果合并为一次发布验收。

## 当前状态

父任务已从 `planned` 启动为 `in-progress`，按 25 个登记子任务 manifest 重新汇总：22 `completed`、2 `planned`、1 `in-progress`。已完成代码/验收包不等于整个发布或生产范围已验收。

- **已完成 22 包**：UX-01–08、UX-09–16；Velero Schedule/BSL；SonarCloud；CMDB 生命周期；部署页面拆分；异步任务状态。各包的结果与 SHA 以各自 evidence/summary 为准。
- **仍 planned 2 包**：[ArgoCD Provider](../../tasks/2026-11-30-ops-argocd-provider-acceptance/manifest.json) 与 [OBS Provider](../../tasks/2026-11-30-ops-observability-provider-acceptance/manifest.json)。Argo CD Provider 已按 2026-12-03 维护者决定延后到后续批次（manifest `deferral`），保持 `planned`；OBS Provider 仍缺可用 provider/测试数据。不为清状态擅自接入外部系统。
- **仍 in-progress 1 包**：[Release 同候选验收](../../tasks/2026-11-30-ops-release-candidate-acceptance/manifest.json)。完整 uncached CGO race、隔离 clean install、v47→v48 upgrade、repeat migration、backup-restore rollback 与当前候选 `rebuild:from-base` 均通过；Business 聚合 smoke 因隔离库缺 Velero registry data 退出 1，且 `test:smoke:all` 无端到端成功回执。当前候选 Platform/System 与只读 Velero/K8s smoke 有通过回执。provider、角色/租户矩阵、Security Gate 处置、独立运行审查及维护者终验仍开放。T17 F1/F2 保持 Base 上游 gap，远端进程终止明确不纳入本次发布范围。

## 父任务验收结论

执行队列和独立包已建立，绝大多数代码工作已完成；但 3 个子任务未关闭，因此父任务不得标记 completed。独立评审和维护者发布/验收处置也不能由本次状态盘点代替。逐包状态来自当前 manifest 扫描，命令回执见[commands](commands.json)。

## Open acceptance

Argo CD Provider 已明确延期；关闭或明确延期 OBS provider 包及 Release 包剩余门禁；对照最终验收矩阵确认本轮范围、候选 SHA 和人工门禁；补齐 Business/端到端 smoke 与独立运行审查。T17 F1/F2 需由 Base 正式修复或批准替代方案，远端进程终止不纳入本次发布。父任务保持 `in-progress`。
