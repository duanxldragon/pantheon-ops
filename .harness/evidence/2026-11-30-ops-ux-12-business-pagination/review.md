# UX-12 — Findings-first self review

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-12-business-pagination",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX12-MISSING-I18N",
      "status": "fixed",
      "severity": "P2",
      "summary": "The cursor UI referenced five load-more/hint labels that were absent from runtime locales and v12 bundles; added en/zh entries so the buttons do not render raw keys."
    },
    {
      "id": "UX12-SET-STATE-EFFECT",
      "status": "fixed",
      "severity": "P2",
      "summary": "AlertCenter reset pagination inside an effect, which the current react-hooks rule rejects; pages are now derived from the filter signature without setState in an effect."
    },
    {
      "id": "UX12-CURSOR-TEST",
      "status": "fixed",
      "severity": "P3",
      "summary": "Added a reactor-backed backend test proving 120 objects are reachable as 100 + continuation token then 20 + empty token."
    },
    {
      "id": "UX12-BROWSER-EVIDENCE",
      "status": "open",
      "severity": "P2",
      "summary": "No browser journey with a real >100-object dataset or restricted empty page was executed."
    },
    {
      "id": "UX12-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-12-business-pagination.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-12-business-pagination/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-ux-12-business-pagination.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-12-business-pagination/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-12-business-pagination/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

Scope: business list pagination and Kubernetes cursors at `26b5f098` + working tree.

## Findings

1. **Cursor existed but locale keys did not** — `WorkloadList` and `ClusterDetail` already rendered `loadMore` / `emptyPageHint` / `loadMoreFailed`, but the keys were absent from runtime i18n resources and v12 bundles. Added en/zh entries; this would otherwise have rendered raw keys, the same failure class reproduced earlier on the Ingress page.
2. **Effect-driven page reset failed the current lint rule** — `AlertCenter` reset rule/event pages inside an effect on filter change. Replaced with a filter-signature-tagged pagination state that derives page one when the filter changes, removing a real `react-hooks/set-state-in-effect` error without changing behaviour.
3. **Backend cursor had no test** — Added a reactor-backed test with 120 deployments: first page 100 + token, second page 20 + empty token, no overlap. Because the fake tracker ignores `limit`/`continue`, the test installs a custom list reactor rather than asserting against tracker behaviour.
4. **Mixed-kind view** — Backend deliberately clears the token for mixed kinds; the UI treats the count as page-sized. This is a documented limitation, not a silent full-total claim.
5. **Pods / ConfigMaps / Secrets** — Each load-more appends with a duplicate guard keyed by namespace/name, so repeated or overlapping pages cannot double-render rows.
6. **Filters** — Workload restarts on scope/namespace/kind changes; business-scope environment and cluster-detail loaders restart on scope change; alert rule/event pagination resets with the filter signature. No stale cursor is reused across scopes.

## Open items

- No browser/real-cluster evidence for >100 objects or the restricted-role empty page (explicit gap).
- Independent L2 review not obtained.
- Namespace cursor is out of scope by contract.
