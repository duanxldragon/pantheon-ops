# Ops WIP Integration Summary

Date: 2026-12-16
Repository: `pantheon-ops`
Task: `2026-12-16-ops-wip-opsinit-and-design-system`
Branch: `feat/ops-wip-opsinit-design-system` (base `main` `16e676f35a8fb3cb9c7e9b210023679a5efa4579`)

## Integrated WIP

- **opsinit frontend module (Operations Workbench)**:
  - Added `i18nNamespaces: ['business.opsinit']`, declared unique page permission `business:opsinit:workbench:view` (to avoid duplicate `pagePerm` keys in the IAM role permission tree), and set it on the `/ops/workbench` route/menu/workspace while workbench entries and failed-task reads still authorize on existing `business:deploy:task:view` and detail navigation on `business:deploy:task:detail`.
  - Replaced the failed-task Arco `Tag color="red"` with shared Base `Status` (`status="error"`, `size="small"`) and migrated `ops-workbench.css` from legacy panel/brand/radius/font variables to current design-system tokens (`--p-space-*`, `--p-radius-*`, `--p-font-*`, `--ds-border-*`, `--ds-surface-*`, `--ds-action-*`, `--ds-text-*`).
  - Preserved existing `api.ts`, all five `locales/*.json` files (21 keys each), permission-gated entries and failed-task deep link `/business/deploy/task/:id`.
  - Registered `OpsInitModule` and `'business/opsinit/OpsWorkbench'` in `business-overlay.json` (`frontendModules` / `components`) so `rebuild:from-base` regenerates the overlay module, component registry and backend menu component whitelist; the checked-in registries match a clean rebuild byte-for-byte.
  - Gated failed-task row navigation on `business:deploy:task:detail`: users with view-only permission see read-only rows instead of a dead-end detail navigation.
  - Added `frontend/tests/unit/business/opsinit/ops-workbench.test.tsx`: verifies deploy-permission gating (no API call without permission), authorized entries filtering, failed-task rendering with shared Status and task navigation, and read-only rows without detail permission.
- **Backend opsinit menu/i18n seed module**:
  - Added `backend/modules/business/opsinit/module.go` with menu seed `/ops/workbench` (`routeName: ops-workbench`, `titleKey: business.opsinit.workbench.title`, `component: business/opsinit/OpsWorkbench`, `pagePerm: business:deploy:task:view`, `module: business.opsinit`), zh-CN/en-US menu/page i18n seeds, and idempotent platform-admin binding scoped to `tenant.PlatformGlobalTenantID` through `rbacbind.EnsureRoleMenu` / `rbacbind.EnsureRolePermission`.
  - Registered the seed module in `opsinit.Init` through `contracts.RegisterBackendModules`; added `business/opsinit/OpsWorkbench` to the backend menu component whitelist.
  - Added `backend/modules/business/opsinit/module_test.go` covering double-seed idempotency, tenant-scoped admin bindings (including a decoy tenant `admin` role that must not be selected) and i18n seed count with real tenant-composite-key DDL.
- **Generated business i18n fallbacks**:
  - Rebuilt `frontend/src/i18n/resources/business/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.ts` from all module `locales/*.json`; each locale now includes the 21 opsinit keys (2881 keys per locale) without hand-copying Base shared files.
- **docs/design-system WIP preserved**:
  - Preserved all 51 files (48 baseline PNGs + `baseline-manifest.json` + 2 Markdown docs): 49 files are byte-identical to `.tmp/backup-pre-v0250/docs-design-system`; only the two Markdown frontmatter blocks were adjusted (`doc_type: Assessment`, added `linked_contracts: docs/PROJECT_INHERITANCE.md`) to satisfy Ops frontmatter rules.
  - Declared `docs/design-system/audit/OPS_UI_INVENTORY.md` and `docs/design-system/evidence/baseline` in `business-overlay.json` `repositoryOverlayPaths`, and refreshed `.business-overlay-report.json` from a clean `rebuild:from-base` (5322 owned files, 0 hash mismatches vs working tree).
  - Baseline verification: 48/48 shots present and non-empty, 48 unique page/mode/width combinations, 0 `overflowX`, 0 console errors.
- **Bookkeeping**:
  - Completed pre-existing `commands.json` evidence metadata for Phase 7/8 (`knownGaps: []`, `linkage`) and normalized their review machine-readable `verdict` to the valid `approved with documented P2 follow-up` enum (prose and evidence unchanged) so `check:harness-evidence` and `check:harness-review --strict` pass.
  - Added Ops task packet/evidence and refreshed `.harness/STATUS.md`, `.harness/TASK_INDEX.md`, `.business-overlay-report.json` after independent review closure.
