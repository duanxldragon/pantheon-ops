# UX-14 — Findings-first self review

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-14-instance-runtime-links",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX14-NO-RUNTIME-ENTRY",
      "status": "fixed",
      "severity": "P2",
      "summary": "The instance drawer rendered the Kubernetes target as plain text; it now links to the workload page with cluster, namespace, kind and name, permission-gated and falling back to text."
    },
    {
      "id": "UX14-VM-TARGET",
      "status": "fixed",
      "severity": "P3",
      "summary": "VM hosts link to the CMDB host detail when business:cmdb:host:detail is held; deploy-task links are unchanged."
    },
    {
      "id": "UX14-BROWSER-EVIDENCE",
      "status": "open",
      "severity": "P2",
      "summary": "No browser deep-link smoke or minimal-role matrix was executed in this session."
    },
    {
      "id": "UX14-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-14-instance-runtime-links.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-14-instance-runtime-links/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-ux-14-instance-runtime-links.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-14-instance-runtime-links/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-14-instance-runtime-links/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

## Findings

1. **No runtime entry existed** — The instance drawer rendered `namespace/workloadKind/workloadName` as plain text; a user could not reach the authorized Kubernetes object. Added a deep link carrying cluster, namespace, kind and name.
2. **Deep link must not leak context** — The link is only rendered with `business:k8s:workload:list`; a missing cluster/namespace/workload identifier or missing permission falls back to text. The target page itself re-checks ownership and read permissions.
3. **`kind` casing** — Instance records may hold `Deployment`; `WorkloadList` lowercases and validates against the three supported kinds, so an unexpected value cannot drive a bogus filter.
4. **Query changes while mounted** — A signature-tagged selection state avoids a `setState`-in-effect reset and still honours a new link or user change.
5. **VM path** — The existing CMDB host detail route is used, gated by `business:cmdb:host:detail`; deploy-task links and their permission gate are unchanged.
6. **No backend change** — The capability resolver already returns the stable identifiers, so touching `capability.go` would have been unnecessary.

## Open items

- No browser smoke or minimal-role run (explicit gap); only type-check and lint were executed.
- Release/GitOps/monitoring/backup instance entries remain for later stable associations.
- Independent L2 review not obtained.
