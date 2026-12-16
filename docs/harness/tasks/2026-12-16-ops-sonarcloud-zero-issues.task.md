# Task Packet: 2026-12-16-ops-sonarcloud-zero-issues

Clear remaining pantheon-ops SonarCloud code smells to zero.

## Goal

Resolve all 11 unresolved SonarCloud issues in pantheon-ops without changing behavior: merge duplicate imports in opsinit workbench, remove nested template literals and nested ternaries via helpers, replace fixed test wait with observable layout stability, and refactor DeployTemplateList to reduce cognitive complexity, normalize useState naming and replace regex calls with replaceAll.

## Primary Layer

business/*

## Dependency Layers

- `business/*`: Ops deploy template, service catalog, opsinit workbench and business smoke test frontend files.
- `platform`: locked Base UI primitives and shared design-system tokens.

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
- `sonar-project.properties`
- `business-overlay.json`

## Scope

### In

- Merge duplicate `@duanxldragon/pantheon-base-ui` imports in `OpsWorkbench.tsx`.
- Remove nested template literals in `TemplateDagCanvas.tsx` via precomputed status/duration labels.
- Extract ServiceCatalog health/observed state tone helpers into `serviceCatalogHelpers.ts`.
- Replace fixed `waitForTimeout` in `template-experience.spec.ts` with observable canvas layout stability polling.
- Refactor `DeployTemplateList.tsx` to reduce `DeployTemplateList` cognitive complexity below 15, rename focus state setter and replace regex replace calls with `replaceAll`.

### Out

- Behavior, API, permission, menu, i18n or backend changes.
- Adding `NOSONAR` or `eslint-disable` suppressions.
- Changing SonarCloud project configuration or quality gate.

## Expected Files

### Create

- `.harness/tasks/2026-12-16-ops-sonarcloud-zero-issues/manifest.json`
- `docs/harness/tasks/2026-12-16-ops-sonarcloud-zero-issues.task.md`
- `.harness/evidence/2026-12-16-ops-sonarcloud-zero-issues/summary.md`
- `.harness/evidence/2026-12-16-ops-sonarcloud-zero-issues/commands.json`
- `.harness/evidence/2026-12-16-ops-sonarcloud-zero-issues/review.md`

### Modify

- `frontend/src/modules/business/opsinit/OpsWorkbench.tsx`
- `frontend/src/modules/business/deploy/template/TemplateDagCanvas.tsx`
- `frontend/src/modules/business/service/ServiceCatalog.tsx`
- `frontend/src/modules/business/service/serviceCatalogHelpers.ts`
- `frontend/tests/smoke/business/deploy/template-experience.spec.ts`
- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `.business-overlay-report.json`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `backend/**`
- `foundation-release.lock.json`
- `sonar-project.properties`
- `.sonarcloud.properties`

## Implementation Notes

- Use real decomposition instead of suppression comments.
- Preserve rendered markup, form field names, event handlers and permission checks in `DeployTemplateList`.
- Replace fixed smoke wait with `expect.poll` over observable canvas layout signature.

## Verification Plan

- Run frontend type-check, lint, targeted Vitest (`deploy-template-form`, `ops-workbench`) and build.
- Run business UI contract, ui-tokens, ui-quality-gate and structure/harness gates.
- Confirm PR CI SonarCloud scan reports 0 unresolved issues for `duanxldragon_pantheon-ops`.

### Acceptance Criteria

- A1 SonarCloud unresolved issues for pantheon-ops are zero (all 11 prior issues resolved by code changes, no suppressions).
- A2 Behavior preserved: type-check/lint/build and relevant unit tests pass; no backend/API/permission/menu/i18n changes.
- A3 DeployTemplateList cognitive complexity reduced below 15 via extracted presentational components without changing rendered structure or handlers.
- A4 Smoke test fixed wait replaced by observable canvas layout stability polling; prebuild contracts pass.
- A5 Task packet/evidence/review/bookkeeping updated and independent read-only review approved.

## Linkage

- Task ID: 2026-12-16-ops-sonarcloud-zero-issues
- Task Manifest: `.harness/tasks/2026-12-16-ops-sonarcloud-zero-issues/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `docs/PROJECT_INHERITANCE.md`
- Evidence Directory: `.harness/evidence/2026-12-16-ops-sonarcloud-zero-issues/`
- Review File: `.harness/evidence/2026-12-16-ops-sonarcloud-zero-issues/review.md`

## Evidence Required

- SonarCloud issue query before/after (0 issues) and CI SonarCloud scan result.
- Frontend type-check/lint/build/unit and contract results.
- Independent read-only review.

## Human Gates

- Maintainer instruction: clear all SonarCloud issues in pantheon-ops to zero.

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
- [ ] STATUS/TASK_INDEX/overlay report refreshed
