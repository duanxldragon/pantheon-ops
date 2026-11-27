# T10 Review — 文件分发队列、恢复与取消

## 结论

`approved with delegated gap`。R-02/R-09 的代码级缺口（容量、panic、重试死锁、调度阻塞、截断上传）已修复并通过本地 MySQL + race 验证；E01/E04 真实 SSH 完整性/重启/容量与 390px 视觉在 T19 真机收口。

## Findings

1. **P1 fixed — 队列满会永久失败目标（违反 >100 AC）。**
   `SubmitTask` 原以 `default: queue_full` 拒绝，`executeTaskContext` 收到错误即把目标写死 failed。现改为阻塞等待缓冲空位，只在 `stopCh`/`ctx` 关闭时返回 `engine_stopped`；提交失败时剩余目标保持 pending，由重启恢复统一判定。
   `TestDistributionQueueWaitsForCapacityInsteadOfDropping`、`TestDistributionMoreTargetsThanQueueBufferAllComplete`（130 目标，1 worker）通过。

2. **P1 fixed — 阻塞提交会引入单 worker 自锁死。**
   重试路径在 worker 内调用 `SubmitTask`；缓冲满时该 worker 无法被自己排空。重试重新入队改为独立 goroutine，worker 立即返回消费队列。
   `go test -race` 全包通过，未出现挂起或竞争。

3. **P2 fixed — 大任务提交阻塞调度 tick。**
   `dispatchDueTasks` 原同步执行 `executeTaskContext`，提交等待会推迟其他到期任务。现按任务异步分发；重复启动仍由 `pending -> running` 原子 claim 过滤。
   `TestDistributionDueDispatchDoesNotStartFutureOrDuplicateTasks` 适配为等待队列项并断言无重复入队。

4. **P1 fixed — worker panic 崩溃进程。**
   `processTask` 顶层增加 recover：记录 panic 类型，本目标标记 `transferFailed`，引擎与其余 worker 继续运行。`TestDistributionPanicFailsOnlyItsTarget` 验证 panic 后下一目标仍能完成。

5. **P2 fixed — 截断上传被报告为成功。**
   `uploadSFTP` 上传后 `Stat` 远端文件并比对本地大小；不一致返回 `verify_remote_size_mismatch`。传输字节完整性由 SSH MAC 保证，落库时已记录 MD5/SHA-256。

6. **P2 verified — 取消/租约丢失释放 SSH/SFTP。**
   `context.AfterFunc(ctx, Close)` 与 `contextReader` 使在途上传/握手在取消后及时返回；`CancelDistribution` 只影响所属父任务。
   `TestDistributionCancelStopsInFlightAndPreservesTerminalState`、`TestDistributionSFTPHandshakeHonorsCancellation`、`TestDistributionLeaseLossCancelsOwnedTransfers`、`TestDistributionActiveCancellationIsParentScoped` 通过。

7. **P2 verified — 重启恢复不重放、不覆盖终态。**
   恢复把 running/cancelled 遗留任务确定性失败，完成目标保留；陈旧队列项只能领取 pending/retrying，终态不可改写。
   `TestDistributionRecoveryFailsInterruptedWorkWithoutReplaying`、`TestDistributionClaimStaleTerminalDoesNotUpload`、`TestDistributionClaimFailureShutdownStopsPersistence` 通过。

8. **P2 verified — 双租户/业务域越界拒绝。**
   `TestFiledistTenantIsolationAcrossStorageAndTasks`；`TestAuthorizedDistributionPersistsCanonicalTargetsAndRechecksAuthority`、`TestQueuedDistributionRevocationPrecedesFileAccess`、`TestFileDistRoutesRejectUnsupportedDataScope`、`TestFileDistScopedHandlerPersistence` 通过。

9. **delegated — E01/E04 真实 SSH 与手机页视觉。**
   真机端到端（下载回读 SHA-256 一致、进程重启、>100 目标容量、受限角色）与 390px 渲染恢复委托 T19，在授权主机 115.190.251.143 执行并回填。

