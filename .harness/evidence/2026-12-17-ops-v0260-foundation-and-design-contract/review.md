# Review: 2026-12-17-ops-v0260-foundation-and-design-contract

Independent read-only review by a dedicated reviewer subagent (`ses_d803962d6ffeaQSIhwmR5I4WtQ`) of `pantheon-ops` branch `feat/ops-v0260-foundation-and-design-contract` over `main` `e4ad51e1` (previous locked release `pantheon-base-v0.25.0`, `58caed65`).

Scope: official consumption of `pantheon-base-v0.26.0` (`0845e088589d51a555055302480b9f8f1e220be8`), removal of legacy `frontend/src/design-system`, Ops business legacy-token migration, shared design contract gate/tests/CI/overlay/docs, clean overlay rebuild/report and task evidence closure.

## Findings & Resolutions

### P0 / P1

1. **Resolved (P1) — Clean rebuilt consumer dropped new npm scripts.** Initial `scripts/business-overlay/rebuild-from-base.mjs` `opsOnlyScripts` omitted `check:shared-design-contract` / `test:shared-design-contract`, so `.tmp/clean-base-overlay/package.json` had the updated `check:business-foundation` but missed the standalone scripts. Fixed by adding both names to `opsOnlyScripts`, adding regression assertions to `tests/scripts/business-overlay/rebuild-from-base.test.mjs`, rebuilding the clean overlay and passing `npm run check:business-foundation` there. Reviewer re-check confirmed both scripts present in `.tmp/clean-base-overlay/package.json` and clean overlay gates pass.

### P2

2. **Resolved (P2) — K8sSyncCenter fallback colors must remain valid ECharts canvas colors.** Initial migration used `var(--ds-*)` fallback strings, which ECharts canvas cannot resolve in stylesheet-less environments. Fixed by importing typed `primitiveTokens` from `core/theme` and using concrete primitive hex values (`green500`, `info500`, `orange500`, `red500`, `gray400`, `blue600`) matching the previous `rgb(...)` fallback values exactly; runtime still prefers computed canonical `--ds-*` semantic variables. Reviewer confirmed values identical and TypeScript type-check passes.
3. **Resolved (P2) — Shared design gate missed Base `dataset` bypass and inline token injection.** Gate now detects `dataset.pantheonTheme` / `dataset.colorMode` (dot and bracket access), inline style object `--ds-*`/`--p-*` keys and `style.setProperty('--ds-*'|'--p-*')` injection outside Base shared components (which legitimately set panel-scoped dynamic dimensions). Regression tests expanded from 2 to 4 cases covering valid tree, legacy/global/version, theme bypass/inline injection, and overlay design claim/import-order/prebuild failure. Reviewer confirmed live and clean gate pass.
4. **Resolved (P2) — Evidence/report closure stale.** `.business-overlay-report.json` was regenerated from clean rebuild (`baseCommit=0845e088...`, 5334 owned files, 0 missing/mismatch against the final tree; root `package.json` script ordering aligned with clean rebuild output), final summary/commands/evidence updated, and report refresh/review materialized.

### P3 / Nits

5. **Resolved (P3) — Task doc file count and fallback wording.** Task doc now says 12 business files (not 11) and describes `K8sSyncCenter` concrete `primitiveTokens` fallback accurately.
6. **Resolved (P3) — Recorded gate file counts.** Evidence records live gate `764 files / 190 business files` and clean rebuilt overlay `776 files`, matching exact command output.
7. **Documented (Nit) — Localized primitive token import.** `K8sSyncCenter` imports `primitiveTokens` only for the ECharts no-stylesheet fallback; it passes current architecture/boundary gates, but a future Base primitive palette rename would require updating this single file. No action required for this task.

## Verified

