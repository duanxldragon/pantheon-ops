# Review: 2026-12-08-ops-v021-foundation-and-ui-optimization

Independent findings-first L2 code review conducted by a dedicated read-only review agent (`research` subagent `b1ce5766-1859-4eb2-947d-48ee7679cf6d`) across `foundation-release.lock.json`, `business-overlay.json`, `scripts/business-overlay/rebuild-from-base.mjs`, `scripts/check-business-ui-contract.mjs`, and all modified/created business frontend files, followed by full remediation and independent re-review approval.

## Findings & Resolutions

| ID | Severity | Status | Summary |
| --- | --- | --- | --- |
| OPT-REV-01 | P1 | closed | Quick-deploy deep links (`?templateId=` / `?packageId=`) in `useDeployTaskRouteIntents.ts` read the stale initial `templates`/`packages` (`[]`) closure immediately after `await current.openCreate()`, wiping `selectedTemplate`/`selectedPackage` to `null`. Fixed by returning `options` from `openCreate` in `DeployTaskList.tsx` and hydrating `matchedTemplate`/`matchedPackage`, `action`, `executorType`, `templateParams`, and `setTaskAction` directly from the returned snapshot. |
| OPT-REV-02 | P1 | closed | Restored `verify:slice`, `loop:auto`, `preview:local-base`, `check:intake`, and `check:method-consumption` in `package.json` from `origin/main` and added them to `opsOnlyScripts` in `scripts/business-overlay/rebuild-from-base.mjs` alongside `check:business-ui-contract` and `test:business-ui-contract`. |
| OPT-REV-03 | P2 | closed | Gated cross-module navigation buttons/links strictly on target route `pagePermission`s across `AlertCenter.tsx` + `AlertCenterPanels.tsx` (`business:observability:traces:view`, `business:k8s:workload:list`, `business:cicd:argocd:list`), `DeployTaskDetail.tsx` + `deployTaskDetailColumns.tsx` (`business:cmdb:host:detail`), and `ServiceCatalog.tsx` (`business:cmdb:host:detail`). |
| OPT-REV-04 | P2 | closed | Tightened `previewWithLocalBase` target validation in `scripts/business-overlay/rebuild-from-base.mjs` to enforce `isWithin(normalizedTarget, `${normalizedOps}/.tmp`)` / `${normalizedBase}/.tmp` containment and reject any target inside `resolvedOps` or `resolvedBase` outside `.tmp/`. |
| OPT-REV-05 | P3 | closed | Updated `config/business-ui-contract-baseline.json` `defaultInlineStyleLimit` from `6` to `2`, moved trailing hyphen trim after `.slice(0, 32)` in `buildSafeServiceCode` (`deployTaskListHelpers.ts`), and switched `InstanceDeployments` 403 sub-section rendering in `ServiceInstanceDetails.tsx` to `<BusinessForbiddenNotice />`. |

## Compliance Checks

- **Base-first & Zero Login Diff**: Verified `foundation-release.lock.json` locks `pantheon-base-v0.21.0` (`d3f9fc97a93384804132ff2bb4b2f75c719e6248`) with `0` unexpected drift across `901` shared files (`36` derived business migrations byte-verified) and `0` diff on `frontend/src/modules/auth/login/*`.
- **OpsChartBox Retirement & UI Contracts**: Verified `0` remaining references to `OpsChartBox`/`opsEchartsRuntime`, `0` remaining `setInterval` in `frontend/src/modules/business/**`, and `0` blocking findings across `139` files under `DEFAULT_INLINE_STYLE_LIMIT = 2`.

## Verdict

Approved after remediation and independent re-review; manifest remains `in-progress` pending maintainer final visual and functional acceptance (Touchpoint ③).

## Machine Readable

```json
{
  "taskId": "2026-12-08-ops-v021-foundation-and-ui-optimization",
  "reviewer": "independent research subagent (b1ce5766-1859-4eb2-947d-48ee7679cf6d)",
  "verdict": "approved",
  "scope": "Official pantheon-base-v0.21.0 upgrade & overlay script preservation, OpsChartBox clone retirement, 4 business monolith splits (AlertCenter, DeployTaskDetail, DeployTaskList, ServiceCatalog) + useVisibilityPolling migration, flow/DAG concentric box removal, and inline-style cap tightening 6->2.",
  "findings": [
    {
      "id": "OPT-REV-01",
      "severity": "P1",
      "status": "closed",
      "summary": "Returned freshly loaded options from openCreate in DeployTaskList.tsx so useDeployTaskRouteIntents.ts resolves ?templateId= and ?packageId= prefill without stale closure loss."
    },
    {
      "id": "OPT-REV-02",
      "severity": "P1",
      "status": "closed",
      "summary": "Preserved verify:slice, loop:auto, preview:local-base, check:intake, check:method-consumption, check:business-ui-contract, and test:business-ui-contract in package.json and rebuild-from-base.mjs opsOnlyScripts."
    },
    {
      "id": "OPT-REV-03",
      "severity": "P2",
      "status": "closed",
      "summary": "Aligned cross-module navigation links/buttons in AlertCenter, DeployTaskDetail, and ServiceCatalog strictly with target route pagePermissions."
    },
    {
      "id": "OPT-REV-04",
      "severity": "P2",
      "status": "closed",
      "summary": "Enforced strict .tmp/ containment in previewWithLocalBase to prevent overwriting tracked repository paths when an ancestor path contains .tmp."
    },
    {
      "id": "OPT-REV-05",
      "severity": "P3",
      "status": "closed",
      "summary": "Aligned business-ui-contract-baseline.json defaultInlineStyleLimit to 2, trimmed trailing hyphen after slice(0,32) in buildSafeServiceCode, and used BusinessForbiddenNotice inside InstanceDeployments drawer sub-section."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-08-ops-v021-foundation-and-ui-optimization/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-12-08-ops-v021-foundation-and-ui-optimization.task.md",
    "evidence": ".harness/evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/commands.json",
    "reviewFile": ".harness/evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/review.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
