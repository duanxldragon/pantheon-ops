# Velero 备份与恢复工作流

- 更新于 2026-11-28
- 状态：`completed`。证据见 [summary](../../evidence/2026-11-27-ops-velero-workflow/summary.md)，执行记录见 [commands](../../evidence/2026-11-27-ops-velero-workflow/commands.json)，评审见 [review](../../evidence/2026-11-27-ops-velero-workflow/review.md)。
- 上游：[审查重排父任务](../2026-11-27-ops-business-audit-replan/manifest.json)。

## 已完成

- 备份/恢复/计划三条链路在真实 MySQL + Velero CRD 客户端代码路径（stub K8s API）上验证：创建、provider 失败、deadline 分类、删除失败保留本地行。
- 计划链路补齐状态同步：reconciler 现在同步 `phase`/`lastBackup`/`nextBackup`，CRD 缺失标 `phase=Failed`；暂停/恢复改为先更新 CRD `spec.suspend`，失败不改进本地 `enabled`。
- 后台 reconciler 租户归属实测：跨租户集群引用被拒，行状态不被错误改写。
- 权限面核对：四条链路读/建/删与计划暂停恢复均有路由绑定。

## 剩余 gap

- 真实 Velero/K8s 未接通（本机仅 docker-desktop 且拒连，无 k3s kubeconfig），provider 证据为 stub K8s API，不等同真集群验收。
- 存储位置无集群关联，仅本地登记表；BSL CRD 未管理，登记为未验证。
- `UpdateSchedule` 仍仅改库且前端未暴露更新入口；改名语义待定。
- 计划 reconciler 全表扫描，规模增长后需优化。
- 无独立评审人；最终功能验收留维护者。
- 改动未提交、未推送（会话统一收口时处理）。
