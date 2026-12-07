# Review: 2026-12-07-ops-golden-path-closure

Independent findings-first L2 security & code review conducted by a dedicated read-only review agent (`research` subagent `1a36588e-c453-4dae-803e-5a745d917a58`) across all Package 2 backend, migration, frontend, and test changes, followed by two fix & re-verification passes.

## Findings & Resolutions

| ID    | Severity | Status | Summary                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----- | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GP-01 | P0       | closed | `RecordSSHHostFingerprint` omitted `.Scopes(cmdbTenantScope)` and `openHostSSHRunner` passed raw `ctx` without `s.ownerContext(ctx)`, risking multi-tenant bypass in async deploy execution. Fixed by adding `.Scopes(cmdbTenantScope)`, clearing `default_credential_ref_id` on `Unbind`, wrapping `ownerCtx := s.ownerContext(ctx)` in `openHostSSHRunner`, and adding tenant-propagation unit tests. |
| GP-02 | P0       | closed | `openHostSSHRunner` swallowed `GetByIDs` errors and multi-host distinct-pinned deploys promoted `AutoPinHostKey = true`, risking silent fail-open downgrade to TOFU. Fixed by introducing `deployPinnedPerHostSentinel` (`PINNED_PER_HOST`), rejecting `GetByIDs` errors/empty results fail-closed, and ensuring `PINNED_PER_HOST` never enables TOFU.                                                  |
| GP-03 | P1       | closed | CMDB host `Create`/`Update` persisted `defaultCredentialRefId` without validating caller tenant/DataScope credential access. Fixed by adding `validateDefaultCredential` backed by `CredentialResolver.ResolveHostCredential` (fail-closed when nil), removing extraneous GORM index tag drift from `host_model.go`, and adding unit tests.                                                             |
| GP-04 | P1       | closed | Frontend monitoring enrollment gated on non-existent `business:observability:target:create` and probe buttons lacked `metric_source:update`. Fixed across `DeployTaskList.tsx`, `DeployTaskDetail.tsx`, and `CmdbHostDetail.tsx` to use real backend RBAC codes `business:observability:metric_source:{view,create,update}`.                                                                            |
| GP-05 | P1       | closed | Second-pass re-entry in `StartTaskContext -> claim.validatePreview` rejected internal `PINNED_PER_HOST`. Fixed by moving external sentinel rejection (`rejectExternalDeployHostKeySentinels`) to `StartTaskContext` and `previewTask` ingress while making `normalizeDeploySSHHostFingerprint` idempotently re-validate `allPinned` on `PINNED_PER_HOST` with unit tests.                               |
| GP-06 | P2       | closed | `DeployTaskDetail.tsx` async monitoring enroll/probe actions lacked task-scoped busy state and stale-await task ID guards. Fixed with `monitoringActionBusyTaskId` and `currentTaskIdRef` checks.                                                                                                                                                                                                       |
| GP-07 | P2       | closed | `DeployTaskList.tsx` unknown-save draft recovery dropped `PendingMonitoringIntent`, skipped validation when service linkage checkbox was checked with empty selections, and fell back to hardcoded `'prod'`. All fixed.                                                                                                                                                                                 |
| GP-08 | P2       | closed | `CmdbHostDetail.tsx` did not scope credentials via `credentialsForTask`, retained stale modal state across host ID navigation, and hid manual SSH fields when `!canListCredentials`. All fixed and aligned with `useManagedCredential`.                                                                                                                                                                 |
| GP-09 | P2       | closed | `DeployTaskWorkbenchModal.tsx` had a dead `??` fallback on empty string `pinnedHostFingerprint` and a 350ms debounce race on `matchingPendingIntent`. Fixed with `                                                                                                                                                                                                                                      |     | ` fallback and pending-intent debounce guard. |
| GP-10 | P2       | closed | `observabilityDeepLink.ts` did not strip `\r`/`\n` in PromQL/LogQL escaping. Fixed single-line sanitization and added unit test coverage.                                                                                                                                                                                                                                                               |

## Compliance Checks

