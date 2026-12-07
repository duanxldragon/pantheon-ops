# Live Runtime & Isolated SSH Verification Status

- **Task ID**: `2026-12-07-ops-deploy-operator-workbench`
- **Candidate**: `3aaecad778a8d390972fecb489b691f50dfd7126` + local uncommitted worktree (`pantheon-base-v0.20.0` / `f33b38d67e5aedb1784c292441579bbd1b62543d`)
- **Candidate Backend Binary SHA256**: `EE4208203D93E2283BFF9051F305A4E189F1E8CA0566199E91A99B3066780B32` (`git diff backend/` is empty; zero Go changes)
- **Date**: `2026-12-07`

## Executed & Passed Against Live Isolated Stack (Outside Sandbox)

1. **GitHub Release Drift & Clean Compatibility Rebuild**:
   - `npm run check:shared-drift`: **PASS** (900 shared files compared, 890 identical to Base `pantheon-base-v0.20.0`, 10 allowlisted drift, 34 derived business migrations verified).
   - `npm run test:business-overlay`: **PASS** (59/59 tests passed).
   - `npm run rebuild:from-base -- --target .tmp/clean-base-overlay`: **PASS** (4,986 declared/generated files rebuilt from `f33b38d67e5aedb1784c292441579bbd1b62543d`), followed by `check-business-overlay.mjs --root .tmp/clean-base-overlay` (**PASS**) and `npm run check:shared-drift -- --root .tmp/clean-base-overlay` (**PASS**). Staging tree cleaned after verification.
2. **Live Isolated Backend + MySQL 8.0 / Redis Playwright Smoke Suites (54/54 PASS)**:
   - Isolated database `pantheon_ops_accept_20261207` on `127.0.0.1:3306` + live Redis `127.0.0.1:6379` + hidden candidate backend on `127.0.0.1:18082` (production/dev DB `pantheon_ops` untouched; temporary DB and binary cleaned after run).
   - `npm run test:smoke:business:cmdb`: **10/10 PASS**.
   - `npm run test:smoke:business:deploy:api`: **5/5 PASS**.
   - `npm run test:smoke:business:deploy`: **18/18 PASS** (including full CMDB host deploy entry -> collapsed target submit -> preview -> reload recovery -> start -> return to host, and draft detail edit modal URL cleanup).
   - `npm run test:smoke:business:service`: **21/21 PASS**.
   - **Real product defects caught by live smoke and fixed before re-verification**:
     - `DeployTaskList.tsx` (`buildTaskPayloadFromForm`): Arco Design `form.validate()` omits unmounted `targetType`/`businessScopeId`/`targetIds` when entering from a verified CMDB host with the manual target editor collapsed, causing live `POST /api/v1/business/deploy/tasks` to reject with `400 business.deploy.task.targetRequired`. Fixed by falling back to verified workbench state and re-verified against live backend (`deploy-pages.spec.ts` #17 PASS).
     - `DeployTaskList.tsx` (`closeTaskModal`): consecutive same-frame `clearTaskEditIntent()` + `syncWorkbenchParams()` overwrote the `editId` deletion in React Router v7. Fixed by merging into a single atomic `setSearchParams` updater and re-verified (`deploy-pages.spec.ts` #14 PASS).
     - Adapted 2 legacy smoke assertions (`deploy-pages.spec.ts:695`, `service-pages.spec.ts:846`) to the single-screen Step 0 workbench.
3. **Final Candidate Frontend & Governance Re-verification**:
   - `frontend`: `type-check`, `eslint`, 14 prebuild contract gates, `vite build` (2,173 modules), `audit:i18n-locales`, and Vitest **72/72 files (505/505 tests)** all **PASS**.
   - Ops root: `check-method-consumption`, `check:business-ui-contract`, `check:business-overlay`, `check:ui-quality-gate --strict`, `check:encoding --strict`, `check:harness-evidence`, `check:task-packet`, `check:docs-frontmatter`, `check:task-packet-template` all **PASS**.
4. **Windows MinGW64 CGO `-race` (Isolated DB `pantheon_ops_race_20261207`, 0 DATA RACE)**:
   - Full `CGO_ENABLED=1 go test -race ./...` ran across all packages with **0 DATA RACE**.
   - 76+ packages passed in the first pass; serial rerun closed `modules/auth/login` (288.6s) and `modules/business/observability` (159.5s with `PANTHEON_OBSERVABILITY_TEST_REDIS_ADDR=127.0.0.1:6379`), bringing business packages to **30/31 PASS**.
   - `modules/business/deploy` hit the 1800s local Windows MySQL timeout (historical baseline >35m on Windows MySQL; zero Go files modified in this task; full Linux MySQL `-race` completes in hosted CI `Backend Tests`).

## Explicit Remaining Gaps (Not Fabricated)

1. **Isolated Real SSH Target Execution (A4 live SSH)**: No live isolated SSH target host was authorized/provisioned in this session for real SSH install, multi-host partial-failure SSH retry, and SSH audit receipt (simulated live backend execution passed in `deploy-pages.spec.ts` #17).
2. **Local Windows `modules/business/deploy` CGO `-race` Completion**: Timed out locally at 1800s (0 DATA RACE observed; zero Go backend changes in this task); final merge gate relies on hosted CI `Backend Tests` or a >60m local timeout run.
3. **Maintainer Human Gate**: Final operator walkthrough from CMDB host detail to execution result and failure recovery remains open for maintainer sign-off before setting manifest status to `completed`.
