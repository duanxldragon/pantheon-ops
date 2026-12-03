# K8s workload envelope code 修正审查（非独立审查）

本记录为执行者 findings-first 自审，不构成独立 L2 评审。

## 已核对

- 修正范围仅 `backend/modules/business/k8s/workload`，未触碰 platform/system/base 共享代码。
- 403 分类与 service `failServiceError`、ingress `ingressErrorCode` 的既有模式一致。
- `common.ErrConflict` → 409 的既有语义未被 `common.CodeForError` 的 400 映射覆盖。
- `List` 与 `GetPods` 都改走同一映射，避免只修一个入口。
- 真机复验只读，未对 115 集群执行写操作。

## 未关闭

| ID         | 事项                                                                   | 状态                      |
| ---------- | ---------------------------------------------------------------------- | ------------------------- |
| K8S-ENV-R1 | configmap/secret/storage/namespace handler 的同类 envelope code 未统一 | 开放，后续任务            |
| K8S-ENV-R2 | 独立 L2 评审                                                           | 开放，显式 review gap     |
| K8S-ENV-R3 | 浏览器级 workload/Pod 子视图、events、非管理员 RBAC                    | 开放，归 UX 审计/验收任务 |

## 结论

代码修正与真机复验支持“未绑定命名空间返回 403、绑定命名空间返回 200”的结论；三个显式 gap 不阻塞本任务关闭，但需在后续批次继续跟踪。

## Machine Readable

```json
{
  "taskId": "2026-12-03-ops-k8s-workload-envelope-code",
  "reviewer": "execution agent (findings-first self-review; not independent)",
  "verdict": "approved with documented follow-up",
  "scope": "workload namespace-ownership envelope code",
  "findings": [
    {
      "id": "K8S-ENV-R1",
      "severity": "P2",
      "status": "open",
      "summary": "configmap/secret/storage/namespace handlers still return 500 for the same ownership keys."
    },
    {
      "id": "K8S-ENV-R2",
      "severity": "P2",
      "status": "open",
      "summary": "Independent L2 review was not obtained."
    },
    {
      "id": "K8S-ENV-R3",
      "severity": "P2",
      "status": "open",
      "summary": "Browser-level workload/Pod subview, events and non-admin RBAC remain with the UX audit tasks."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-03-ops-k8s-workload-envelope-code/manifest.json",
    "evidence": ".harness/evidence/2026-12-03-ops-k8s-workload-envelope-code/commands.json",
    "reviewFile": ".harness/evidence/2026-12-03-ops-k8s-workload-envelope-code/review.md",
    "changeRef": "none",
    "planRefs": [".harness/tasks/2026-12-02-ops-ux-overhaul/plan.md"]
  }
}
```