- **Independent review follow-up (changes requested -> resolved)**:
  - P1: `business-overlay.json` now declares `OpsInitModule` in `frontendModules` and `business/opsinit/OpsWorkbench` in `components`; clean rebuild regenerates matching registry files and report includes all new docs/opsinit paths.
  - P1: opsinit admin seed now uses `tenant.PlatformGlobalTenantID` and `rbacbind` tenant-scoped join-table helpers; test DDL uses composite tenant keys and asserts tenant isolation.
  - P2/P3: historical review verdicts normalized, harness gates recorded, final bookkeeping refreshed after review, and failed-task detail navigation gated on `business:deploy:task:detail` with read-only fallback.
- **CI Smoke Sanity follow-up (system menu ordering)**:
  - PR #276 CI `Smoke Sanity` first failed in `tests/smoke/system/system-iam.spec.ts` because the new top-level `/ops/workbench` menu with `Sort: 1` shifted the paged `/system/access` row off page 1 of the IAM menu table; then the rerun failed in `system-form-state-matrix.spec.ts` because reusing `business:deploy:task:view` as `pagePerm` created duplicate React keys in the role page-permission tree. Fixed the seed `Sort` to `100` (appends after existing top-level menus) and introduced the unique page permission `business:opsinit:workbench:view` declared in `OpsInitModule.permissions` (269 total permissions), while keeping workbench data actions on existing deploy permissions. Re-ran opsinit/menu real-MySQL tests, full CGO `go test -race ./...`, frontend type-check/lint/build and menu/i18n contracts; pushed follow-up commit to rerun CI.

## Verification Results

| Gate | Result |
|---|---|
| Frontend `check:menu-contract` | PASS — 60 menus / 59 routes / 269 permissions / 56 component keys |
| Frontend `check:i18n-hardcode` / `check:i18n-generated-scope` | PASS — 425 files / generated scope ok |
| Frontend `check:ui-contract` / `check:shell-visual-contract` / `check:import-path-case` | PASS — 0 findings / passed / 491 source files |
| Frontend `type-check` / `lint` | PASS |
| Frontend `npm run build` (all prebuild checks + `tsc -b` + Vite) | PASS — exit 0; final build 28.84s after permission/CI follow-ups |
| Frontend `npm run test:unit` (VITEST_MAX_WORKERS=4) | PASS — 78 files / 538 tests (includes 3 new OpsWorkbench tests) |
| Backend `go test ./modules/business/opsinit/...` (real local MySQL, `PANTHEON_TEST_DSN_REQUIRED=true`) | PASS — 1.462s on final tree after unique page permission fix |
| Backend `go test ./modules/system/iam/menu/...` (real local MySQL) | PASS — 3.725s on final tree |
| Backend full CGO/race `go test -race ./...` | PASS — exit 0 on final tree (including opsinit and iam/menu) |
| `npm run rebuild:from-base -- --target .tmp/wip-overlay-check` | PASS — 5322 owned files; generated registries/fallbacks match checked-in files byte-for-byte; 0 report hash mismatches |
| `npm run check:business-foundation` (boundaries, overlay, UI contract, overlay 61/61, UI contract tests 3/3) | PASS |
| `npm run check:shared-drift` | PASS — 955/945/10/459/36 |
| `npm run check:inheritance-contract` | PASS — 0 findings / 0 warnings |
| `npm run check:docs-frontmatter` | PASS — 598 docs |
| `npm run check:structure` | PASS — 0 findings across 6963 tracked files (staged tree including review.md) |
| `npm run check:encoding` | PASS — 0 findings across 5707 files |
| `npm run check:ui-tokens` | PASS — 0 errors / 18 advisory warnings |
| `npm run check:ui-quality-gate` | PASS — strict 0 findings |
| `npm run check:method-consumption` | PASS — 1.5.0, 7 policies |
| `npm run check:task-packet` / `check:harness-evidence` / `check:harness-review --strict` / `check:harness-encoding` / `check:generated-modules` | PASS — 0 failures |
| docs/design-system preservation | PASS — 51 files preserved, 49 identical / 2 metadata edits, 48/48 PNG + manifest valid |

## Boundary and Evidence Notes

- No pantheon-base shared source edits, no Foundation Release/lock change (`pantheon-base-v0.25.0` / `58caed654bd2c04b24809152a88f8cb75c333b96`), no database migrations, API endpoint changes or dependency additions.
- New page permission `business:opsinit:workbench:view` is declared once by `OpsInitModule` and seeded/admin-bound by the opsinit backend menu module; existing `business:deploy:task:view` / `business:deploy:task:detail` remain the workbench data-action permissions and are not redeclared.
- Generated business fallback locale files were regenerated from module locale JSON using the same logic as `rebuild-from-base.mjs generateBusinessFallbacks`.
- Preserved Phase 7 live rendered evidence and the Ops baseline 48-shot set; the WIP opsinit page is covered by contract checks, build and component unit tests rather than a new live browser capture.
- Independent read-only re-review verdict: **approved** (`ses_d81dc66ceffe0BJNQepez34hrQ`), recorded in `.harness/evidence/2026-12-16-ops-wip-opsinit-and-design-system/review.md`.
- Non-blocking documented nit: loading/error/retry/empty states use shared Base primitives and are not all individually unit-tested; accepted by reviewer.
