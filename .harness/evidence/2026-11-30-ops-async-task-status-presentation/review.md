# Review — 2026-11-30-ops-async-task-status-presentation

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-async-task-status-presentation",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "ASYNC-VOCAB-DRIFT",
      "status": "fixed",
      "severity": "P1",
      "summary": "The same lifecycle was named success/succeeded/completed and canceled/cancelled per page; shared/taskStatus.ts now maps all three domains to one kind, tone and label key."
    },
    {
      "id": "ASYNC-UNKNOWN-AS-SUCCESS",
      "status": "fixed",
      "severity": "P1",
      "summary": "A timed-out rollout was only a raw tag; it now resolves to remote unknown with a gold tag, an explicit warning that manual confirmation is required, and no blind retry."
    },
    {
      "id": "ASYNC-MISSING-COUNTS",
      "status": "fixed",
      "severity": "P2",
      "summary": "FileDist and Deploy now show not-started, running, retryable and unknown counts next to success/failure, derived from target rows; K8s Release adds pending and unknown hero metrics."
    },
    {
      "id": "ASYNC-NO-RECOVERY",
      "status": "fixed",
      "severity": "P2",
      "summary": "Failed/partial K8s releases expose a retry action that prefills the recorded target image and re-enters the preview flow; FileDist error text is shown as a persistent alert with the existing retry action."
    },
    {
      "id": "ASYNC-BROWSER-EVIDENCE",
      "status": "open",
      "severity": "P2",
      "summary": "Counters and unknown banners were not rendered in a browser yet."
    },
    {
      "id": "ASYNC-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-async-task-status-presentation.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-async-task-status-presentation/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-async-task-status-presentation.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-async-task-status-presentation/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-async-task-status-presentation/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

## Findings

1. **P1 fixed - vocabulary drift.** Deploy emitted `success`, FileDist `completed`, Release `succeeded`, and cancellation used both `canceled` and `cancelled`. `shared/taskStatus.ts` now maps each domain's raw status to one of pending/running/succeeded/partial/failed/canceled/unknown, with a single tone and label key.
2. **P1 fixed - unknown rendered as an ordinary status.** `timed_out` now resolves to remote unknown: gold tag, an explicit banner that the remote state must be verified manually, and `canRetryFromStatus` returns false so no blind retry is offered.
3. **P2 fixed - partial work was invisible.** Deploy/FileDist summaries derive total, not-started, running, succeeded, partial, failed, retryable and unknown from the target rows; K8s Release adds pending/running and unknown hero metrics. Partial success is counted separately from failure and is retryable.
4. **P2 fixed - recovery was toast-only.** Failed/partial releases get a retry action that prefills the recorded target image and re-enters preview (so the live workload is confirmed again); FileDist shows the task error as a persistent alert with the existing retry button.
5. No backend execution, cancellation or retry semantics were changed, matching the task's Out scope.

## Open items

- Browser rendering of the new counters and unknown banners is pending the unified acceptance round.
- No independent L2 review was obtained.
