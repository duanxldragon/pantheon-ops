# Review: 2026-12-14-ops-deploy-template-drag-canvas

Independent findings-first L2 review by a dedicated read-only reviewer subagent (`ses_d89af8b4cffeVPladKJ6sRRqjZ`) on branch `codex/ops-template-drag-canvas` against Base foundation `pantheon-base-v0.24.0` and task acceptance A1–A7. Scope: Ops `business/deploy` template workbench, GraphStage adapter, shared-drift whitespace restoration, locales, unit and Playwright coverage. Uncommitted `opsinit` work was parked outside the diff and not reviewed as product code.

## Findings & Resolutions

### P0

- None.

### P1 (resolved in-scope; one Base-owned follow-up)

1. **Duplicate/empty/whitespace `stepCode` broke node identity/error location.** Resolved: graph nodes now use index-based stable IDs (`step-{index}`) and edges use index IDs (`edge-{fromIndex}-{toIndex}`); Ops resolves selection/connection/deletion by parsed index and trimmed dependency code. Duplicate/empty/whitespace nodes stay unique/selectable and open the correct step in Inspector. Covered by adapter unit tests and new Playwright test for duplicate/empty codes and save blocking.
2. **Keyboard node/edge selection was not connected to Ops; node activation moved focus out of graph.** Resolved in Ops: canvas capture handles Enter/Space on focused React Flow nodes/edges to select nodes/open Inspector or select edges (revealing delete toolbar + target step Inspector); Inspector focus remains an explicit panel-open action. Added keyboard node selection and edge Enter/Delete Playwright assertions. Base GraphStage callback semantics remain unchanged.
3. **Required read-only fallback for GraphStage failure was missing.** Resolved: `DeployGraphBoundary` wraps the lazy GraphStage and degrades to read-only `TemplateDagCanvas` on lazy-load/render failure, resetting when layout key changes.
4. **Base GraphStage `fitView` padding clips edge handles** (`padding: 0.2` is treated as 0 px in @xyflow/react v13). Ops workaround: remount GraphStage on edge-set changes to re-fit and test/user zoom-out keeps handles reachable. This is a Base-owned GraphStage defect; documented as explicit follow-up for the next Base patch (`padding: '5%'` + fit on layout position changes). Not worked around by copying or editing Base source.

### P2 (resolved or documented)

5. **Window-level Delete/Backspace was over-broad and ran preventDefault in read-only.** Resolved: handler now ignores buttons, links, switches, popconfirm, inputs, selects and comboboxes; only deletes when editable and selected.
6. **Fragile edge ID parsing/raw code comparison.** Resolved by index-based edge IDs and trimmed code matching with `parseDeployGraphEdgeIndexes`.
7. **Selection inconsistency / edge Inspector details.** Resolved: edge selection opens the target step inspector (conditions/failure policy/dependencies visible); pane click clears step selection/edge selection when relevant; node selection clears edge selection.
8. **Palette package step lacked default package binding.** Resolved: palette-created package steps inherit the template/default package ID; palette click-add is covered by Playwright.
9. **Test brittleness / coverage gaps / evidence files.** Resolved: adapter tests cover unique IDs and parse helpers; Playwright now covers palette click/drag add, keyboard node/edge selection, button/keyboard edge deletion, duplicate/empty code location/blocking, cycle block/removal, and multi-viewport light/dark/200%-equivalent screenshots. 15 browser screenshots copied to `browser/`. Remaining 200% is 720×450 CSS viewport equivalence (not browser CSS zoom); reduced-motion verifies theme attributes/screenshots while Base React Flow transitions are Base-owned — documented gaps.

### Nits

- Duplicate `formatDagIssue` removed; Ops now reuses `formatDeployDagIssue`.
- Task doc expected files aligned to actual adapter `.tsx` and existing `template-experience.spec.ts`.
- Lazy GraphStage import intentionally uses the shared component path to preserve route-level code splitting; public barrel still exports GraphStage/layout/types for general consumers.

## Verified Positives

- All new keys exist in 5 module locales and 5 runtime business resource files; `audit:i18n-locales` reports 5818 keys with 0 missing/extra/empty.
- `frontend/src/core/layout/index.css` restoration is byte-identical to Base v0.24.0 snapshot (`SHA256 FE74D2D8…`) and whitespace-normalized identical to prior Ops HEAD; no semantic CSS change.
- Boundary/A7: `check:shared-drift` 909 compared / 899 identical / 10 allowlisted drift; `test:business-overlay` 61/61; `check:business-overlay` 54 paths; no Base graph/backend changes or Base source copies.
- Final verification: type-check/lint/audit/build pass; full unit 532/532 (with local `VITEST_MAX_WORKERS=4`); template experience 10/10; deploy API 5/5; deploy pages/credentials 19/19.
- `verify:slice --infra local` static/frontend/backend-build stages passed; local Docker unavailable and shared verifier stdout/argument quirks plus one unrelated platform pagination cold-start timeout kept the all-in-one command from green; equivalent commands were run independently and no shared script edits were committed.

## Verdict

Approved with documented Base-owned follow-ups (GraphStage fitView padding/auto-fit and reduced-motion/actual browser zoom coverage); manifest remains `in-progress` pending maintainer visual/functional acceptance (Touchpoint 尾). No open P0/P1 in the Ops diff.

## Machine Readable

```json
{
  "taskId": "2026-12-14-ops-deploy-template-drag-canvas",
  "reviewer": "independent read-only general subagent (ses_d89af8b4cffeVPladKJ6sRRqjZ)",
  "verdict": "approved with documented P2 follow-up",
  "scope": "Deploy template workbench drag canvas on shared GraphStage, index-based adapter identity, keyboard selection/deletion, read-only fallback, locales, shared-drift whitespace restoration, and unit/Playwright evidence.",
  "findings": [
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "Duplicate/empty/whitespace stepCode identity and error location"
    },
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "Keyboard node/edge selection wired in Ops capture; Inspector focus kept explicit"
    },
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "GraphStage failure read-only TemplateDagCanvas fallback"
    },
    {
      "severity": "P1",
      "status": "documented-gap",
      "summary": "Base GraphStage fitView padding/auto-fit follow-up; Ops remount/zoom workaround documented"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Scoped Delete/Backspace handler, robust edge parsing, edge Inspector, package default binding, expanded tests/evidence"
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-14-ops-deploy-template-drag-canvas/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-12-14-ops-deploy-template-drag-canvas.task.md",
    "evidence": ".harness/evidence/2026-12-14-ops-deploy-template-drag-canvas/commands.json",
    "reviewFile": ".harness/evidence/2026-12-14-ops-deploy-template-drag-canvas/review.md",
    "changeRef": "none",
    "planRefs": [
      "docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md",
      "docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md"
    ]
  }
}
```
