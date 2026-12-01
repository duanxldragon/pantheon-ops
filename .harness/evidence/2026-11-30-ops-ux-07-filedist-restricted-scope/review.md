# Review — 2026-11-30-ops-ux-07-filedist-restricted-scope

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-07-filedist-restricted-scope",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX07-FAIL-CLOSED",
      "status": "fixed",
      "severity": "P1",
      "summary": "The module-wide gate only admitted all/admin, so a department or self role could not use file distribution at all. The gate now admits all/admin/self/dept and still rejects nil, empty, dept+children, custom and unknown modes."
    },
    {
      "id": "UX07-CROSS-SCOPE-READ",
      "status": "fixed",
      "severity": "P1",
      "summary": "File and task reads were tenant-wide. List and by-id queries now narrow owner_id for self and dept_id for dept; another owner's file/task is no longer readable or downloadable."
    },
    {
      "id": "UX07-CROSS-SCOPE-WRITE",
      "status": "fixed",
      "severity": "P1",
      "summary": "Start/cancel/retry/delete/delete-file now first resolve the row inside the caller's scope, so restricted roles cannot mutate or delete other owners' work."
    },
    {
      "id": "UX07-LEGACY-BYPASS",
      "status": "fixed",
      "severity": "P1",
      "summary": "Restricted roles are refused when a task is created without a CMDB target selection; the legacy target-blind create path remains all/admin only, so scope checks cannot be bypassed."
    },
    {
      "id": "UX07-STORAGE-BOUNDARY",
      "status": "fixed",
      "severity": "P2",
      "summary": "Storage CRUD stays admin/all because it exposes server paths; restricted uploads still use the default storage internally."
    },
    {
      "id": "UX07-IAM-MATRIX",
      "status": "open",
      "severity": "P2",
      "summary": "Real IAM/Casbin role revocation and SFTP execution with a restricted role were not exercised in this environment."
    },
    {
      "id": "UX07-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-07-filedist-restricted-scope.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-07-filedist-restricted-scope/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-ux-07-filedist-restricted-scope.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-07-filedist-restricted-scope/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-07-filedist-restricted-scope/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

## Findings

1. **P1 fixed - module unusable for restricted roles.** The route gate admitted only `all`/admin. With the maintainer-approved scope, it now admits `self` and `dept` while still rejecting nil, empty, dept+children, custom and unknown modes.
2. **P1 fixed - cross-scope reads.** `ListFiles`/`ListTasks`/`GetFileByID`/`GetTaskByID`/targets/events/progress now narrow `owner_id` for self and `dept_id` for dept. Downloads inherit the same filter, so another owner's file cannot be fetched by id.
3. **P1 fixed - cross-scope writes.** Start, cancel, retry, task delete and file delete resolve the row inside the caller's scope before acting. The existing `AuthorizeFileDistribution` revalidation still runs for selection-based start/retry and scheduled execution, so a revoked role fails closed.
4. **P1 fixed - legacy create bypass.** A restricted caller without a CMDB `selection` is refused; the target-blind legacy create stays all/admin only. This prevents a self/dept role from submitting arbitrary hosts.
5. **P2 - storage boundary.** Storage CRUD remains admin/all because it exposes host paths; restricted uploads still work by selecting the default storage server-side.
6. Tests prove self=1 row, dept=2 rows, all=3 rows for both files and tasks, and rejected reads/deletes leave rows unchanged.

## Open items

- Production IAM/Casbin role revocation and real SFTP execution under a restricted role were not run here.
- Independent L2 review not obtained.
