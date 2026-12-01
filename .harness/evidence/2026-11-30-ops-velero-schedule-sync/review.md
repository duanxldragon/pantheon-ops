# Review — 2026-11-30-ops-velero-schedule-sync

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-velero-schedule-sync",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "SCHED-REGISTRY-ONLY",
      "status": "fixed",
      "severity": "P1",
      "summary": "UpdateSchedule only wrote the registry; it now replaces the Schedule CRD first and moves it on rename with rollback."
    },
    {
      "id": "SCHED-PAUSED-FIELD",
      "status": "fixed",
      "severity": "P1",
      "summary": "The suspend flag used a non-schema field and was pruned; spec.paused now changes on pause/resume and the regression test asserts it."
    },
    {
      "id": "SCHED-FRONTEND-ENTRY",
      "status": "fixed",
      "severity": "P2",
      "summary": "The workbench now creates, edits, pauses and resumes schedules with live state."
    },
    {
      "id": "SCHED-RENAME-TEST",
      "status": "open",
      "severity": "P3",
      "summary": "The rename/rollback branch is only covered by the live happy path."
    },
    {
      "id": "SCHED-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-velero-schedule-sync.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-velero-schedule-sync/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-velero-schedule-sync.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-velero-schedule-sync/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-velero-schedule-sync/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

## Findings

1. **P1 fixed — registry edits never reached Velero.** `UpdateSchedule` wrote only `biz_velero_schedule`. A user could change cron/TTL/namespaces and the cluster kept running the previous schedule. The update now replaces the CRD spec first and only then commits the registry row.
2. **P1 fixed — pause/resume used a non-existent field.** `spec.suspend` is pruned by the Schedule CRD schema; the live check now proves `spec.paused` flips on resume/pause. The regression test was updated to the real field.
3. **P2 accepted — rename rollback.** Renaming a schedule replaces the CRD under the new name and deletes the old one; a delete failure rolls back the new CRD. This branch has no automated test.
4. **P2 fixed — frontend had no editing entry.** The workbench now offers create/edit/pause/resume and reflects the live paused state.

## Gap

- Independent review, and a multi-tenant/restricted-role schedule journey, were not run.
