# Close Ops v0.26.0 retained exceptions and consume pantheon-base-v0.26.1

Date: 2026-12-17
Repository: `pantheon-ops`
Task: `2026-12-17-ops-v0261-exception-closure-and-consume`
Branch: `feat/ops-v0261-exception-closure-and-consume` over main `0d3f7755231bf4cdcf5e7d6df63ca93de3a5d2da`

## Scope Delivered

- Added missing `common.copy` translations to all five business locale resources in the generated fallback TS (`frontend/src/i18n/resources/business/*.ts`) and their tracked generator sources (`frontend/src/modules/business/v12locales/*.json`), so clean overlay rebuild reproduces the fix instead of dropping it:
  - `zh-CN`: `复制`
  - `en-US`: `Copy`
  - `fr-FR`: `Copier`
  - `ja-JP`: `コピー`
  - `ko-KR`: `복사`
- Root-caused the raw sidebar key `operations.k8s.pod.menu` seen by K8s smoke: it was not a missing main-branch route or seed. The local MySQL DB still contained a stale `system_menu` row id `349` (path `/business/k8s/pod`, module `business.k8s`, parent menu `145`) plus one `system_role_menu` link left over from unmerged branch `codex/o06-k8s-workload`; current `main` has no such route or seed. Removed only that stale local DB row and its role link; no dead route, source seed, migration or fake translation was added to the repository. Sanitized before/after query evidence: `local-db-cleanup.md`.
- Consumed official `pantheon-base-v0.26.1` through `npm run fetch:base-release -- --release pantheon-base-v0.26.1`:
  - Locked `releaseVersion=pantheon-base-v0.26.1`, `baseCommit=bb295111d4b20337fbd1b4d4376b6f95978bb8a8`, annotated tag object `cb225c293ec768419810f5799e33a26489107feb`.
  - Verified official assets: `foundation-release-pantheon-base-v0.26.1.tgz` SHA-256 `8d9184e297269bdd08ab19659f73b52f0477132ec150a353dc4eb2f7046a219a` (49,682,078 bytes), `repo.tar` SHA-256 `57445ed1f6f2f1ef459179a508b437ffcb011a71e42f741ccf58820d4b6538cb` (82,462,720 bytes), both sidecars matching.
  - Base publication facts: PR #578 merged as `bb295111...`; Release Gate run `49910510980` / Full Smoke Suite run `49910511223` succeeded; Foundation Release Cut run `49914846738` succeeded; SonarCloud main analysis `09e4f690-2971-446d-9d99-29735208a9dc` at revision `bb295111...` reports Quality Gate `OK` / unresolved `0`.
- Synced verified shared snapshot into Ops and preserved Ops overlay: 958 shared files copied from official snapshot; 10 allowlisted Ops overlay drift files kept (`business-overlay.json`); clean overlay rebuild after final files regenerated 5608 owned / 62 generated files and refreshed `.business-overlay-report.json` (baseCommit `bb295111...`; all 5608 owned-file SHA-256 hashes match the final working tree, 0 missing/mismatch — generated locale fallbacks are reproduced from tracked `frontend/src/modules/business/v12locales/*.json` sources). `VERSION` updated to `0.26.1`; `docs/PROJECT_INHERITANCE.md` / `.en.md` anchors updated to v0.26.1 / `bb295111...`.
- Inherited accessible status color mapping, regenerated `tokens.generated.css`, and hard-blocking `check-contrast.mjs` (no advisory branch). Base's own token unit test verifies accessible status mappings (Base 7/7 PASS); Ops `foundation-release.lock.json` `sharedPaths` does not include `frontend/tests/unit/core/theme`, so that Base-only test is intentionally not copied into Ops and the 120-check contrast gate verifies the synced Ops snapshot.
- Updated `.harness/STATUS.md`, `.harness/TASK_INDEX.md` (render-task-index: 139 completed / 2 abandoned / 141 current tasks), task packet/manifest/evidence, and added closure addenda to prior `2026-12-17-ops-ui-regression` evidence.
- Runtime boundaries: no backend/API/permission/menu/i18n contract behavior changes beyond the missing `common.copy` display translation; no migration/seed/route changes; no second Token/Theme source.

## Verification Recorded

- Frontend: `tokens:check` PASS (CSS in sync); `check:contrast` PASS (4 themes × Light/Dark × 15 pairs = 120 hard checks, 0 advisory); strict `check:design-tokens` PASS; `check:frontend-architecture` PASS (905 files / 451 TS/TSX); `check:ui-contract` PASS (0 findings across 535 files); `type-check` PASS; `lint` PASS; `build` PASS (full prebuild gates + Vite); `test:unit` PASS (78 files / 538 tests).
- K8s smoke: `npm run test:smoke:business:k8s` PASS 20/20 (1.7m); previous 13 raw-key failures resolved after stale local DB row cleanup and `common.copy` translations.
- Cross-repo / inheritance gates: `fetch:base-release` PASS; clean `rebuild:from-base -- --target .tmp/clean-base-overlay` PASS; `check:shared-drift` PASS on live and clean trees — 959 shared files compared, 949 identical, 10 allowlisted drift, 459 business-overlay files skipped, 36 derived business migrations verified; `check:business-overlay` PASS (54 declared paths, root and clean); `test:business-overlay` PASS (61/61); `check:inheritance-contract` PASS (0 findings / 0 warnings); `check:shared-design-contract` PASS (764 files / 190 business files / lock `pantheon-base-v0.26.1`); `test:shared-design-contract` PASS (4/4).
- Root docs/structure: `check:structure` PASS (0 findings across 7245 tracked files); `check:encoding` PASS (0 findings across 5733 files); `check:docs-frontmatter` PASS (602 docs); `check:task-packet` PASS; `check-evidence` / `check-review --strict` PASS for this task; method consumption verified (`--allow-descendant`, method 1.5.0, 7 policies, AGENTS.md/CLAUDE.md).
- Backend: Windows MinGW CGO `go test -race ./...` PASS (exit 0) after loading `.env.local` Redis test environment and unsetting `PANTHEON_DSN` / `PANTHEON_TEST_DSN`; initial run failed only because the local shell lacked `PANTHEON_OBSERVABILITY_TEST_REDIS_ADDR` (unset defaults to refused port 26316), not because of code changes.
- Independent read-only L2 review: recorded in `review.md`.

## Known Gaps / Explicit Notes

- Local DB lacks real K8s cluster, ArgoCD server and Prometheus/Loki data; prior real-data UI regression keeps `stable-route-mock` for 5 pages as permitted by that task and manifest; unchanged by this task.
- Non-required external workflow `Automate Solo PR` remains failed due missing `RELEASE_GATE_TOKEN` (pre-existing external infrastructure constraint; required CI checks unaffected).
- Non-blocking pre-existing Vite console warning (`ServiceWriteFeedback` React key prop) is observed during K8s smoke but does not fail any assertion and is outside this exception-closure scope.
- No blocking gaps for this task.

## Conclusion

The v0.26.0 retained exceptions are closed: Ops missing `common.copy` and stale local DB menu data are fixed, K8s smoke passes 20/20, and Ops consumes official Base v0.26.1 with the hard-blocking 120-check contrast gate and all shared/overlay/inheritance/frontend/backend gates green. The four refreshed login snapshots and the 120-check gate are Base v0.26.1 deliverables (Base verifies snapshots 4/4); Ops visual snapshot files are outside `sharedPaths` and were not modified in this task.
