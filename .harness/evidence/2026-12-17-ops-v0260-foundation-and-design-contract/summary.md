# Consume pantheon-base-v0.26.0 & Ops Shared Design Contract Gates

Date: 2026-12-17
Repository: `pantheon-ops`
Task: `2026-12-17-ops-v0260-foundation-and-design-contract`
Branch: `feat/ops-v0260-foundation-and-design-contract` (base main `e4ad51e1`, previous lock v0.25.0)

## Release Binding

- Version: `pantheon-base-v0.26.0` (lock synced by `npm run fetch:base-release -- --release pantheon-base-v0.26.0`)
- Base commit: `0845e088589d51a555055302480b9f8f1e220be8`; tag object `821bc6f09afcac8b5fadcaebf3d75dbc9ea6e044`
- Assets (GitHub Release `https://github.com/duanxldragon/pantheon-base/releases/tag/pantheon-base-v0.26.0`):
  - bundle `foundation-release-pantheon-base-v0.26.0.tgz` size 49,654,514 / SHA-256 `df6c407ca901dc7ef7c809ab1823f2d8031daaefe8a01996649a2d4fcdcbfca8` (+ sidecar)
  - `repo.tar` size 82,339,840 / SHA-256 `560b24bbd142be377e9a64a1db4ad6ecd97bf2269516768e3b754733ec2466d2` (+ sidecar)
- Base verification: governance PR #576 merged as `0845e088`; Release Gate run `49838823273` succeeded; Full Smoke run `49838823339` succeeded; SonarCloud main analysis `dde4e16a-d377-4781-b440-4ca7f049b0c7` on revision `0845e088589d51a555055302480b9f8f1e220be8` reports Quality Gate `OK` / unresolved issues `0`.

## Consumed Changes

- `VERSION` is now `0.26.0`; `foundation-release.lock.json` pins v0.26.0 and Base commit `0845e088...` with official asset checksums.
- Aligned `frontend/.prettierignore` with Base v0.26.0 so generated `src/core/theme/tokens/tokens.generated.css` is excluded from lint-staged Prettier formatting; regenerated the CSS from TypeScript token source (`npm run tokens:generate`) so `npm run tokens:check` passes on committed content.
- Shared Base design assets synced from verified official snapshot: `frontend/src/core/theme/{index.ts,utilities.css,tokens/**}` (including `semantic/semanticMode.ts` shared layout), strict `frontend/scripts/{check-design-tokens,check-frontend-architecture,check-contrast,generate-design-tokens}.mjs`, `frontend/config/design-token-baseline.json`, `frontend/src/index.css` canonical import order, `frontend/package.json` prebuild/scripts, `scripts/harness/check-structure-contract.mjs` and `graph-stage.css` canonical `--ds-graph-*` default variables.
- Legacy `frontend/src/design-system/**` removed from Ops; no active Ops source/scripts/config/tests reference the old path.
- Ops-specific allowed-drift overlay hooks preserved/merged via clean overlay rebuild (`business.go` overlay init, component registry keys, frontend component/router registry hooks, `frontend/package.json` business smoke scripts, `cleanup-generated-modules` overlay preservation, smoke README business index).

## Ops Business Token Migration

- Migrated legacy token aliases and literal colors in 12 Ops business files (450 replacements, zero remaining legacy/undefined/hardcoded findings beyond the shared Base baseline):
  - `frontend/src/modules/business/cmdb/cmdb.css`
  - `frontend/src/modules/business/deploy/deploy.css`
  - `frontend/src/modules/business/deploy/template/deploy-template-workbench.css`
  - `frontend/src/modules/business/filedist/filedist.css`
  - `frontend/src/modules/business/k8s/service/service-editor.css`
  - `frontend/src/modules/business/k8s/sync/K8sSyncCenter.tsx` (12 literal rgb fallbacks/legacy token names → canonical `--ds-*` semantic CSS variables; no-stylesheet fallback uses typed concrete values from `primitiveTokens` so ECharts canvas colors stay valid)
  - `frontend/src/modules/business/observability/AlertCenterPanels.tsx`, `TraceWaterfall.tsx`, `log-explorer.css`
  - `frontend/src/modules/business/shared/{operational-log.css,ops-shared.css,secret-text-area.css}`
- Mapping preserves values: 76 alias-map legacy tokens to canonical `--ds-*`/`--p-*`; fine-tuned spacing to equivalent `calc(var(--p-space-*) ...)` or 18px heading; `--danger-border` expanded to index.css-equivalent `color-mix`; `--border-subtle` (previously undefined) mapped to `none` on its 3 border declarations to keep the current no-border computed style/layout; `--graph-bg` → `--ds-surface-subtle`.

