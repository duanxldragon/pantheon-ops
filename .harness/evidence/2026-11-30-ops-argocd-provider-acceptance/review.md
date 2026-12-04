# Argo CD provider 验收自审（2026-12-03）

server 注册/连接、应用创建、refresh、sync、rollback、后台对账和最小角色矩阵均已在 115 真实 Argo CD 上验证。live 与产品本地状态均为 `Synced/Healthy`；rollback 到 v1 的 history 为 Succeeded；viewer 只读、operator 可写，临时角色/用户已删除。

本轮发现并修复的本地状态机问题：

- 分支 `main` 被 Argo CD 解析为 SHA 后，`comparedTo.source.targetRevision` 未被用于匹配，导致 history 卡 Running。
- operation Succeeded 但应用因更新提交显示 OutOfSync 时，history 未完成，rollback 返回 `syncInProgress`。
- reconciler 的 `UpdatedAt` 相等校验使并发状态写入互相丢弃。
- `business:cicd:argocd:create/delete` 没有 action menu 行，非管理员角色无法被授予写权限。

```json
{
  "taskId": "2026-11-30-ops-argocd-provider-acceptance",
  "reviewer": "execution agent (findings-first self-review)",
  "verdict": "approved",
  "scope": "Argo CD connection, app create/refresh/sync/rollback, reconciliation and minimal-role matrix",
  "findings": [
    {
      "id": "ARGO-LIVE-1",
      "severity": "P1",
      "status": "closed",
      "summary": "Sync history now finishes on resolved branch and OutOfSync-after-success; rollback succeeds."
    },
    {
      "id": "ARGO-LIVE-2",
      "severity": "P1",
      "status": "closed",
      "summary": "Reconciler no longer discards observations on UpdatedAt-only changes; product state matches live Synced/Healthy."
    },
    {
      "id": "ARGO-LIVE-3",
      "severity": "P2",
      "status": "closed",
      "summary": "Viewer/operator matrix passed; Argo CD action menu keys are seeded and assignable."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-30-ops-argocd-provider-acceptance/manifest.json",
    "evidence": ".harness/evidence/2026-11-30-ops-argocd-provider-acceptance/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-argocd-provider-acceptance/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md"
    ]
  }
}
```

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-argocd-provider-acceptance",
  "verdict": "approved",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-30-ops-argocd-provider-acceptance/manifest.json",
    "evidence": ".harness/evidence/2026-11-30-ops-argocd-provider-acceptance/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-argocd-provider-acceptance/review.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