- **Do Not Touch**: Verified zero changes to `foundation-release.lock.json`, Base shared source (`check:shared-drift` 900/900 clean), system-domain permissions, or published migrations `<= 000052`.
- **Security**: Confirmed `ssh.InsecureIgnoreHostKey()` is absent across `backend/`; migration `000053` is idempotent on MySQL 8.0 and byte-identical between module and runtime migration directories.
- **Residual Non-Blocking Info Gap**: `getMonitoringTargetList` fetches `page: 1, pageSize: 100` without a backend `hostId` filter; documented explicitly in `live/runtime-gap.md`.

## Verdict

Approved with documented residual gaps (`0 × P0`, `0 × P1`, `0 × P2` remaining); manifest stays `in-progress` pending isolated real SSH host execution and maintainer final walkthrough.

## Machine Readable

```json
{
  "taskId": "2026-12-07-ops-golden-path-closure",
  "reviewer": "independent research subagent (1a36588e-c453-4dae-803e-5a745d917a58)",
  "verdict": "approved",
  "scope": "CMDB host default credential migration 000053, controlled SSH TOFU auto-pinning & PINNED_PER_HOST enforcement, Deploy Step 1 optional Service Catalog & Prometheus HTTP-SD monitoring linkage with decoupled Step 3 probing, observability deep-link alignment, HostBinding 404 and opsinit ArgoCD table fixes, 5-locale i18n, unit & live smoke tests.",
  "findings": [
    {
      "id": "GP-01",
      "severity": "P0",
      "status": "closed",
      "summary": "Added cmdbTenantScope to RecordSSHHostFingerprint, cleared default_credential_ref_id on Unbind, and propagated ownerContext in openHostSSHRunner."
    },
    {
      "id": "GP-02",
      "severity": "P0",
      "status": "closed",
      "summary": "Separated PINNED_PER_HOST from AUTO_PIN and made openHostSSHRunner fail closed on host lookup errors or missing live fingerprints."
    },
    {
      "id": "GP-03",
      "severity": "P1",
      "status": "closed",
      "summary": "Validated defaultCredentialRefId on HostService Create/Update via CredentialResolver and aligned host_model.go index tag with migration 000053."
    },
    {
      "id": "GP-04",
      "severity": "P1",
      "status": "closed",
      "summary": "Aligned frontend monitoring view/create/probe permission checks with real backend RBAC codes business:observability:metric_source:{view,create,update}."
    },
    {
      "id": "GP-05",
      "severity": "P1",
      "status": "closed",
      "summary": "Moved forged host-key sentinel rejection to external request ingress and made PINNED_PER_HOST re-entry idempotent in validatePreview."
    },
    {
      "id": "GP-06",
      "severity": "P2",
      "status": "closed",
      "summary": "Scoped DeployTaskDetail monitoring busy state and async await completion guards by taskId."
    },
    {
      "id": "GP-07",
      "severity": "P2",
      "status": "closed",
      "summary": "Persisted PendingMonitoringIntent on unknown-save draft recovery and added explicit validation for checked service linkage options."
    },
    {
      "id": "GP-08",
      "severity": "P2",
      "status": "closed",
      "summary": "Scoped CMDB collect credentials via credentialsForTask, reset modal state on host switch, and ensured manual SSH fallback when credential list permission is absent."
    },
    {
      "id": "GP-09",
      "severity": "P2",
      "status": "closed",
      "summary": "Fixed empty-string fingerprint fallback and guarded pending start intent against debounce overwrite in DeployTaskWorkbenchModal."
    },
    {
      "id": "GP-10",
      "severity": "P2",
      "status": "closed",
      "summary": "Stripped newline characters in PromQL/LogQL deep-link escaping helpers with unit tests."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-07-ops-golden-path-closure/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-12-07-ops-golden-path-closure.task.md",
    "evidence": ".harness/evidence/2026-12-07-ops-golden-path-closure/commands.json",
    "reviewFile": ".harness/evidence/2026-12-07-ops-golden-path-closure/review.md",
    "runtimeEvidence": ".harness/evidence/2026-12-07-ops-golden-path-closure/live/runtime-gap.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
