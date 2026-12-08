# Review: 2026-12-08-ops-service-catalog-monitoring-linkage

Independent findings-first L2 code review conducted by a dedicated read-only review agent (`research` subagent `9664d511-4e4a-400b-9166-362fcf657489`) across all modified and created files, followed by full remediation, regression test expansion, and re-review verification.

## Findings & Resolutions

| ID | Severity | Status | Summary |
| --- | --- | --- | --- |
| S1-REV-01 | P1 | closed | Cross-module permission-gate mismatches in `ServiceInstanceDetails.tsx` (`canViewAlerts` allowed `alert_record:view` without `alert_rule:view`) and `MonitoringCenter.tsx` (`backToInstance` link lacked `business:service:list` / `business:service:view` check) could expose 403 route jumps. Fixed by tightening `canViewAlerts` strictly to `hasPerm('business:observability:alert_rule:view')` and gating `backToInstance` on `inRouter && (hasPerm('business:service:list') \|\| hasPerm('business:service:view'))`, with unit test coverage in `service-instance-monitoring.test.tsx`. |
| S1-REV-02 | P2 | closed | `businessScopeId` URL and query state in `ServiceCatalog.tsx` could desynchronize when changing/clearing the Business Scope filter or switching views via sidebar links. Fixed by updating/deleting `businessScopeId` in `searchParams` inside `changeScope(value)` and syncing `urlScopeId` across `applicationQuery`, `serviceQuery`, and `instanceQuery` in the URL-sync `useEffect`. |
| S1-REV-03 | P2 | closed | `MonitoringCenter.tsx` target deep links (`?tab=targets&hostId=...`) called `getMonitoringTargetList` without server-side `hostId` filtering, risking false empty states beyond the first 100 global targets. Fixed by passing `targetHostIdFilter` to `getMonitoringTargetList(controller.signal, undefined, targetHostIdFilter)` and adding `targetHostIdFilter` to `loadTargets` dependencies so clearing the filter reloads the global list. |
| S1-REV-04 | P3 | closed | Aligned `Expected Files -> Modify` between `2026-12-08-ops-service-catalog-monitoring-linkage.task.md` and `manifest.json` (including `observability/locales/*.json` and `v12locales/*.json`) and populated `summary.md`, `commands.json`, and `review.md`. |

## Compliance Checks

- **Do Not Touch**: Verified zero changes to `foundation-release.lock.json`, Base shared source, system-domain permissions, or migrations.
- **Navigation & Negative Boundaries**: Verified `0` in-page tablists on `ServiceCatalog`, exact same-instance target/PromQL landing from `DeployTaskDetail -> ServiceInstanceDetails -> MonitoringCenter`, and `0` `/business/observability/targets` requests for unbound targets and users without `business:observability:metric_source:view`.

## Verdict

Approved after remediation and re-review; manifest remains `in-progress` pending maintainer final visual and functional acceptance (Touchpoint ③).

## Machine Readable

```json
{
  "taskId": "2026-12-08-ops-service-catalog-monitoring-linkage",
  "reviewer": "independent research subagent (9664d511-4e4a-400b-9166-362fcf657489)",
  "verdict": "approved",
  "scope": "Service Catalog in-page Tabs removal with bidirectional URL drill-down sync, Deploy Result -> Service Instance -> Monitoring Center same-instance target/PromQL linkage, unbound/unmonitored/no-permission boundaries, 5-locale i18n, unit/smoke tests, and live 115 verification.",
  "findings": [
    {
      "id": "S1-REV-01",
      "severity": "P1",
      "status": "closed",
      "summary": "Aligned canViewAlerts strictly with alert_rule:view route guard and gated MonitoringCenter backToInstance link on business:service:list || business:service:view."
    },
    {
      "id": "S1-REV-02",
      "severity": "P2",
      "status": "closed",
      "summary": "Synchronized businessScopeId bidirectionally between URL searchParams and application/service/instance query states across scope changes and sidebar navigation."
    },
    {
      "id": "S1-REV-03",
      "severity": "P2",
      "status": "closed",
      "summary": "Passed server-side targetHostIdFilter into getMonitoringTargetList in MonitoringCenter loadTargets and reloaded global targets when clearing the instance filter."
    },
    {
      "id": "S1-REV-04",
      "severity": "P3",
      "status": "closed",
      "summary": "Synchronized Expected Files between task packet and manifest and completed L2 Harness evidence files."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-08-ops-service-catalog-monitoring-linkage/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-12-08-ops-service-catalog-monitoring-linkage.task.md",
    "evidence": ".harness/evidence/2026-12-08-ops-service-catalog-monitoring-linkage/commands.json",
    "reviewFile": ".harness/evidence/2026-12-08-ops-service-catalog-monitoring-linkage/review.md",
    "runtimeEvidence": ".harness/evidence/2026-12-08-ops-service-catalog-monitoring-linkage/live/live-115-stage1-receipt.json",
    "changeRef": "none",
    "planRefs": []
  }
}
```
