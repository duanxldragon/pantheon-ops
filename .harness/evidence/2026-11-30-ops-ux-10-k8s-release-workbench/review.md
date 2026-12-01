# Review — 2026-11-30-ops-ux-10-k8s-release-workbench

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-10-k8s-release-workbench",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX10-ROLLBACK-UNREACHABLE",
      "status": "fixed",
      "severity": "P1",
      "summary": "The rollback action was gated on status 'success' while the backend emits 'succeeded', so it never rendered; status colors and counts had the same mismatch."
    },
    {
      "id": "UX10-NO-PREVIEW",
      "status": "fixed",
      "severity": "P1",
      "summary": "Releases were applied without showing the observed workload; POST /releases/preview now returns current vs target image, replicas, generation and warnings, and create rejects a stale preview hash with 409."
    },
    {
      "id": "UX10-NO-ROLLOUT-VIEW",
      "status": "fixed",
      "severity": "P2",
      "summary": "Added a rollout drawer separating immutable intent from live observation (generation/revision/replica counts/conditions) with a reconcile action."
    },
    {
      "id": "UX10-HELM-BOUNDARY",
      "status": "fixed",
      "severity": "P2",
      "summary": "The page documents that only the container image is changed; Helm charts remain out of scope."
    },
    {
      "id": "UX10-BROWSER-EVIDENCE",
      "status": "open",
      "severity": "P2",
      "summary": "Two-step preview and rollout drawer were not exercised in a browser yet; deferred to unified acceptance."
    },
    {
      "id": "UX10-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-10-k8s-release-workbench.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-10-k8s-release-workbench/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-ux-10-k8s-release-workbench.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-10-k8s-release-workbench/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-10-k8s-release-workbench/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

## Findings

1. **P1 fixed — rollback was unreachable.** Status values are `succeeded`/`applying`/`timed_out`/`failed`/`pending`; the page compared against `success`, so the rollback action, the success counter and the status colour all missed real rows.
2. **P1 fixed — no preview before apply.** `POST /business/k8s/releases/preview` observes the workload (image, replicas, generation, revision, conditions) and returns a hash; create carries `expectedPreviewHash` and returns 409 when the live workload moved, so a confirmed intent always matches what was shown. Preview is read-only (asserted by test).
3. **P2 fixed — rollout state was not inspectable.** A drawer now separates the immutable intent (target image, generation, revision, status) from the observed cluster state (observed generation/revision, replica counts, conditions, last reconcile) and offers reconcile.
4. **P2 — Helm boundary.** The preview description states that only the selected container image changes; no Helm chart editing or install/upgrade was added.

## Open items

- Browser walkthrough of preview → confirm → rollout drawer is pending the unified acceptance round.
- Independent L2 review not obtained.
