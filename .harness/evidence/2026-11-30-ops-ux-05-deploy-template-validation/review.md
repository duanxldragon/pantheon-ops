# UX-05 Review (findings-first)

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-05-deploy-template-validation",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX05-SILENT-PARSE",
      "status": "fixed",
      "severity": "P1",
      "summary": "Invalid or non-object JSON in parameterSchemaJson/platformScriptsJson was silently downgraded to {} or {_invalid: raw}, so template saves succeeded while the executor saw a different shape. Replaced with object-shape parsing plus form validators and backend re-validation."
    },
    {
      "id": "UX05-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained; recorded as an explicit review gap."
    },
    {
      "id": "UX05-UNHANDLED-REJECTION",
      "status": "fixed",
      "severity": "P3",
      "summary": "handleSubmit awaited form.validate() without catching; a validation rejection surfaced as an unhandled promise rejection. Now caught and returns after rendering field errors."
    },
    {
      "id": "UX05-BROWSER-COVERAGE",
      "status": "open",
      "severity": "P3",
      "summary": "Browser evidence covers the template edit form and the forged-API rejection; DAG canvas editing and template creation UX belong to UX-01 and the deploy suite."
    }
  ],
  "linkage": {
    "taskPacket": "docs/harness/tasks/2026-11-30-ops-ux-05-deploy-template-validation.task.md",
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-05-deploy-template-validation/manifest.json",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/review.md",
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

1. **P1 (fixed) — invalid JSON was silently swallowed.**
   `parseTemplateVariables` and the step-config builder both caught parse
   errors and substituted an empty object or a `_invalid` sentinel, so the
   template saved successfully while the snapshot/executor read a different
   shape. The form now validates object shape before submit, the builder throws
   on invalid input, and the backend re-validates on save and snapshot with a
   locatable `templateInvalid` message.
2. **P2 — no independent L2 review.** Recorded as an explicit review gap.
3. **P3 (fixed) — unhandled validation rejection.** `handleSubmit` now catches
   `form.validate()` rejections; field errors render and the promise no longer
   escapes.
4. **P3 — evidence breadth.** The browser probe covers edit-form rejection,
   forged API rejection, unchanged stored config after failed save, and a valid
   edit that persists. DAG canvas and template-creation journeys stay with
   UX-01 / the deploy suite.

## Verification supporting the verdict

- `gofmt` and `go vet` clean on `modules/business/deploy/...`.
- Full deploy suite result recorded in `commands.json` (isolated MySQL, synthetic values).
- Browser probe `ok=true` with zero console errors; four screenshots cover
  1440×900 light, 390×844, and dark 1440×900 for the rejected states.

## Merge/quality assessment

- Scope: `business/*` only; Base shared source and published migrations untouched.
- No new dependency; no manual foundation-lock edit.
- Diff is small and reversible: form validators, strict parsing helpers, backend
  type checks, error classification, locale keys.
- Verdict: **approved with documented P2 follow-up**; maintainer
  visual/functional acceptance remains open per `humanGates`.
