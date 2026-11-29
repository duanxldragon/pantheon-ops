# T12 bounded independent review

Reviewer: 查无漏, independent read-only CODE/ARCH review on 2026-11-27. Scope: webhook authentication/body boundary/ambiguity patch and tests, with cicd.go checked for route registration. No new blocking regression was identified. The reviewer did not rerun tests; commands.json contains the implementer's actual race results.

## Machine Readable

```json
{
  "taskId": "2026-11-20-ops-argocd-ownership-and-webhook",
  "verdict": "changes requested",
  "findings": [
    {
      "id": "T12-AUTH",
      "status": "fixed",
      "severity": "high",
      "summary": "Gitea authentication fallthrough and unauthenticated ArgoCD handler now fail closed before database access."
    },
    {
      "id": "T12-BODY",
      "status": "fixed",
      "severity": "medium",
      "summary": "Both request readers enforce 1 MiB and close bodies on errors."
    },
    {
      "id": "T12-AMBIGUITY",
      "status": "fixed",
      "severity": "high",
      "summary": "Same-tenant cross-server duplicate names no longer update multiple applications."
    },
    {
      "id": "T12-EXPOSURE",
      "status": "open",
      "severity": "high",
      "summary": "Routes remain unmounted; per-server identity, durable replay, generation/remoteUID and Base CSRF integration are not approved or completed."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-20-ops-argocd-ownership-and-webhook/manifest.json",
    "evidence": ".harness/evidence/2026-11-20-ops-argocd-ownership-and-webhook/commands.json",
    "reviewFile": ".harness/evidence/2026-11-20-ops-argocd-ownership-and-webhook/review.md",
    "changeRef": "none",
    "planRefs": [".harness/tasks/2026-11-20-ops-review-remediation/plan.md"],
    "summary": ".harness/evidence/2026-11-20-ops-argocd-ownership-and-webhook/summary.md",
    "commands": ".harness/evidence/2026-11-20-ops-argocd-ownership-and-webhook/commands.json"
  }
}
```

## 2026-11-28 增量复核（合并 origin/main 后）

本文档的 JSON 块保持 2026-11-27 的原样，作为当时的复核记录。以下是针对本轮新增实现的增量发现，编号接续。

| 编号         | 状态  | 严重度 | 结论                                                                                                                                                     |
| ------------ | ----- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T12-REPLAY   | fixed | high   | 投递去重落到 `biz_cicd_webhook_receipt` 的 `(source, delivery_id)` 唯一键，跨重启与并发成立；无投递标识的 provider 退化为 body 摘要。8 并发只放行 1 份。 |
| T12-ORDER    | fixed | high   | 状态写入按 `remote_generation` 条件更新，迟到事件无法回退新观测；同代放行；异 uid 拒绝；无 generation 时保持原行为。                                     |
| T12-TABLE    | fixed | high   | `biz_cicd_webhook_event` 与回执表在迁移与新装路径上都已创建，此前该表在任何路径上都不存在。                                                              |
| T12-MOUNT    | open  | high   | 接收端仍未挂载，且启用它依赖 Base 的共享认证/CSRF 扩展与 per-server 租户绑定，本仓不能单方面决定。                                                       |
| T12-PROVIDER | open  | medium | 真实 ArgoCD provider 与两域最小角色未验收；generation 守卫的字段形状也仍需真实载荷确认。                                                                 |

自身局限，需在收口时说明：

- 本轮实现由实现方自测，`T12-REPLAY` / `T12-ORDER` / `T12-TABLE` 的通过是运行证据，但不等于独立复核；
- `T12-MOUNT` 的结论（未挂载）是审计事实，不是缺陷修复；
- 未运行 `-race`：本轮新增代码的并发点由 8 并发用例覆盖，但整包 race 未在本次追加中重跑。
