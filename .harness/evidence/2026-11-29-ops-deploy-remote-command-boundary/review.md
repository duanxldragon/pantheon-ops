# 部署远端命令边界与业务残余收口 — findings-first 审查（实现者自审）

作者：主 agent（本包实现者）。范围：命令边界、未知态收敛、人工确认、对账、受限角色可见性、agent 执行器、服务实例详情、租户上下文。**这是实现者自审，不替代独立评审。**

## Machine Readable

```json
{
  "taskId": "2026-11-29-ops-deploy-remote-command-boundary",
  "verdict": "approved with documented P2 follow-up",
  "reviewerType": "implementer-self-review",
  "structuralReview": {
    "affectedSubgraph": "任务派发 -> 租约边界 -> 远端执行 -> 结果收敛 -> 任务/主机明细 -> 前端确认入口",
    "findings": [
      "边界写入与清除都在 fencedTransaction 内，且以 RowsAffected==1 判定所有权，没有读-改-写窗口"
    ]
  },
  "findings": [
    {
      "id": "RC-BOUNDARY",
      "status": "fixed",
      "severity": "high",
      "summary": "Dispatched commands left no durable trace, so an expired lease looked identical to a clean host and a new task could reuse a machine whose previous command was still alive. remote_attempt_id is now persisted before dispatch and cleared after, with RowsAffected!=1 treated as an ownership error."
    },
    {
      "id": "RC-CONVERGE",
      "status": "fixed",
      "severity": "high",
      "summary": "completeOwnedAttempt and reconcileOwnership now converge host and attempt to failed with the unknown-state reason when the boundary is set, instead of letting the attempt look retryable."
    },
    {
      "id": "RC-CONFIRM",
      "status": "fixed",
      "severity": "high",
      "summary": "Acknowledging an unresolved command requires remoteAttemptId, the matching failed attempt, and the existing result-marking permission; the clear writes host.remote_stopped_confirmed. Mismatched attempts return an ownership error rather than succeeding silently."
    },
    {
      "id": "RC-BLOCK-PATHS",
      "status": "fixed",
      "severity": "medium",
      "summary": "Start admission, task deletion and host-row deletion all refuse while the boundary is set, so there is no second path that quietly releases the host."
    },
    {
      "id": "RC-RECONCILER",
      "status": "fixed",
      "severity": "medium",
      "summary": "Queue reconciliation moved to a 30s cancelable reconciler owned by the startup context. The two legacy init entry points keep route registration synchronous and only move reconciliation to a goroutine."
    },
    {
      "id": "RC-HOST-SCOPE",
      "status": "fixed",
      "severity": "medium",
      "summary": "Filtering tasks by hostId used JSON_CONTAINS, which could match tasks on hosts the caller cannot read. It now resolves the host through GetByIDs first and matches group targets through frozen biz_deploy_task_host rows."
    },
    {
      "id": "RC-AGENT",
      "status": "fixed",
      "severity": "medium",
      "summary": "executorType=agent tasks could still be started/resumed/retried although no agent executor exists. Backend refuses them and the UI hides the actions; legacy rows stay readable."
    },
    {
      "id": "RC-INSTANCE-UI",
      "status": "fixed",
      "severity": "medium",
      "summary": "Instances had no detail view, the status filter offered a value the backend never stores, and the deploy button appeared on retired or k8s instances. Detail drawer, disabled filter value and deployability gating added."
    },
    {
      "id": "RC-TENANT-CONTEXT",
      "status": "fixed",
      "severity": "medium",
      "summary": "Capability calls passed context.Background() or a bare ctx, dropping the tenant for worker-side paths. Owner context is now propagated and rebuilt from the task tenant when no request context exists."
    },
    {
      "id": "RC-MIGRATION-ATOMIC",
      "status": "fixed",
      "severity": "low",
      "summary": "The unpublished 000045 prefix migration renamed tables one by one, so a mid-way failure left a half-renamed schema. It now issues a single atomic RENAME TABLE that fails before moving any table."
    },
    {
      "id": "RC-DEPLOY-ASSETS",
      "status": "fixed",
      "severity": "low",
      "summary": "check:deploy-assets silently passed when assets were absent. It now passes -require-deploy-assets and is preserved across overlay rebuilds."
    },
    {
      "id": "RC-REMOTE-KILL",
      "status": "open",
      "severity": "P2",
      "summary": "The remote process is still not killed: the guard only prevents reuse until an operator confirms. A follow-up package must add remote reclamation or an agent protocol."
    },
    {
      "id": "RC-LIVE-SSH",
      "status": "open",
      "severity": "P2",
      "summary": "The cancel -> unknown -> confirm loop was not replayed against a real remote host; local evidence covers the state machine and permissions only."
    },
    {
      "id": "RC-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent high-risk review was obtained (Codex quota exhausted); recorded as an explicit review gap per the contract."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-29-ops-deploy-remote-command-boundary/manifest.json",
    "evidence": ".harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/commands.json",
    "reviewFile": ".harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/review.md",
    "changeRef": "none",
    "planRefs": [".harness/tasks/2026-11-20-ops-review-remediation/plan.md"]
  }
}
```

## 逐项判断

**边界是否真的在派发前落库。** `setRemoteCommandInFlight(true)` 在 `executionScopeSSHRunner.RunScript` 里于 `runDeployScript` 之前调用，事务内更新 `remote_attempt_id 0 → attemptID`。若同一秒有并发清除或别的 worker 抢到同一行，`RowsAffected` 不是 1，直接返回未知态而不是继续执行——这点比"先查再写"更严格。

**清除条件是否够窄。** `confirmRemoteStopped` 要求：请求状态必须是 failed、主机属于该任务且可见、attempt 的 `RemoteAttemptID` 与请求一致、attempt 记录本身是 failed 且属于该 task host。任一不满足就返回所有权错误，不会静默成功。

**是否会误伤正常流程。** 正常执行结束后 `setRemoteCommandInFlight(false)` 清零；只有在该调用失败或进程死掉时边界才会残留，这正是需要人工确认的场景。旧版本数据 `remote_attempt_id` 默认 0，行为与改动前一致。

**对账会不会伪造成功。** 不会：边界存在时收敛为 `failed` 并写 `business.deploy.taskHost.remoteStateUnknown` 作为原因，任务整体状态仍按既有 `recomputeTaskStatus` 规则推进。

**租户上下文是否都在请求路径上。** worker 路径用 `forTaskTenant(task)` 从任务行重建；请求路径继续用请求上下文。`tenant0` 走 compat，与既有语义一致。

**前端是否只是"隐藏按钮"。** 不只是：后端 `validateTaskExecutionAdmission` 拒绝 agent 执行器并计数阻止边界主机，前端隐藏只是避免无意义点击；`mark-result` 的确认入口复用既有权限，没有新权限键。

## 未解决的判断

- **远端回收**：需要 kill 远端进程或引入 agent 协议，涉及安全边界与凭据，超出本包。已按 P2 转后续包。
- **整包测试时长**：本机 Windows + Docker MySQL 上 deploy 整包超过默认 10 分钟；定向 9 个用例 + 新增 3 个子用例已通过，整包以托管 CI 为准。
- **独立评审**：未取得，按合同登记 gap；维护者可要求补做。
