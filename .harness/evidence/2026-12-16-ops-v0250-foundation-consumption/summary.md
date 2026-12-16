# Ops Consumption of pantheon-base-v0.25.0

`pantheon-ops` consumed the official GitHub release `pantheon-base-v0.25.0` published from Base commit `58caed654bd2c04b24809152a88f8cb75c333b96`.

## Release Binding

- Version: `pantheon-base-v0.25.0`
- Base commit: `58caed654bd2c04b24809152a88f8cb75c333b96`
- Bundle: `foundation-release-pantheon-base-v0.25.0.tgz`, SHA-256 `6b25c7b577845d0cf43aa6f43201ea2219f2870dc2689718f2cf9c0e9de7fefc`
- Repo snapshot: `repo.tar`, SHA-256 `9f868bac2eaa0793e7c363d89ce5dc6f5d15c4a1a2cdb6ac8e8a29fa389a5efd`
- Base Release Gate run `49697749252` succeeded on the target commit; Foundation Release Cut run `49700218667` published four checksum-valid assets; SonarCloud main analysis revision `58caed65` (analysis `5ddabac5-8c72-45f8-81b8-d0fb1ec758d8`) reports Quality Gate `OK` with `0` unresolved issues.

## Consumed Changes

- Design System 1.0 Phase 0-5 shared foundations: `frontend/src/design-system/**` token source/generated CSS/utilities, `frontend/src/components/**` layout/component/form/feedback/data-display primitives and formatters, updated `frontend/src/index.css`, `frontend/src/assets/list-page.css`, `frontend/src/main.tsx`, `frontend/package.json` token scripts and `frontend/scripts/{check-contrast,check-design-tokens,generate-design-tokens}.mjs`, plus stabilized smoke assertions.
- Foundation release manifest shared-frontend ownership now includes `frontend/src/design-system`, `frontend/src/assets` and design-token/contrast scripts; official bundle materialization was verified through `fetch:base-release` and `rebuild:from-base`.
- `VERSION` updated to `0.25.0`; `foundation-release.lock.json` and `docs/PROJECT_INHERITANCE*.md` anchors updated to `pantheon-base-v0.25.0` / `58caed65`.
- Ops `scripts/harness/check-structure-contract.mjs` frontend layout whitelist updated to accept the inherited `frontend/src/design-system/` directory (matching Base's contract update), so Docs Governance `check:structure` passes with the consumed files.

## Verification

- `npm run fetch:base-release -- --release pantheon-base-v0.25.0` — pinned official release, four assets verified SHA-256.
- `npm run rebuild:from-base -- --target .tmp/clean-base-overlay` — rebuilt clean Ops tree (5186 declared/generated files).
- `npm run check:shared-drift -- --root .tmp/clean-base-overlay` and `npm run check:shared-drift` — 955 shared files compared, 945 identical, 10 allowlisted drift, 457 business-overlay files skipped, 36 derived business migrations verified.
- `npm run check:business-overlay` — 54 declared paths pass.
- `npm run test:business-overlay` — 61/61 pass.
- `npm run check:inheritance-contract` — 0 findings, 0 warnings.
- Frontend `npm run type-check`, `npm run lint`, `npm run build` — pass.
- Backend CGO race (`D:\msys64\mingw64\bin`, `CGO_ENABLED=1`, `go test -race ./...`) with Redis test env loaded and DB DSN unset — all packages pass.
- Frontend `VITEST_MAX_WORKERS=4 npm run test:unit` — 76 files / 532 tests pass (rerun standalone; an initial run concurrently with Go race hit 1 jsdom 5s timeout due CPU contention, and the affected test passed standalone before full rerun).
- `npm run check:docs-frontmatter` (593 docs), `check:structure` (0 findings across 6831 tracked files), `check:task-packet`, task index regeneration and `git diff --check` — pass after adding the consumption task packet and structure whitelist update. A separate `check:harness-docs` pre-existing VERSION_MANAGEMENT_GUIDE link finding remains out of scope.

## Preserved Work

Uncommitted `opsinit` changes (`frontend/src/core/router/businessOverlayComponentRegistry.ts`, `frontend/src/modules/businessOverlay.ts`, `frontend/src/modules/business/opsinit/`) and `docs/design-system/` baseline evidence are parked in git stash/backup during consumption and excluded from the consumption commit; they are restored unchanged after the PR merge as in the v0.24.2 consumption workflow.

## Bookkeeping

- `.harness/TASK_INDEX.md` regenerated after finalizing task/evidence files; `render-task-index.mjs --root . --check` passes (completed tasks are omitted from the active-row index by generator design).
- `.business-overlay-report.json` refreshed for the final tree after all edits, including new v0.25.0 task/evidence entries and updated hashes for STATUS/TASK_INDEX/PROJECT_INHERITANCE files; every reported owned-file SHA-256 matches the current working tree.
- Independent read-only review recorded at `.harness/evidence/2026-12-16-ops-v0250-foundation-consumption/review.md` (approved after bookkeeping resolutions).

## Known Gaps

- Phase 7 Ops business page remediation starts after this Foundation consumption.
- Pre-existing unrelated method-consumption receipt pin mismatch and harness review artifact issues remain out of scope if observed by repository-wide checks.