## Ops Shared Design Contract Gate

- Added `scripts/check-shared-design-contract.mjs`: validates lock/VERSION alignment, canonical design files present, `frontend/src/design-system` absent, CSS import order, no active old-path references, canonical `--ds-*`/`--p-*` declarations (and inline style/setProperty injection outside Base shared components) only under `frontend/src/core/theme`, no business-module theme/mode bypass (including `dataset.pantheonTheme`/`dataset.colorMode` and bracket access) or duplicate token/theme source, frontend prebuild runs token/architecture gates, and `business-overlay.json` never claims Base design paths. It currently passes (live 764 files scanned / 190 business files / lock v0.26.0; clean rebuilt overlay 776 files).
- Added `tests/scripts/check-shared-design-contract.test.mjs`: 4 tests (valid tree passes; legacy directory/global token/version mismatch rejected; business theme bypass/inline token injection rejected; overlay design claim/import order/prebuild gate failures rejected) — 4/4 pass.
- Updated `scripts/business-overlay/rebuild-from-base.mjs` `opsOnlyScripts` to retain `check:shared-design-contract` and `test:shared-design-contract` in clean rebuilt consumer trees, with a regression assertion in `tests/scripts/business-overlay/rebuild-from-base.test.mjs` (15/15 tests pass); clean overlay `npm run check:business-foundation` passes.
- Wired: root `package.json` `check:shared-design-contract` / `test:shared-design-contract` / `check:business-foundation`; `.github/workflows/quality.yml` Docs Governance step; `business-overlay.json` repositoryOverlayPaths for script/test; `docs/PROJECT_INHERITANCE.{md,en.md}` anchor/version and shared design contract boundary updated.

## Verification Results

- `npm run fetch:base-release -- --release pantheon-base-v0.26.0`: PASS (locked official assets/tag/manifest).
- `npm run rebuild:from-base -- --target .tmp/clean-base-overlay`: PASS (rebuilt clean Ops tree with 5336 owned files).
- `node scripts/business-overlay/check-business-overlay.mjs --root .tmp/clean-base-overlay`: PASS (54 declared paths).
- `npm run check:shared-drift -- --root .tmp/clean-base-overlay`: PASS — 959 shared files compared, 949 identical, 10 allowlisted drift, 459 business-overlay files skipped, 36 derived business migrations verified.
- `npm run check:business-overlay` / `npm run test:business-overlay`: PASS (54 declared paths / 61 tests).
- `npm run check:inheritance-contract`: PASS (0 findings, 0 warnings).
- `npm run check:shared-design-contract` / `npm run test:shared-design-contract`: PASS (live 764 files / 190 business files / lock v0.26.0; clean rebuilt overlay 776 files; 4/4 tests).
- `npm run check:business-ui-contract`: PASS (0 blocking findings across 149 files); `npm run check:ui-tokens`: PASS (0 errors, 6 advisory warnings); `npm run check:checker-wiring`: PASS (37 checkers / 36 wired / 1 exception / 0 unwired).
- Root `check:docs-frontmatter` (600 docs), `check:structure` (6976 tracked files / 0 findings), `check:encoding` (5720 files / 0 findings), `check:task-packet` pass.
- Frontend `tokens:check`: PASS; `check:design-tokens` strict: PASS; `check:frontend-architecture`: PASS (905 files / 451 TS/TSX); `check:contrast`: PASS (4 themes x Light/Dark, 36 documented advisory warnings); `check:ui-contract`: PASS (0 findings / 535 files); `type-check` & `lint`: PASS; `build` (full prebuild including strict token/architecture gates + Vite): PASS (22.10s final run); `test:unit`: 78 files / 538 tests PASS.
- Backend `go test -race ./...` with MinGW `PATH`/`CGO_ENABLED=1` and Redis test env loaded: PASS (exit 0).
- Live `npm run check:shared-drift` on final staged tree: PASS — 959 shared files compared, 949 identical, 10 allowlisted drift, 459 business-overlay files skipped, 36 derived business migrations verified.

## Preserved Work / Known Gaps

- No business API, database migration, permission, menu, i18n, audit or page behavior changes; Base shared component APIs unchanged; Ops business token migration is value-equivalent alias cleanup.
- Historical `docs/design-system/` evidence and old release notes untouched; `docs/design-system` references in `business-overlay.json` are historical evidence paths, not active product imports.
- Inherited Base exceptions remain documented: stale 2026-09-24 `theme-baseline` snapshots vs 2026-10-26 login UI and 36 status-color contrast advisory warnings (fix deadline 2027-03-31); not caused by this migration.
- Real-data UI regression screenshots/8-state/theme/viewport matrix and final cross-repo acceptance report are tracked in the follow-up PR-5 task.
