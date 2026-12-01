# UX-04 Review (findings-first)

## Machine Readable

```json
{
  "taskId": "2026-11-30-ops-ux-04-deploy-secrets",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "UX04-LEGACY-READ",
      "status": "open",
      "severity": "P2",
      "summary": "Legacy plaintext is migrated on next successful update, not on read; untouched rows keep plaintext until saved."
    },
    {
      "id": "UX04-KEY-ALLOWLIST",
      "status": "open",
      "severity": "P3",
      "summary": "Fixed-template secret keys are an explicit allowlist; future password-named keys must be added there."
    },
    {
      "id": "UX04-LOCALE-DRIFT",
      "status": "open",
      "severity": "P3",
      "summary": "templateParams.version label exists only in the generated bundle, not the module locale source (pre-existing)."
    },
    {
      "id": "UX04-INDEPENDENT-REVIEW",
      "status": "open",
      "severity": "P2",
      "summary": "No independent L2 review was obtained; recorded as an explicit review gap."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-30-ops-ux-04-deploy-secrets/manifest.json",
    "evidence": ".harness/evidence/2026-11-30-ops-ux-04-deploy-secrets/commands.json",
    "reviewFile": ".harness/evidence/2026-11-30-ops-ux-04-deploy-secrets/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md"
    ]
  }
}
```

Review of candidate `26b5f098` + uncommitted working tree. Author self-review;
**no independent reviewer** was available, recorded as an explicit L2 review gap.

## Findings

1. **P2 — legacy plaintext migration is save-triggered, not read-triggered.**
   An old task whose `template_params` still contains a plaintext
   `rootPassword` keeps it until the next successful update, because the read
   path deliberately does not rewrite task data. The edit form hides the value
   and shows the hint, and the unit test proves the migration on save. Residual
   risk: any export or direct DB read of a never-touched legacy task can still
   see the plaintext. Disposal requires authorization; documented gap, not
   silently fixed.
2. **P3 — secret-key coverage is an explicit allowlist.**
   `fixedTemplateSecretParamKeys` covers the four built-in templates. A new
   fixed template with a password-named key stays plaintext until the
   allowlist is extended. This is intentional (no heuristic name matching);
   the boundary is recorded in `summary.md`.
3. **P3 — `templateParams.version` label comes from the generated bundle only.**
   Pre-existing: module locale `zh-CN.json` lacks the key while the generated
   resource contains it, so a clean regeneration could drop the label. Left
   untouched (outside UX-04 scope), recorded so it is not mistaken for a new
   regression.

No findings survived for the core contract: fixed/custom secrets encrypted,
blank preserves, explicit replacement scoped, snapshot redacted, UI no echo.

## Verification supporting the verdict

- `TestFixedTemplateSecretParamsEncryptedAndPreserved` asserts absence of
  plaintext in the task model and execution snapshot, decrypts both stored
  secrets, and checks rename-only and partial-replacement behavior.
- Full deploy suite green (1448.217s) on isolated MySQL with synthetic values.
- Rendered evidence caught the raw `dataRoot`/`port` labels; fixed and
  re-captured in the same candidate.

## Merge/quality assessment

- Scope: `business/*` only; no Base source or migration touched; no new
  dependency; no manual foundation-lock edit.
- Diff is additive/behavioral and reverts cleanly.
- Verdict: **approved with documented gaps**; maintainer visual/functional
  acceptance still open per `humanGates`.
