# Review: 2026-12-15-ops-v0241-graphstage-fit

Independent findings-first L2 review by a dedicated read-only reviewer subagent (`ses_d88acded9ffeblCB4mKyGfZvrJ`) on branch `codex/ops-v0241-graphstage-fit` against task acceptance A1–A5, official Foundation v0.24.1 consumption, and workaround removal. `opsinit` in-flight work was parked outside the diff and not reviewed as product code.

## Findings & Resolutions

### P0

- None.

### P1

1. **`review.md` missing while linked from manifest/commands/task doc.** Resolved by recording this review artifact; task/evidence closeout checks run after write. A5 remains conditional only on maintainer acceptance/manifest status.

### P2 (resolved before commit)

2. **`.business-overlay-report.json` stale SHA-256 for 3 files edited after rebuild** (`TASK_INDEX.md`, `PROJECT_INHERITANCE.md`, new task packet). Resolved before commit by rerunning `npm run rebuild:from-base -- --target .tmp/clean-base-overlay` and reapplying the overlay artifacts after all docs/evidence edits; final report SHA-256 matches the committed tree. `check:shared-drift` / `check:business-overlay` rerun on final tree.
3. **`waitForCanvasSettled` could return on a single transient in-bounds sample before the fit animation settled.** Resolved: poll now requires handles inside once, waits 220 ms (> 160 ms fit animation), then requires handles still inside; drag/edge interactions run only after stable samples. Targeted drag test rerun on final code.
4. **Nit — task packet Expected Files omitted `layout/index.css` and runtime business i18n files.** Resolved: task doc Modify list updated to include `frontend/src/core/layout/index.css` and five `frontend/src/i18n/resources/business/*.ts` files.
5. **Nit — error screenshot byte-identical to prior day.** Expected deterministic error-state rendering with refreshed timestamp; no action.

## Verified Positives

- Official `pantheon-base-v0.24.1` assets verified: lock `baseCommit` `6c73800a36b45eae245bb7ed85d2cc8eed0b2aef`, bundle SHA-256 `f30862c5…b292476`, `repo.tar` `7872bf94…cd1b68`; tag resolves to merge commit; `VERSION` and `docs/PROJECT_INHERITANCE.md` marker updated.
- `GraphStage.tsx` and `core/layout/index.css` are byte-identical to official v0.24.1 release snapshot; shared drift 909 compared / 899 identical / 10 allowlisted drift; overlay 54 paths passes; overlay tests 61/61.
- Workaround removed: no `key={templateGraphLayoutKey}` on GraphStage; `templateGraphResetKey` only resets error boundary after failure; no edge-set remount references remain.
- Playwright retains drag-connect, delete via Popconfirm + keyboard Delete + focused edge Enter/Delete, cycle block with zero PUT, duplicate/empty step code location/blocking, keyboard node/Inspector selection, palette click/drag add, and save read-back.
- 15 refreshed screenshots present with correct dimensions (1440/1280/390 light+dark, 720×450 200%-equivalent); no credential leakage; backend/API/permission/menu/DB untouched.
- i18n runtime resources preserve all 2860 keys per locale with 0 missing/added/changed values (only generated key ordering changed).

## Verdict on Acceptance Criteria

- **A1 — PASS:** official v0.24.1 lock/asset/VERSION/marker/rebuild verified; shared drift and overlay pass; report hashes regenerated on final tree.
- **A2 — PASS:** GraphStage remount workaround removed; error boundary reset key retained; Base `'5%'` padding + layout auto-fit consumed unchanged.
- **A3 — PASS:** Playwright no longer clicks zoom-out; stable handles-in-canvas polling precedes drag-connect/delete/cycle/save round-trip.
- **A4 — PASS:** type-check/lint/unit (76/532)/build, deploy API 5/5, deploy pages 19/19, template experience 10/10 recorded; build prebuild gates pass.
- **A5 — PASS with maintainer acceptance pending:** refreshed visual evidence, independent review, no credential leakage; manifest remains `in-progress` for Touchpoint 尾.

## Verdict

Approved with documented P2 follow-up (maintainer final visual/functional acceptance pending); no open P0/P1/P2 code defects.

## Machine Readable

```json
{
  "taskId": "2026-12-15-ops-v0241-graphstage-fit",
  "reviewer": "independent read-only general subagent (ses_d88acded9ffeblCB4mKyGfZvrJ)",
  "verdict": "approved with documented P2 follow-up",
  "scope": "Consume official pantheon-base-v0.24.1, remove GraphStage remount workaround, harden Playwright fit settling, refresh visual evidence.",
  "findings": [
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "Review artifact recorded and task/evidence closeout executed"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Overlay report hashes regenerated; Playwright settler requires stable handles; task expected files aligned"
    },
    {
      "severity": "P2",
      "status": "accepted-nit",
      "summary": "Deterministic error screenshot byte-identical with refreshed timestamp"
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-15-ops-v0241-graphstage-fit/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-12-15-ops-v0241-graphstage-fit.task.md",
    "evidence": ".harness/evidence/2026-12-15-ops-v0241-graphstage-fit/commands.json",
    "reviewFile": ".harness/evidence/2026-12-15-ops-v0241-graphstage-fit/review.md",
    "changeRef": "none",
    "planRefs": [
      "docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md",
      "docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md"
    ]
  }
}
```