- Lock/version binding: `pantheon-base-v0.26.0`, `baseCommit=0845e088589d51a555055302480b9f8f1e220be8`, `VERSION=0.26.0`, `release/0.26`; bundle SHA-256 `df6c407c...bfca8` and `repo.tar` SHA-256 `560b24bb...466d2` match lock and sidecars; Base release assets/tag untouched.
- Shared design files (`core/theme/**`, `index.css`, baseline, strict token/architecture/contrast/generate scripts, `graph-stage.css`, structure contract) match the official v0.26.0 snapshot; legacy `frontend/src/design-system` removed; no parallel Ops token/theme system.
- Ops 12 business files migrated (450 legacy alias/literal replacements); no legacy token refs, undefined refs or literal CSS colors remain in `frontend/src/modules/business`; no backend/API/migration/permission/menu/i18n diffs.
- Live and clean shared drift pass `959 shared / 949 identical / 10 allowlisted drift / 459 business-overlay skipped / 36 derived business migrations verified`; overlay 54 declared paths; overlay tests 61/61; inheritance contract 0 findings/0 warnings; structure 0 findings; encoding strict 0 findings; docs frontmatter 600 docs.
- New Ops gate: `scripts/check-shared-design-contract.mjs` + 4 tests pass; clean overlay `check:business-foundation` passes; rebuild regression tests 15/15; root/frontend `opsOnlyScripts`/prebuild align.
- No credential or secret leakage in diff, docs, evidence or logs.

## Verdict

**Approved with documented P2 follow-up** — initial P1/P2 findings are resolved and independently re-verified; the only remaining item is the non-blocking localized primitive-token coupling nit and final PR merge bookkeeping (manifest `completed`, STATUS/TASK_INDEX, live CI).

## Machine Readable

```json
{
  "taskId": "2026-12-17-ops-v0260-foundation-and-design-contract",
  "reviewer": "independent-read-only-reviewer-subagent (ses_d803962d6ffeaQSIhwmR5I4WtQ)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only",
  "baseCommit": "e4ad51e1",
  "branch": "feat/ops-v0260-foundation-and-design-contract",
  "findings": [
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "rebuild-from-base opsOnlyScripts now retains check:shared-design-contract and test:shared-design-contract; regression tests added; clean overlay check:business-foundation passes"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "K8sSyncCenter ECharts fallback uses typed primitiveTokens concrete hex values matching previous rgb fallback; runtime prefers computed canonical --ds-* variables"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "shared design contract gate detects dataset.pantheonTheme/colorMode and inline style/setProperty token injection; tests expanded to 4 cases"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": ".business-overlay-report.json regenerated from clean rebuild with baseCommit 0845e088... and 0 hash mismatches; evidence and report closure refreshed"
    },
    {
      "severity": "P3",
      "status": "resolved",
      "summary": "task doc file count fixed to 12, fallback wording aligned, recorded gate file counts matched exact output"
    },
    {
      "severity": "P3",
      "status": "documented",
      "summary": "Localized primitiveTokens import in K8sSyncCenter is a documented coupling nit; future Base palette rename would require updating this single file"
    }
  ],
  "verified": {
    "baseReleaseVersion": "pantheon-base-v0.26.0",
    "baseCommit": "0845e088589d51a555055302480b9f8f1e220be8",
    "sharedDrift": "959/949/10/459/36",
    "ownedFiles": 5334,
    "overlayPaths": 54,
    "overlayTests": 61,
    "sharedDesignContractTests": 4,
    "rebuildFromBaseTests": 15,
    "secretsFound": false,
    "unrelatedChanges": false
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-17-ops-v0260-foundation-and-design-contract/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-12-17-ops-v0260-foundation-and-design-contract.task.md",
    "evidence": ".harness/evidence/2026-12-17-ops-v0260-foundation-and-design-contract/commands.json",
    "reviewFile": ".harness/evidence/2026-12-17-ops-v0260-foundation-and-design-contract/review.md",
    "changeRef": "none",
    "planRefs": ["docs/PROJECT_INHERITANCE.md"]
  }
}
```
