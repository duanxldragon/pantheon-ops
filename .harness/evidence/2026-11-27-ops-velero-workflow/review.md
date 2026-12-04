# Review — Velero 备份与恢复工作流

- 任务：`2026-11-27-ops-velero-workflow`
- 评审方式：自审（无独立评审人）
- 日期：2026-11-28

## 对照验收标准

1. **四条链路各自有真实 provider 或明确记录为未验证**
   - 备份/恢复/计划：provider 代码路径（Velero CRD 客户端）在真实 MySQL + stub K8s API 上跑通创建、失败、状态同步。
   - 存储位置：模型无集群关联，实现为本地登记表；未管理 BSL CRD，已在 summary 单列为未验证，不并入通过项。
   - 真实集群：`docker-desktop` 拒连、无 k3s kubeconfig，真 provider 未验收，已显式记录。通过（按 manifest 允许的收口方式）。
2. **失败与超时分类可区分，不把 provider 错误当成功**
   - provider 创建错误 → 备份/恢复 `status=Failed`，计划 `phase=Failed`；deadline 错误经 `createBackupCRD` 原样传播，测试断言 `errors.Is(context.DeadlineExceeded)`。
   - reconciler 读取 provider 错误时不动行状态（测试：`b-provider-error` 保持 `New`），不会把错误写成成功或失败。
   - 暂停/恢复 provider 失败返回 `schedule.crd_update_failed`，本地 `enabled` 不变（测试覆盖）。通过。
3. **租户归属在后台 reconciler 上成立**
   - 每条行以其 `tenant_id` 走 `WithTenantContext` 重建集群客户端；tenant 22 行引用 tenant 11 集群时 `reconcileBackup` 返回错误且行保持 `New`。通过。

## 变更风险评估

- 新增 `reconcileSchedules`：每分钟全表扫描计划并逐行调用 provider；行数少时可接受，已留 `shortcut:` 注释。provider 不可达时只记日志，不阻塞 backups/restores。
- 暂停/恢复改为 provider-first：provider 失败时返回错误且不改本地状态，行为从“本地假装成功”变为“显式失败”，无能力回退；前端已有错误提示路径（`apiRequest` 非 2xx 抛错）。
- 创建前的集群校验从 `GetClientsetWithContext` 改走 `veleroClient`（同一集群访问检查 + 额外构建 dynamic client）。错误信息仍包为 `cluster.not_found`，行为等价；仅多一次无网络的客户端构建。
- 测试注入点 `veleroClientFor` 为非导出字段，nil 时不影响生产路径；无跨包 API 变化。
- 注释修正只消除与实现的矛盾（存储位置并非集群推送），不改行为。
- 无数据库结构变更，无共享合同/foundation 快照变更。

## 遗留

- 真实 Velero/K8s 未接通，provider 证据为 stub API；真集群验收留维护者/后续任务。
- 存储位置 ↔ 集群关联未设计，BSL CRD 链路未实现。
- `UpdateSchedule` 仍仅改库，前端未暴露更新入口；改名语义待定。
- 无独立评审人，按 L2 登记 review gap。

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-velero-workflow",
  "verdict": "approved with documented P2 follow-up",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-velero-workflow/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-velero-workflow/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-velero-workflow/review.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
