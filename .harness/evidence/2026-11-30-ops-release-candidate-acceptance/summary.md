# Release candidate acceptance — visual/runtime acceptance slice

- Task: `2026-11-30-ops-release-candidate-acceptance`
- Candidate: `26b5f098` + uncommitted working tree (UX-01..UX-16, CMDB lifecycle, PERF-04, async task status)
- Base: `pantheon-base-v0.19.1` (`7f5cc804`)
- Round date: 2026-12-01
- Status: in-progress — this round closes the completed-task visual/runtime slice only; the full release gate (clean install, upgrade, rollback, complete `-race`) is still open.

## What was checked

1. **Completed-task pairing audit.** Every completed Nov-30 task has a manifest, a task packet and a matching evidence directory (`summary.md` / `commands.json` / `review.md`); the task index renders clean (`render-task-index --check`) with planned 4 / in-progress 0 / completed 80 before this round.
2. **Visual/runtime sweep over the completed business pages.** Isolated stack: candidate backend `127.0.0.1:8081` (built from this working tree), Vite `127.0.0.1:5173`, MySQL `ops_acceptance_formal_20261122_codex` on the isolated `33321` instance, admin login from the DPAPI secret (never printed).
3. **Coverage.** 40 checks: 27 desktop routes at 1440×900, 6 mobile routes at 390×844, 6 dark-mode routes at 1440×900, plus login. Each check asserts `.app-shell`, non-blank text, no raw i18n keys, no `[object Object]`/`NaN`, no horizontal overflow, and no unexpected console/page errors. 39 screenshots are stored in `screenshots/`.
4. **Gate re-run on the candidate** (see `commands.json`): `go build ./...`, `go vet ./...`, `tsc -b`, frontend unit tests (59 files / 452 tests), `npm run build`, password-toggle and smoke-coverage contracts, overlay, boundaries, encoding, UI quality and method-consumption checks.

## Defect found and fixed during the sweep

The first sweep rendered raw i18n keys on the CMDB host list/detail pages: `business.cmdb.host.source`, `.source.manual`, `.source.import`, `.reliability`, `.reliability.*`, `.reliabilityHint`, `.lastObserved`.

Root cause: the keys existed in `frontend/src/modules/business/cmdb/locales/*.json` and the backend seed was also missing them, but the runtime bundle served to automated/dev browsers is `frontend/src/i18n/resources/business/*.ts`, which had not been regenerated after the module locale was added. Fix: added the ten keys to the backend `cmdb` i18n seed and to the `zh-CN`/`en-US` runtime fallbacks. The second sweep is clean (0 issues).

Also fixed while closing gates: `BackupList.tsx` used `Input.Password` instead of the shared `PasswordInput` (password-toggle contract red), and `backup-workbench.spec.ts` was orphaned from smoke scripts and the smoke README matrix (smoke coverage contract red).

## Verification result

- Visual sweep: **40 checks / 39 screenshots / 0 issues**.
- Frontend unit tests: 59 files, 452 tests passed.
- All local structural/build gates listed in `commands.json` passed.
- The candidate compiles and builds on Windows (`CGO_ENABLED=1`).

## Explicit gaps

- Not a full release acceptance: clean install, upgrade, rollback and the complete CGO `-race` matrix were not re-run in this round.
- Real provider acceptance (ArgoCD, observability) remains parked on environment/authorization; Release acceptance stays open until those are resolved or explicitly excluded.
- Repository-wide `check:harness-evidence` remains red on pre-existing current-generation evidence dirs; historical evidence artifacts were not rewritten. `check:task-packet` remains red on pre-existing `k8s-recovery.task.md` and two Nov-30 Velero packets with an invalid `primaryLayer`.
- No independent L2 review; `review.md` is a findings-first self-review.
- The visual sweep uses seeded/isolated data; exhaustive empty/error-state permutations per page are not captured.
- Maintainer visual and functional acceptance of the actual candidate remains open.
