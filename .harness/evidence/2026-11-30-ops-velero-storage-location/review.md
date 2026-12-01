# Review — 2026-11-30-ops-velero-storage-location

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-velero-storage-location",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "BSL-REGISTRY-ONLY",
      "status": "fixed",
      "severity": "P1",
      "summary": "Create/update/delete only touched the registry; the CRD and credential secret are now applied first and removed on delete."
    },
    {
      "id": "BSL-NO-CLUSTER",
      "status": "fixed",
      "severity": "P1",
      "summary": "Locations are cluster-bound (cluster_id) with per-cluster default handling and cluster-scoped listing."
    },
    {
      "id": "BSL-PROVIDER-FAILURE",
      "status": "fixed",
      "severity": "P2",
      "summary": "Imported locations keep status.phase and the validation message, so unavailable storage is visible."
    },
    {
      "id": "BSL-SECRET-LEFTOVER",
      "status": "open",
      "severity": "P3",
      "summary": "Deleting a location leaves its credential secret in the velero namespace."
    },
    {
      "id": "BSL-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-velero-storage-location.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-velero-storage-location/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-velero-storage-location.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-velero-storage-location/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-velero-storage-location/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

## Findings

1. **P1 fixed — "create" only wrote a database row.** The old path persisted a location the cluster never had, and `GetVeleroStatus` counted that row as a healthy location. Creation now writes the credential secret and the BSL first, then the registry row; status counts live CRDs.
2. **P1 fixed — locations were not cluster-bound.** Two clusters could not have a location with the same name and the default flag was global. `cluster_id` scopes listing, uniqueness and default handling.
3. **P2 fixed — provider failures were invisible.** Imported BSLs carry `phase` and the Velero validation `message`, so the stale SeaweedFS location is visibly `Unavailable`.
4. **P2 accepted — credential lifecycle.** Rotating credentials rewrites the secret only when new keys are supplied; deleting a location leaves the secret behind (Velero tolerates it, but it is dead weight).
5. **P3 accepted — provider matrix.** Only S3/MinIO was exercised; Azure/GCP mapping is derived from the same spec builder and untested.

## Gap

- No independent L2 review, no delete/recreate browser journey, and the verification BSL remains on the cluster pending maintainer sign-off.