10. **info — 调度 goroutine 有界。**
    每 tick 最多为 100 个到期任务启动 goroutine；未领取任务下个 tick 会再次尝试，claim 保证单实例单次启动。

## Machine Readable

```json
{
  "taskId": "2026-11-20-ops-filedist-durable-lifecycle",
  "reviewer": "primary agent self-review (no independent review on this candidate)",
  "verdict": "approved with documented P2 follow-up",
  "decision": "approved",
  "scope": "filedist queue capacity, retry deadlock, panic isolation, off-ticker dispatch, shutdown semantics, upload size verification",
  "taskManifest": ".harness/tasks/2026-11-20-ops-filedist-durable-lifecycle/manifest.json",
  "evidenceDir": ".harness/evidence/2026-11-20-ops-filedist-durable-lifecycle",
  "summaryFile": ".harness/evidence/2026-11-20-ops-filedist-durable-lifecycle/summary.md",
  "reviewFile": ".harness/evidence/2026-11-20-ops-filedist-durable-lifecycle/review.md",
  "changeRef": "none",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-20-ops-filedist-durable-lifecycle/manifest.json",
    "evidence": ".harness/evidence/2026-11-20-ops-filedist-durable-lifecycle/commands.json",
    "reviewFile": ".harness/evidence/2026-11-20-ops-filedist-durable-lifecycle/review.md",
    "changeRef": "none",
    "planRefs": [".harness/tasks/2026-11-20-ops-review-remediation/plan.md"]
  },
  "delegatedGaps": [
    "E01/E04 real SSH integrity/restart/capacity/restricted-role -> T19 on 115.190.251.143",
    "mobile 390px rendered recovery -> T19 visual pass"
  ],
  "findings": [
    {
      "id": "T10-R1",
      "severity": "P1",
      "status": "fixed",
      "title": "queue_full permanently failed targets",
      "tests": [
        "TestDistributionQueueWaitsForCapacityInsteadOfDropping",
        "TestDistributionMoreTargetsThanQueueBufferAllComplete"
      ]
    },
    {
      "id": "T10-R2",
      "severity": "P1",
      "status": "fixed",
      "title": "single-worker retry requeue deadlock",
      "tests": ["go test -race ./modules/business/filedist/"]
    },
    {
      "id": "T10-R3",
      "severity": "P2",
      "status": "fixed",
      "title": "large task submission stalled dispatcher tick",
      "tests": ["TestDistributionDueDispatchDoesNotStartFutureOrDuplicateTasks"]
    },
    {
      "id": "T10-R4",
      "severity": "P1",
      "status": "fixed",
      "title": "worker panic crashed process",
      "tests": ["TestDistributionPanicFailsOnlyItsTarget"]
    },
    {
      "id": "T10-R5",
      "severity": "P2",
      "status": "fixed",
      "title": "truncated upload reported success",
      "tests": ["uploadSFTP remote size stat"]
    },
    {
      "id": "T10-R6",
      "severity": "P2",
      "status": "verified",
      "title": "cancel/lease-loss releases SFTP",
      "tests": [
        "TestDistributionCancelStopsInFlightAndPreservesTerminalState",
        "TestDistributionSFTPHandshakeHonorsCancellation",
        "TestDistributionLeaseLossCancelsOwnedTransfers"
      ]
    },
    {
      "id": "T10-R7",
      "severity": "P2",
      "status": "verified",
      "title": "restart recovery does not replay or overwrite terminal targets",
      "tests": [
        "TestDistributionRecoveryFailsInterruptedWorkWithoutReplaying",
        "TestDistributionClaimStaleTerminalDoesNotUpload"
      ]
    },
    {
      "id": "T10-R8",
      "severity": "P2",
      "status": "verified",
      "title": "dual-tenant and business-scope boundaries",
      "tests": [
        "TestFiledistTenantIsolationAcrossStorageAndTasks",
        "TestAuthorizedDistributionRejectsForgedAndLegacyFactsWithoutRows",
        "TestFileDistRoutesRejectUnsupportedDataScope"
      ]
    }
  ]
}
```
