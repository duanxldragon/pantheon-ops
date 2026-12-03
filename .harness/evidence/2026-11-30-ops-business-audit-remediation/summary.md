# 11 月 29 日业务审查整改父计划进度

## Candidate / contract

父任务沿用基线 `26b5f0986199e76bd3c7ae1342c222072db6697c`、Base v0.19.1 / `7f5cc804b86394724d42a60dbbb559b610fa2279`。其子包各自记录实际候选，不能把不同提交、环境的结果合并为一次发布验收。

## 当前状态

父任务已按 2026-12-03 全量真机验收转为 `completed`：Release 同候选取得单命令 `test:smoke:all` 396/396，OBS provider 真实接入，Argo CD server 连接验证但应用生命周期延期。已完成代码/验收包不等于生产发布验收。

- **已完成 22 包**：UX-01–08、UX-09–16；Velero Schedule/BSL；SonarCloud；CMDB 生命周期；部署页面拆分；异步任务状态。各包的结果与 SHA 以各自 evidence/summary 为准。
- **仍 planned 1 包**：[ArgoCD Provider](../../tasks/2026-11-30-ops-argocd-provider-acceptance/manifest.json)。Argo CD server 连接已验证 `connected:true`，但应用 create/sync/rollback 按 2026-12-03 维护者决定延后到后续批次（manifest `deferral`）。
- **OBS Provider 已关闭**：[OBS Provider](../../tasks/2026-11-30-ops-observability-provider-acceptance/manifest.json) 四类 datasource healthy、指标/日志/链路可查、webhook 告警投递成功。
- **Release 已关闭**：[Release 同候选验收](../../tasks/2026-11-30-ops-release-candidate-acceptance/manifest.json) 取得单命令 `test:smoke:all` 396/396；provider、角色矩阵与运行态证据见 live acceptance。T17 F1/F2 保持 Base 上游 gap，远端进程终止明确不纳入本次发布范围。

## 父任务验收结论

执行队列和独立包已建立，Release 与 OBS provider 已关闭，Argo CD 应用生命周期按维护者决定延期。父任务按 2026-12-03 全量真机验收转 `completed`；生产发布和 Argo CD 后续批次不在本次范围。逐包状态来自当前 manifest 扫描，命令回执见[commands](commands.json)。

## Open acceptance

仅剩 Argo CD 应用 create/sync/rollback 的后续批次验收；T17 F1/F2 需由 Base 正式修复或批准替代方案，远端进程终止不纳入本次发布。父任务已 `completed`，上述为显式延期项。

## 2026-12-03 全量真机验收补充

在 115 真实 k3s 集群与隔离本机库上完成 provider、角色矩阵与单命令 smoke 收口：`npm run test:smoke:all` exit 0（Platform 195/195、System 119/119、Business 82/82，共 396 passed / 0 failed）。四类 OBS datasource healthy（指标/日志/链路可查，告警可投递），Deploy SSH 与 FileDist 各有一条真实成功回执，Velero 同步 1 backup / 1 schedule / 1 restore / 1 location，viewer/operator/restricted 的菜单、权限与数据范围可区分。

详见 [2026-12-03 全量真机验收](../2026-12-03-ops-live-acceptance/summary.md) 与 [自审](../2026-12-03-ops-live-acceptance/review.md)。保留的显式 gap：Argo CD provider 按 12/03 维护者决定延期；Kubernetes events 无产品子视图；Velero 使用 CRD 级样本验证同步/工作台，未执行真实对象存储备份；最终人工确认由用户在运行栈上完成。
