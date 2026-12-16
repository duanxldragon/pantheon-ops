# Task Packet: 2026-12-16-ops-wip-opsinit-and-design-system

Integrate Ops WIP: opsinit workbench module, overlay registry and Ops design-system baseline evidence.

## Goal

Integrate the remaining uncommitted pantheon-ops WIP without losing user work: register and seed the opsinit Operations Workbench frontend/backend module across menu, i18n and component contracts; commit the overlay registry wiring; preserve Ops UI inventory and 48-shot baseline evidence with valid documentation metadata; refresh overlay/harness bookkeeping and pass all Ops gates.

## Primary Layer

business/*

## Dependency Layers

- `business/*`: Ops business modules, overlay registration, menu/i18n seeds and Ops design-system baseline evidence.
- `platform`: locked `pantheon-base-v0.25.0` Base UI primitives (`Status`, `PageContainer`, `PageRequestError`) and menu contract conventions.

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Owner Layer: business/*
- Coverage Dimensions:
  - behaviour
  - maintainability
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`
- `business-overlay.json`
- `foundation-release.lock.json`

## Scope

### In

- Register the opsinit frontend module (Operations Workbench) with menu/i18n/route/component contracts and permission-gated entries.
- Add the backend opsinit menu/i18n seed module, admin bindings, component whitelist entry and idempotent seed tests.
- Regenerate Ops business i18n fallbacks for all five locales from module locale JSON.
- Preserve and declare the Ops UI inventory and 48-shot baseline evidence under `docs/design-system`.
- Refresh `STATUS`/`TASK_INDEX`/`.business-overlay-report.json`, task packet, verification evidence and independent review.

### Out

- Changes to pantheon-base shared product source, new Foundation Release or lock updates.
- Replacing `AppDrawer` deep-link contracts with inline master-detail layouts.
- Removing or rewriting historical Phase 7/8 evidence or Ops baseline screenshots.
- Changing database migrations, API endpoints or deploy task contracts beyond menu/i18n seed registration.

## Expected Files

### Create

- `backend/modules/business/opsinit/module.go`
- `backend/modules/business/opsinit/module_test.go`
- `frontend/tests/unit/business/opsinit/ops-workbench.test.tsx`
- `.harness/tasks/2026-12-16-ops-wip-opsinit-and-design-system/manifest.json`
- `docs/harness/tasks/2026-12-16-ops-wip-opsinit-and-design-system.task.md`
- `.harness/evidence/2026-12-16-ops-wip-opsinit-and-design-system/summary.md`
- `.harness/evidence/2026-12-16-ops-wip-opsinit-and-design-system/commands.json`
- `.harness/evidence/2026-12-16-ops-wip-opsinit-and-design-system/review.md`

### Modify

- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/system/iam/menu/business_overlay_component_registry.go`
- `frontend/src/modules/business/opsinit/index.ts`
- `frontend/src/modules/business/opsinit/OpsWorkbench.tsx`
- `frontend/src/modules/business/opsinit/ops-workbench.css`
- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `frontend/src/modules/businessOverlay.ts`
- `frontend/src/i18n/resources/business/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.ts`
- `docs/design-system/audit/OPS_UI_INVENTORY.md`
- `docs/design-system/evidence/baseline/README.md`
- `business-overlay.json`
- `.business-overlay-report.json`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `.harness/evidence/2026-12-16-ops-design-system-phase7/{commands.json,review.md}`
- `.harness/evidence/2026-12-16-ops-design-system-phase8/{commands.json,review.md}`

### Do Not Touch

- `backend/modules/system/i18n/builtin_locale_resources.json`
- `foundation-release.lock.json`
- `frontend/src/modules/system/**`
- `backend/pkg/**`

## Implementation Notes

- Existing WIP content is preserved; only contract-required metadata and shared-primitive alignment are added.
- `business:deploy:task:view` is already declared globally by the deploy module, so opsinit reuses it without duplicate permission declarations.
- Generated `frontend/src/i18n/resources/business/*.ts` files are rebuilt from module `locales/*.json` rather than hand-copied from Base.
- `docs/design-system` baseline PNGs and `baseline-manifest.json` are kept byte-for-byte.

## Verification Plan

- Frontend: `check:menu-contract`, `check:i18n-hardcode`, `check:i18n-generated-scope`, `check:ui-contract`, `check:shell-visual-contract`, `check:import-path-case`, `type-check`, `lint`, `test:unit`, `build`.
- Backend: `go test ./modules/business/opsinit/... ./modules/system/iam/menu/...` (plus final CGO `-race`).
- Ops contracts: `check:shared-drift`, `check:business-overlay`, `test:business-overlay`, `check:inheritance-contract`.
- Docs/harness: `check:docs-frontmatter`, `check:structure`, `check:encoding`, `check:ui-tokens`, `check:task-packet`, `check:harness-evidence`, `check:harness-review`.

### Acceptance Criteria

- A1 opsinit frontend module is fully wired with route/menu/component/namespace/permission contracts and shared Base primitives.
- A2 Backend opsinit menu/i18n seed module registers via `contracts.RegisterBackendModules`, seeds idempotently, binds admin permission and matches frontend in menu contract.
- A3 All five generated business fallback locale files include opsinit keys and i18n checks pass.
- A4 `docs/design-system` inventory and all 48 baseline PNGs plus manifest are preserved, metadata valid, and declared in overlay manifest/report.
- A5 Frontend/backend/overlay/docs/harness gates pass, independent read-only review recorded and `git status` has no WIP leftovers.

## Linkage

- Task ID: 2026-12-16-ops-wip-opsinit-and-design-system
- Task Manifest: `.harness/tasks/2026-12-16-ops-wip-opsinit-and-design-system/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `docs/PROJECT_INHERITANCE.md`, `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`
- Evidence Directory: `.harness/evidence/2026-12-16-ops-wip-opsinit-and-design-system/`
- Review File: `.harness/evidence/2026-12-16-ops-wip-opsinit-and-design-system/review.md`

## Evidence Required

- Contract/frontend/backend/overlay gate results in `commands.json` and `summary.md`.
- Preservation check for `docs/design-system` 48 baseline PNGs + manifest + inventory.
- Independent read-only review.

## Human Gates

- Maintainer instruction: process uncommitted Ops WIP (opsinit/, overlay registry changes, docs/design-system/) and ensure pantheon-ops has no omissions.

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX/overlay report refreshed
