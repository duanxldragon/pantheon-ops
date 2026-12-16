# Task Packet: 2026-12-16-ops-design-system-phase7

Design System Phase 7: Ops business page remediation and live rendered evidence.

## Goal

Apply the consumed `pantheon-base-v0.25.0` Design System 1.0 primitives to `pantheon-ops` business pages (P7-01..P7-10): delegate shared `StatusBadge` and `BusinessPageHeader` to Base, replace page-local status `Tag` maps with shared `Status` primitives, adopt `DetailPage` for CMDB host detail, harmonize workbench/observability responsive behavior, and produce 48 live rendered evidence screenshots across light/dark and 1440/1280/768/390.

## Primary Layer

business/*

## Dependency Layers

`business/*`, `platform` (consumed as released Base primitives via foundation release only).

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `foundation-release.lock.json`
- `business-overlay.json`

## Scope

### In

- P7-09: delegate `StatusBadge` to Base `Status` and `BusinessPageHeader` to Base `PageHeader` while preserving legacy CSS selectors.
- P7-01: CMDB host list/detail shared status tones and Base `DetailPage` identity/summary layout.
- P7-02/P7-05/P7-06/P7-07/P7-08: replace page-local status `Tag` maps in ServiceCatalog, K8s Workload, ArgoCD Flow/Detail, Observability/Log/Trace with shared `Status` primitives.
- P7-03/P7-04/P7-06/P7-07/P7-08: responsive CSS hardening and ArgoCD Flow token/ARIA/boundary cleanup.
- P7-10: 48 live rendered screenshots (6 baseline pages × light/dark × 1440/1280/768/390) with zero horizontal overflow and zero console errors.
- Task packet, evidence summary/commands, independent read-only review, STATUS/TASK_INDEX and overlay report bookkeeping.

### Out

- Backend code, API contracts, database migrations, permissions, menus, i18n keys or audit behavior.
- Modifying `pantheon-base` shared source or hand-copying Base files into Ops.
- Changing existing WIP files (`businessOverlayComponentRegistry.ts`, `businessOverlay.ts`, `business/opsinit/`, `docs/design-system/`).
- Phase 8 final acceptance/report and Phase 6 Figma/Pencil (deferred).

## Expected Files

### Create

- `.harness/tasks/2026-12-16-ops-design-system-phase7/manifest.json`
- `docs/harness/tasks/2026-12-16-ops-design-system-phase7.task.md`
- `.harness/evidence/2026-12-16-ops-design-system-phase7/summary.md`
- `.harness/evidence/2026-12-16-ops-design-system-phase7/commands.json`
- `.harness/evidence/2026-12-16-ops-design-system-phase7/review.md`
- `.harness/evidence/2026-12-16-ops-design-system-phase7/phase7-shots-manifest.json`
- `.harness/evidence/2026-12-16-ops-design-system-phase7/screenshots/**`
- `frontend/src/modules/business/cmdb/host/statusTone.ts`
- `frontend/src/modules/business/cicd/argocd/statusTone.ts`
- `frontend/src/modules/business/shared/taskStatusTone.ts`
- `frontend/tests/unit/business/cmdb/statusTone.test.ts`

### Modify

- Shared UI delegates/CSS: `frontend/src/modules/business/shared/{StatusBadge.tsx,BusinessPageHeader.tsx,ops-shared.css}`
- Business pages: `frontend/src/modules/business/{cmdb,service,deploy,k8s,cicd,observability}/**`
- Unit test mocks for newly referenced Base exports.
- `.harness/STATUS.md`, `.harness/TASK_INDEX.md`, `.business-overlay-report.json`

### Do Not Touch

- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `frontend/src/modules/businessOverlay.ts`
- `frontend/src/modules/business/opsinit/`
- `docs/design-system/`
- `pantheon-base/**`

## Implementation Notes

- Shared `StatusBadge` keeps the legacy `.ops-status-badge` class and tone resolution API but renders Base `Status` (`.app-status`) with `data-status`.
- `BusinessPageHeader` keeps the `title/subtitle/extra/status` API and maps to Base `PageHeader` (which preserves `.page-header`, `.page-header__meta`, `.page-header__extra`).
- ArgoCD Flow keeps its Ops-owned graph implementation (per `ARGOCD_GRAPH_DECISION.md`) while moving color tokens and status chips to the shared Design System.

## Verification Plan

- `frontend npm run type-check`, `lint`, `build`, and `VITEST_MAX_WORKERS=4 npm run test:unit`.
- `npm run check:shared-drift`, `check:business-overlay`, `test:business-overlay`, `check:inheritance-contract`.
- Playwright live capture against local preview-server and Vite dev server producing 48 screenshots plus `phase7-shots-manifest.json`.

### Acceptance Criteria

- A1: shared `StatusBadge`/`BusinessPageHeader` delegate to Base and preserve legacy selectors.
- A2: target business status surfaces use shared `Status`/`StatusBadge`; remaining Arco `Tag` uses are categorical/filter only.
- A3: CMDB detail uses Base `DetailPage`; ArgoCD Flow uses design tokens/shared `Status`/accessible region.
- A4: responsive CSS + 48 live screenshots report zero horizontal overflow and zero console errors.
- A5: frontend gates and overlay/drift/inheritance gates pass; WIP remains unchanged and excluded.

## Linkage

- Task ID: 2026-12-16-ops-design-system-phase7
- Task Manifest: `.harness/tasks/2026-12-16-ops-design-system-phase7/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `docs/PROJECT_INHERITANCE.md`
- Evidence Directory: `.harness/evidence/2026-12-16-ops-design-system-phase7/`
- Review File: `.harness/evidence/2026-12-16-ops-design-system-phase7/review.md`

## Evidence Required

- 48 live screenshots + manifest summary with viewport/mode coverage, zero overflow, zero console errors.
- Frontend type-check/lint/build/unit and shared-drift/overlay/inheritance command records.
- Independent read-only review verdict.

## Human Gates

- Maintainer authorized Phase 7 start on 2026-12-16 after v0.25.0 consumption closed.
- Independent read-only reviewer must return PASS before Phase 8 starts.

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX/overlay report refreshed
