# Review — 2026-11-30-ops-ux-08-velero-core-ui

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-08-velero-core-ui",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX08-PAUSED-FIELD",
      "status": "fixed",
      "severity": "P1",
      "summary": "Schedule pause/resume wrote spec.suspend, which the Velero Schedule CRD prunes; it now uses spec.paused and was verified on the live cluster."
    },
    {
      "id": "UX08-REGISTRY-ONLY-LIST",
      "status": "fixed",
      "severity": "P1",
      "summary": "Backups/schedules/restores/locations were read only from the registry; a transactional CRD import now surfaces clusters whose resources were created outside the platform."
    },
    {
      "id": "UX08-BSL-NO-CRD",
      "status": "fixed",
      "severity": "P1",
      "summary": "Creating a storage location only wrote a database row; the credential secret and BackupStorageLocation are now written first."
    },
    {
      "id": "UX08-PROVIDER-FAILURE",
      "status": "fixed",
      "severity": "P2",
      "summary": "Provider failures were invisible; imported locations now carry status.phase and the Velero validation message."
    },
    {
      "id": "UX08-SYNC-TIMEOUT",
      "status": "fixed",
      "severity": "P2",
      "summary": "Per-row lookups made a 140-backup import exceed the client budget; the import preloads per kind and the client allows 60s."
    },
    {
      "id": "UX08-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-08-velero-core-ui.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-08-velero-core-ui/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-ux-08-velero-core-ui.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-08-velero-core-ui/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-08-velero-core-ui/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

## Findings

1. **P1 fixed — pause/resume never reached Velero.** The client wrote `spec.suspend`, which is not in the Schedule CRD schema; the API server pruned it silently and the UI reported a state the cluster never adopted. Live check now reads `spec.paused` = true after pause and false after resume.
2. **P1 fixed — workbench only showed platform-created rows.** Backups were listed from `biz_velero_backup` only, so the 70+ backups Velero created on the real cluster were invisible. The sync endpoint imports CRDs per cluster in one transaction.
3. **P1 fixed — BSL was registry-only.** Creating a storage location wrote a database row and nothing else, so the UI advertised a location Velero did not have. Creation now writes the credential secret and the BackupStorageLocation first, then the registry row.
4. **P2 fixed — provider failures were invisible.** The stale `default` location (SeaweedFS 18333, no listener) now renders `Unavailable` with the Velero validation message instead of a healthy-looking row.
5. **P2 fixed — sync timed out.** Importing 140+ backups with one SELECT per row exceeded the 10s client budget; the import is now preloaded per kind inside one transaction and the client allows 60s for that action.
6. **P3 accepted — `common.status` header.** A column title referenced a key that does not exist in the shared locale set; it now uses the backup status label.

## Screenshot review

- 1440×900 backups: live rows with storage location, Velero phase, TTL, error/warning counters and delete action; sidebar and governance bar intact.
- 1440×900 schedules: live schedule rows, Chinese status tags (`运行中` / `已暂停`), edit/pause/resume/delete actions.
- 1440×900 locations: `Available` and `Unavailable` tags side by side, `Default` marker, provider message carried by the tooltip.
- 390×844: governance metrics populate with live counts (163 / 2 / 1 / 3), tabs scroll horizontally, no raw i18n key and no horizontal page overflow.

## Gaps

- Dark theme not captured; the previous task's theme pair was not re-run for this page.
- No restricted-role browser journey (`business:k8s:backup:create` without delete); permission mapping is covered by the route table and package tests.
- Verification artefacts on the test cluster (schedule `pantheon-sched-verify`, BSL `pantheon-bsl-verify`, backup `pantheon-verify-backup`, restore `pantheon-verify-restore`, namespace `pantheon-restore-verify`) were created through the product and are left in place for the maintainer's functional walkthrough; they should be removed after sign-off.
