# UX-13 Review (findings-first)

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-13-instance-environment",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX13-ALL-INACTIVE-FALLBACK",
      "status": "fixed",
      "severity": "P1",
      "summary": "The first implementation fell back to legacy dev/test/prod whenever the active list was empty, so a scope whose definitions were all retired still accepted prod. Fixed by returning a defined flag alongside active codes; all-retired scopes now reject legacy codes and the browser probe reproduces the closed path."
    },
    {
      "id": "UX13-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained; recorded as an explicit review gap."
    },
    {
      "id": "UX13-UI-PERMISSION",
      "status": "fixed",
      "severity": "P3",
      "summary": "The form first used the environments list endpoint for the defined check, which is a different permission route than the options endpoint the catalog already depends on. Switched to two options calls (activeOnly true/false) so no new permission is required."
    },
    {
      "id": "UX13-K8S-NAMESPACE",
      "status": "open",
      "severity": "P3",
      "summary": "Kubernetes namespace/workload binding is independent of the instance environment; runtime link presentation is owned by UX-14/UX-10."
    },
    {
      "id": "UX13-UPDATE-NO-REVALIDATION",
      "status": "open",
      "severity": "P3",
      "summary": "Updates do not re-validate the environment because UpdateInstanceRequest has no environment field; this is intentional to keep legacy instances maintainable after definition removal."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-13-instance-environment.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-13-instance-environment/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-11-30-ops-ux-13-instance-environment.task.md",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-13-instance-environment/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-13-instance-environment/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md",
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md"
    ]
  }
}
```

Review of candidate `26b5f098` + uncommitted working tree. Author self-review;
**no independent reviewer** was available, recorded as an explicit L2 review gap.

## Findings

1. **P1 (fixed) — all-inactive definitions reopened the legacy vocabulary.**
   The first probe run deactivated `prod` as the scope's only definition and a
   direct create with `prod` on a spare host succeeded: zero active codes was
   indistinguishable from "the scope never defined any". The owner capability
   now returns `(activeCodes, defined)`, the manager falls back to
   `dev/test/prod` only when `defined=false`, and
   `TestCreateInstanceRejectsLegacyCodeWhenAllDefinitionsInactive` pins it.
   The browser probe now covers deactivation → existing instance readable and
   updatable, new create rejected with `business.service.environment_invalid`.
2. **P2 — no independent L2 review.** Recorded as an explicit review gap in
   `commands.json` and `summary.md`.
3. **P3 (fixed) — permission surface.** The form's defined check originally
   used the environments list route instead of the options route the catalog
   already consumes; replaced with two options calls so users with the existing
   environment-options permission do not need a new grant.
4. **P3 — Kubernetes binding independence.** Namespace/workload are validated
   separately; the environment field does not constrain them. Runtime links
   belong to UX-14/UX-10.
5. **P3 — update path.** Existing instances are intentionally not re-validated;
   `UpdateInstanceRequest` has no environment field, which keeps retired-code
   instances maintainable.

## Verification supporting the verdict

- `go test ./modules/business/service/... ./modules/business/bizscope/...` on
  isolated MySQL: pass (45.318s / 8.319s), including the tenant wall
  (`TestEnvironmentCodesStayInsideTenant`) and the three instance-environment
  tests.
- Frontend typecheck, 18-file / 161-test unit run, and build pass.
- Browser probe `ok=true` with zero console errors and zero cleanup gaps; five
  screenshots cover light, narrow, and dark states plus the rejection journey.

## Merge/quality assessment

- Scope: `business/*` only; Base shared source and published migrations untouched.
- No new dependency; no manual foundation-lock edit.
- Diff is small and reversible: one owner capability, create-path validation,
  form wiring, locale keys, tests.
- Verdict: **approved with documented gaps**; maintainer visual/functional
  acceptance remains open per `humanGates`.
