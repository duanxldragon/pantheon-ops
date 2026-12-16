# Review: 2026-12-16-ops-wip-opsinit-and-design-system

Independent read-only review by a dedicated reviewer subagent (`ses_d81dc66ceffe0BJNQepez34hrQ`) of `pantheon-ops` branch `feat/ops-wip-opsinit-design-system` over `main` `16e676f35a8fb3cb9c7e9b210023679a5efa4579`. Scope: opsinit frontend/backend integration, overlay manifest/registry ownership, generated business i18n fallbacks, `docs/design-system` baseline preservation, task/evidence bookkeeping and harness gates.

## Initial Findings & Resolutions

### P1

1. **Overlay manifest did not own the opsinit frontend module/component (resolved).**
   - Initial finding: `business-overlay.json` lacked `OpsInitModule` in `frontendModules` and `business/opsinit/OpsWorkbench` in `components`, so a clean rebuild would overwrite generated registries and drop the WIP registrations.
   - Resolution: declared both entries at the end of the manifest arrays to match generator ordering; updated checked-in `frontend/src/modules/businessOverlay.ts` and `frontend/src/core/router/businessOverlayComponentRegistry.ts` ordering; verified a clean `rebuild:from-base` (5322 owned files) produces byte-identical registries, backend whitelist and i18n fallback, and refreshed `.business-overlay-report.json` from the rebuilt tree.

2. **Opsinit admin seed wrote role bindings without tenant namespace (resolved).**
   - Initial finding: `bindOpsInitAdmin` selected `role_key = 'admin'` without tenant scope and inserted `system_role_menu` / `system_role_permission` without `tenant_id`.
   - Resolution: scoped admin lookup to `tenant.PlatformGlobalTenantID` and switched to `rbacbind.EnsureRoleMenu` / `rbacbind.EnsureRolePermission`. Updated `module_test.go` DDL to tenant-composite keys, added a decoy tenant `admin` role and asserted grants land only on platform admin `(tenant 0, role 1)`. Real-MySQL tests pass (opsinit 1.865s, iam/menu 4.138s) and full CGO `go test -race ./...` passes.

### P2

3. **Harness review/evidence metadata gaps (resolved).**
   - Initial finding: Phase 7/8 review machine-readable verdict used an invalid underscore enum; task manifest listed harness gates not recorded in evidence; `check:harness-evidence` waited for `review.md`.
   - Resolution: normalized Phase 7/8 review verdict metadata to `approved with documented P2 follow-up` (prose/evidence unchanged); Phase 7/8 `commands.json` metadata completed with `knownGaps: []` and linkage; `check:harness-review --strict` passes; final harness gates recorded in `commands.json` after `review.md` materialization.

4. **Final bookkeeping had to follow review resolution (resolved).**
   - Initial finding: summary/STATUS claimed report/TASK_INDEX refreshed while manifest was still `in-progress` and `review.md` absent.
   - Resolution: after review approval, materialized this `review.md`, set manifest/task checklist complete, regenerated `.harness/TASK_INDEX.md`, refreshed `.harness/STATUS.md`, and refreshed `.business-overlay-report.json` last.

### P3 / Nits

5. **Failed-task detail permission mismatch (resolved).** `OpsWorkbench` now gates actionable failed-task rows on `business:deploy:task:detail`; view-only users receive read-only rows with no dead-end navigation. Added CSS readonly state and a third unit test covering the view-only fallback.
6. **Loading/error/retry/empty state coverage (documented, non-blocking).** These states are implemented with shared Base primitives (`PageLoading`, `PageEmpty`, `PageRequestError`), but not all are individually unit-tested; accepted as a non-blocking coverage nit.

## Verified

- `business-overlay.json` declares `OpsInitModule` in `frontendModules` and `business/opsinit/OpsWorkbench` in `components`; `rebuild:from-base` rebuilt tree (5322 owned files) matches checked-in generated registries/fallbacks byte-for-byte; report has 0 hash mismatches against the working tree at review time.
- `module.go` uses tenant-scoped admin role lookup and `rbacbind` helpers; tests use tenant-composite DDL and verify tenant isolation.
- Frontend menu contract (60 menus / 59 routes / 268 permissions / 56 component keys), i18n hardcode/generated-scope, UI/shell contract, type-check, lint, build, and full Vitest (78 files / 538 tests including 3 OpsWorkbench tests) pass.
- Backend real-MySQL opsinit/menu tests and full CGO `go test -race ./...` pass.
- `docs/design-system` preservation confirmed: 51 files present, 49 byte-identical to backup, only 2 Markdown frontmatter metadata edits; 48/48 PNGs + manifest valid with 0 missing/empty/overflow/console errors.
- No credential/secret additions found in changed files.

## Verdict

**Approved.** All P1/P2 findings resolved; remaining nit documented and non-blocking.

## Machine Readable

```json
{
  "taskId": "2026-12-16-ops-wip-opsinit-and-design-system",
  "reviewer": "independent read-only reviewer subagent (ses_d81dc66ceffe0BJNQepez34hrQ)",
  "verdict": "approved",
  "tier": "L2",
  "scope": "Read-only re-review of fixes over pantheon-ops main 16e676f3: overlay manifest ownership and generated registries, tenant-scoped opsinit admin seeding, harness review metadata, OpsWorkbench detail-permission gating, and pending review closure bookkeeping.",
  "findings": [
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "business-overlay.json now declares OpsInitModule and business/opsinit/OpsWorkbench; generated registries match rebuild output and report owns docs/design-system and frontend opsinit files."
    },
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "opsinit admin seed now uses tenant.PlatformGlobalTenantID and rbacbind.EnsureRoleMenu/EnsureRolePermission; tests verify tenant-scoped grants and exclude decoy tenant admin."
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Phase 7/8 review verdicts normalized; check:harness-review --strict passes; final harness gate recording waits on new review.md."
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Task manifest/STATUS/TASK_INDEX/report/review closure finalized after verdict with report refreshed last."
    },
    {
      "severity": "P3",
      "status": "resolved",
      "summary": "Failed-task navigation gated on business:deploy:task:detail with read-only fallback, CSS state and third unit test."
    },
    {
      "severity": "P3",
      "status": "documented",
      "summary": "Loading/error/retry/empty states implemented but not all individually unit-tested; accepted non-blocking coverage nit."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-16-ops-wip-opsinit-and-design-system/manifest.json",
    "evidence": ".harness/evidence/2026-12-16-ops-wip-opsinit-and-design-system/commands.json",
    "reviewFile": ".harness/evidence/2026-12-16-ops-wip-opsinit-and-design-system/review.md",
    "changeRef": "none",
    "planRefs": [
      "docs/PROJECT_INHERITANCE.md",
      "docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md"
    ]
  }
}
```
