# Ops Consumption of pantheon-base-v0.24.2

`pantheon-ops` consumed the official GitHub release `pantheon-base-v0.24.2` published from Base commit `3f78ec03770c509b76cfa354f3ae115dd71e7d98`.

## Release Binding

- Version: `pantheon-base-v0.24.2`
- Base commit: `3f78ec03770c509b76cfa354f3ae115dd71e7d98`
- Bundle: `foundation-release-pantheon-base-v0.24.2.tgz`, SHA-256 `8c2f402173d317f13a356b3b2eb710b1e52c285fa6dec12ea0d553faece8cfbe`
- Repo snapshot: `repo.tar`, SHA-256 `87bf1dffb28c3c1a32b19c023444696ed4f18a9a4d97b0276c2f7e8059d69b82`
- Base Release Gate run `49496826070` succeeded on the target commit; Foundation Release Cut run `49499318049` published four checksum-valid assets; SonarCloud main analysis revision `3f78ec03` reports Quality Gate `OK` with `0` unresolved issues.

## Consumed Changes

- Shared UI polish from Base PR #567/#568: brand-tinted sidebar (6%) and login brand pane (4%), inline list view settings in the action bar gated on toolbar presence, wider list search, mobile dashboard 2x2 KPI and single-row secondary actions, calmer neutral/semantic dashboard attention colors.
- SonarCloud zero-issue fixes and accessibility semantics (`<article aria-label>` node cards, `role="toolbar"` zoom controls, accessible name on `Radio.Group`), workspace trailing-slash linear normalization, and role member-count test helper split.
- Refreshed root/frontend dependency manifests and lockfiles; docs inheritance anchors updated to `pantheon-base-v0.24.2` / `3f78ec03`.

## Shared Assets Packaging Note

`frontend/src/assets/list-page.css` was changed by Base #567/#568 but is not included in the v0.24.2 release manifest's `sharedPaths.frontend`. Ops synced that file byte-for-byte from the verified official v0.24.2 clean overlay tree so the shared list styles match the release. This Base ownership/packaging omission should be corrected in a future Base patch by declaring `frontend/src/assets` in shared frontend ownership; no Ops business source was hand-edited.

## Verification

- `npm run fetch:base-release -- --release pantheon-base-v0.24.2` — pinned official release.
- `npm run rebuild:from-base -- --target .tmp/clean-base-overlay` — rebuilt clean Ops tree (5181 declared/generated files).
- `npm run check:shared-drift -- --root .tmp/clean-base-overlay` — 909 shared files compared, 899 identical, 10 allowlisted drift, 457 business-overlay files skipped, 36 derived migrations verified.
- `npm run check:business-overlay` — 54 declared paths pass.
- `npm run test:business-overlay` — 61/61 pass.
- `npm run check:inheritance-contract` — 0 findings, 0 warnings.
- Frontend `npm run type-check`, `npm run lint`, `npm run build` (all prebuild gates) — pass.
- Frontend `VITEST_MAX_WORKERS=4 npm run test:unit` — 76 files / 532 tests pass (rerun serially; an initial run concurrently with production build hit 3 jsdom timeout failures due resource contention).
- `npm run check:docs-frontmatter`, `npm run check:task-packet` — pass after task packet addition.

## Preserved Work

Uncommitted `opsinit` changes (`frontend/src/core/router/businessOverlayComponentRegistry.ts`, `frontend/src/modules/businessOverlay.ts`, `frontend/src/modules/business/opsinit/`) are parked in a git stash with a temporary backup during consumption and excluded from the consumption commit; they are restored unchanged after the PR merge.

## Known Gaps

- Base v0.24.2 release manifest omits `frontend/src/assets` from `sharedPaths.frontend`; `list-page.css` was synced from the verified official v0.24.2 tree and this ownership gap should be fixed in a later Base patch.
- Local Node v24.14.0 triggers engine warnings for updated `jsdom@31.3.0` (requires `^24.15.0`); CI uses Node 24 latest. Verification passed locally despite warnings.
- Pre-existing unrelated `check:harness-docs` link finding in `docs/VERSION_MANAGEMENT_GUIDE.md` remains out of scope.
