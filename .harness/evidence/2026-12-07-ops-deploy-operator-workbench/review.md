# Review: 2026-12-07-ops-deploy-operator-workbench

Independent findings-first L2 code review conducted by a dedicated read-only review agent (`research` subagent `e9563385-ed6e-47ca-b59e-96a624a47650`) across all modified and created files, followed by full fix verification and re-review.

## Findings & Resolutions

| ID     | Severity | Status | Summary                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------ | -------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REV-01 | P1       | closed | SSH unknown-start recovery across page refresh did not hydrate `PendingStartIntent` into Step 2 SSH credential/fingerprint fields and left `pending` tasks trapped in the credential form. Fixed by hydrating `DeployTaskWorkbenchModal` from `readPendingStartIntent(persistedTask.id)` (validated against `taskStateVersion`) and redirecting any non-draft task (`row.status !== 'draft'`, with `?accepted=1` on `pending`) straight to `/business/deploy/task/:id`. |
| REV-02 | P1       | closed | Workbench URL resume (`?workbenchTaskId=...`) lacked permission gating, allowing read-only users to open the editable workbench modal. Fixed by gating `workbenchResumeKey` on `canDetail` and `(canStart                                                                                                                                                                                                                                                               |     | canUpdate)`/`canUpdate`(redirecting read-only users to task detail) and gating Back-to-Configure / persisted draft update controls on`canUpdate`. |
| REV-03 | P1       | closed | Returning to Step 0 and updating a persisted draft left stale `PendingStartIntent` and SSH credential/fingerprint state active. Fixed by clearing `clearPendingStartIntent(activeDraft.id)` after `updateDeployTask`, binding `PendingStartIntent` to `taskStateVersion`, and resetting SSH inputs in `handleBackToConfigure`.                                                                                                                                          |
| REV-04 | P1       | closed | Unguarded `loadScopedHosts` in CMDB host context validation failed with 403 for minimal operators having `business:cmdb:host:detail` without `business:cmdb:host:view`. Fixed by guarding `loadScopedHosts` on `business:cmdb:host:view` and catching errors locally.                                                                                                                                                                                                   |
| REV-05 | P2       | closed | Divergent target/scope edits via "Adjust Targets" kept displaying stale Verified Host Context; fixed by clearing `hostContext` when scope or resolved host selection diverges.                                                                                                                                                                                                                                                                                          |
| REV-06 | P2       | closed | Standalone SSH Start modals omitted `business:deploy:credential:list` guard and standalone `DeployTaskPreview` omitted `canStart` and `.deploy-wizard-actions`; all aligned.                                                                                                                                                                                                                                                                                            |
| REV-07 | P2       | closed | `findMatchingDraftAfterUnknownSave` could match an older pre-existing draft with the same default host name; narrowed with `minCreatedAtMs` window and `remark` check plus unit tests.                                                                                                                                                                                                                                                                                  |
| REV-08 | P2       | closed | Tightened fail-closed `expiresAt` parsing in `DeployTaskPreview`, prevented manual-selector flash during CMDB host loading, caught `persistDraft` rejections cleanly, and aligned `DeployTaskDetail` permission checks (`business:cmdb:host:detail` and `business:service:list \|\| view`).                                                                                                                                                                             |

## Compliance Checks

- **Do Not Touch**: Verified zero changes to `foundation-release.lock.json`, Base shared source, system-domain permissions, or migrations.
- **Residual Runtime Gaps**: Live isolated SSH execution, live MySQL/Redis backend smoke suites, full Windows MinGW64 CGO `go test -race ./...`, and maintainer final walkthrough remain explicitly documented in `live/runtime-gap.md` and `summary.md`.

## Verdict

Approved (code, unit tests, static contracts, and built-candidate browser verification); manifest remains `in-progress` pending isolated SSH live execution and maintainer final gate.

## Machine Readable

```json
{
  "taskId": "2026-12-07-ops-deploy-operator-workbench",
  "reviewer": "independent research subagent (e9563385-ed6e-47ca-b59e-96a624a47650)",
  "verdict": "approved",
  "scope": "CMDB host deploy entry, three-state deploy operator workbench, server preview & start idempotency recovery, execution result view with failure jump & host return, 5-locale i18n, unit & smoke tests.",
  "findings": [
    {
      "id": "REV-01",
      "severity": "P1",
      "status": "closed",
      "summary": "Hydrated SSH PendingStartIntent on Step 2 refresh and redirected non-draft tasks (including pending) straight to task detail."
    },
    {
      "id": "REV-02",
      "severity": "P1",
      "status": "closed",
      "summary": "Gated workbench URL resume on canDetail and canStart/canUpdate, redirecting read-only users to task detail and gating Back-to-Configure on canUpdate."
    },
    {
      "id": "REV-03",
      "severity": "P1",
      "status": "closed",
      "summary": "Cleared PendingStartIntent on draft update, bound intents to taskStateVersion, and reset SSH credential/fingerprint state when returning to configuration."
    },
    {
      "id": "REV-04",
      "severity": "P1",
      "status": "closed",
      "summary": "Guarded optional loadScopedHosts calls on business:cmdb:host:view with local error handling so minimal host-detail operators are not blocked."
    },
    {
      "id": "REV-05",
      "severity": "P2",
      "status": "closed",
      "summary": "Cleared stale Verified Host Context card whenever manual target or scope edits diverge from the initial CMDB host."
    },
    {
      "id": "REV-06",
      "severity": "P2",
      "status": "closed",
      "summary": "Guarded standalone SSH Start credential loading on business:deploy:credential:list and passed canStart plus .deploy-wizard-actions to standalone DeployTaskPreview."
    },
    {
      "id": "REV-07",
      "severity": "P2",
      "status": "closed",
      "summary": "Narrowed findMatchingDraftAfterUnknownSave with submission timestamp window and remark comparison."
    },
    {
      "id": "REV-08",
      "severity": "P2",
      "status": "closed",
      "summary": "Hardened fail-closed expiresAt checks, removed loading-time manual selector flash, handled persistDraft rejections, and aligned DeployTaskDetail host/service permissions."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-07-ops-deploy-operator-workbench/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-12-07-ops-deploy-operator-workbench.task.md",
    "evidence": ".harness/evidence/2026-12-07-ops-deploy-operator-workbench/commands.json",
    "reviewFile": ".harness/evidence/2026-12-07-ops-deploy-operator-workbench/review.md",
    "runtimeEvidence": ".harness/evidence/2026-12-07-ops-deploy-operator-workbench/live/runtime-gap.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
