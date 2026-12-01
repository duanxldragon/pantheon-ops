# UX-15 — Findings-first self review

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-15-legacy-and-permission-cleanup",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX15-DEAD-PAGES",
      "status": "fixed",
      "severity": "P2",
      "summary": "Two page-level orphans and three observability pages registered without any route, menu or importer were removed together with their three registry entries."
    },
    {
      "id": "UX15-UNWIRED-PERMISSIONS",
      "status": "fixed",
      "severity": "P2",
      "summary": "Five business:k8s mutation keys were seeded and declared in the frontend but had no route binding, handler or UI gate; the corresponding operations do not exist, so the declarations were removed. Labels were kept for upgraded rows."
    },
    {
      "id": "UX15-UPGRADE-REHEARSAL",
      "status": "open",
      "severity": "P3",
      "summary": "Seed upgrade was not rehearsed on an isolated database; compatibility relies on the upsert-only seed implementation and contract checks."
    },
    {
      "id": "UX15-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-15-legacy-and-permission-cleanup.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-15-legacy-and-permission-cleanup/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-ux-15-legacy-and-permission-cleanup.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-15-legacy-and-permission-cleanup/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-15-legacy-and-permission-cleanup/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

Scope: removal of unreachable business pages and unwired `business:k8s:*` permission keys at `26b5f098` + working tree.

## Findings reviewed

1. **Deletion safety** — Each deleted file was checked with a repo-wide reference search before removal (`frontend/src`, `frontend/tests`, `backend/modules`, registries, overlay). The only pre-existing references were the three registry declarations, which were removed in the same change. Post-change grep returns nothing. No smoke spec or unit test imports them.
2. **Permission removal semantics** — The five keys had no `permissionroutes` binding, no handler reference and no frontend `hasPerm` gate. The corresponding mutation operations are not implemented (workload/configmap/secret only expose list/create/delete or scale/restart; ingress/storage only expose sync/delete), so binding the keys would grant a permission with no action to protect. Removing declaration is the honest cleanup.
3. **Upgrade compatibility** — `ensureMenuSeed` only inserts or updates; it never prunes removed seeds. Existing installations keep the historical rows and role links (harmless) and the permission i18n labels were intentionally kept so those rows stay readable. Fresh installations no longer receive dead permission rows. `check-menu-contract` (frontend permissions vs backend seed) passes after the symmetric removal.
4. **Residual UI risk** — The deleted pages were unreachable through routing, so no user-visible journey changes. `AlertCenter` and `MonitoringCenter` already cover rules, events, channels and datasources.
5. **Generated artifacts** — Overlay, frontend registry and backend registry were updated together, and `check-business-overlay` rebuilds the tree consistently; `check-menu-contract` confirms 52 component keys.

## Open items

- Independent L2 review was not obtained (explicit gap).
- No isolated-MySQL upgrade rehearsal was executed for the seed rows; the conclusion rests on the seed implementation and contract checks.
- Historical review documents are not rewritten; their references to the deleted file are superseded by this record.
