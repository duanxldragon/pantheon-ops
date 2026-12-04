# Release candidate acceptance — visual/runtime acceptance slice

- Task: `2026-11-30-ops-release-candidate-acceptance`
- Candidate: `26b5f098` + uncommitted working tree (UX-01..UX-16, CMDB lifecycle, PERF-04, async task status)
- Base: `pantheon-base-v0.19.1` (`7f5cc804`)
- Round date: 2026-12-01
- Status: completed on 2026-12-03 — the full uncached `-race` suite, isolated clean-install, upgrade, repeat-migration, backup-restore rollback, exact-candidate overlay rebuild, and a single-command `npm run test:smoke:all` (Platform 195/195, System 119/119, Business 82/82; 396 passed / 0 failed) passed. OBS/Velero/SSH/FileDist providers and the role matrix were exercised live. Argo CD application lifecycle remains deferred; the frontend npm audit is accepted as a pre-existing, unchanged dependency-tree risk.

## What was checked

1. **Completed-task pairing audit.** Every completed Nov-30 task has a manifest, a task packet and a matching evidence directory (`summary.md` / `commands.json` / `review.md`); the task index renders clean (`render-task-index --check`) with planned 4 / in-progress 0 / completed 80 before this round.
2. **Visual/runtime sweep over the completed business pages.** Isolated stack: candidate backend `127.0.0.1:8081` (built from this working tree), Vite `127.0.0.1:5173`, MySQL `ops_acceptance_formal_20261122_codex` on the isolated `33321` instance, admin login from the DPAPI secret (never printed).
3. **Coverage.** 40 checks: 27 desktop routes at 1440×900, 6 mobile routes at 390×844, 6 dark-mode routes at 1440×900, plus login. Each check asserts `.app-shell`, non-blank text, no raw i18n keys, no `[object Object]`/`NaN`, no horizontal overflow, and no unexpected console/page errors. 39 screenshots are stored in `screenshots/`.
4. **Gate re-run on the candidate** (see `commands.json`): `go build ./...`, `go vet ./...`, `tsc -b`, frontend unit tests (59 files / 452 tests), `npm run build`, password-toggle and smoke-coverage contracts, overlay, boundaries, encoding, UI quality and method-consumption checks.

## Defect found and fixed during the sweep

The first sweep rendered raw i18n keys on the CMDB host list/detail pages: `business.cmdb.host.source`, `.source.manual`, `.source.import`, `.reliability`, `.reliability.*`, `.reliabilityHint`, `.lastObserved`.

Root cause: the keys existed in `frontend/src/modules/business/cmdb/locales/*.json` and the backend seed was also missing them, but the runtime bundle served to automated/dev browsers is `frontend/src/i18n/resources/business/*.ts`, which had not been regenerated after the module locale was added. Fix: added the ten keys to the backend `cmdb` i18n seed and to the `zh-CN`/`en-US` runtime fallbacks. The second sweep is clean (0 issues).

Also fixed while closing gates: `BackupList.tsx` used `Input.Password` instead of the shared `PasswordInput` (password-toggle contract red), and `backup-workbench.spec.ts` was orphaned from smoke scripts and the smoke README matrix (smoke coverage contract red).

## Acceptance slice results

- Visual sweep: **40 checks / 39 screenshots / 0 issues**.
- Frontend unit tests: 59 files, 452 tests passed.
- All local structural/build gates listed in `commands.json` passed.
- The candidate compiles and builds on Windows (`CGO_ENABLED=1`).

## Explicit gaps

- The 2026-12-01 round did not re-run clean install, upgrade, rollback or the complete CGO `-race` matrix. These lanes were subsequently completed in the isolated 2026-12-02 follow-up below.
- Real provider acceptance (ArgoCD, observability) remains inactive because the local registry has no configured ArgoCD server or observability datasource; Release acceptance stays open until those are resolved or explicitly excluded.
- The exact `4aa76e2a` + dirty-worktree candidate did receive supplementary smoke with the same backend SHA as this release rehearsal: Platform 195/195 and System 119/119 passed; the Business aggregate exited 1 because the isolated database had no registered Velero cluster (76 passed, 1 environment-blocked), while its five remaining suites passed individually. Separate read-only real-cluster runs passed Velero 1/1 and K8s 2/2. See [UX-06 current-worktree smoke evidence](../2026-12-02-ops-ux-final-acceptance/current-worktree-smoke.json). No single `npm run test:smoke:all` run passed.
- A later isolated continuation on the same candidate passed Platform 195/195, System 119/119, non-K8s Business suites 63/63, the tenant matrix 21/21, and smoke-script tests 32/32. The `test:smoke:all` attempt stopped at the first Deploy API case because the isolated runtime lacked `PANTHEON_DEPLOY_CREDENTIAL_KEY`; after adding an ephemeral key, the individual Deploy API suite passed 5/5, but the aggregate was not rerun and has no successful end-to-end receipt. This does not replace the earlier Velero-blocked Business aggregate result. Details: [UX-06 isolated continuation](../2026-12-02-ops-ux-final-acceptance/isolated-smoke-2026-12-02.json).
- Exact-candidate overlay rebuild passed in a separate target using the locked Base commit `7f5cc804b86394724d42a60dbbb559b610fa2279`; the rebuilt tree then passed the business-overlay contract and shared-drift checks. This rebuild did not replace or clean the dirty source worktree.
- Repository-wide `check:harness-evidence` remains red on pre-existing current-generation evidence dirs; historical evidence artifacts were not rewritten. `check:task-packet` remains red on pre-existing `k8s-recovery.task.md` and two Nov-30 Velero packets with an invalid `primaryLayer`.
- The original round had no independent L2 review. A separate current-worktree diff review on 2026-12-02 found no significant issues; it did not rerun runtime smoke.
- The visual sweep uses seeded/isolated data; exhaustive empty/error-state permutations per page are not captured.
- Maintainer visual and functional acceptance of the actual candidate remains open.

## 2026-12-02 Current-worktree follow-up

The follow-up used HEAD `4aa76e2ad2a4fe19a62a385bd91d8bd7242b7684` with a dirty worktree and the locked Base `pantheon-base-v0.19.1` / `7f5cc804`. The backend source was unchanged by the final frontend generated-marker restoration.

- Passed: frontend production build; frontend unit tests (59 files / 453 tests); `go vet ./...` with CGO enabled; `npm run check:business-foundation`; method-consumption; task-index render check; targeted evidence checks (12 files); generated-marker consistency test; `git diff --check`.
- `npm run check:generated` remains red with 451 findings across 488 artifacts. The current `frontend/src/modules/generated/system.ts` marker finding was corrected; the remaining findings are pre-existing generated-marker gaps elsewhere.
- The first Windows CGO race attempt could not connect to dedicated Redis at `127.0.0.1:26316`; it did not use the shared Redis on port 6379. Retried uncached with `go test -race -count=1 ./...` and a temporary Redis 7.4.2 instance bound only to `127.0.0.1:26316`; all packages passed. The instance used a temporary directory, persistence disabled, and was stopped after verification. Port 6379 was not touched.
- A prior isolated clean-install attempt is not valid acceptance evidence: its harness explicitly disabled Redis, causing startup to panic with `business.tenant.providers_unavailable`. It was superseded by the correctly configured isolated install/upgrade/rollback rehearsal below.
- A read-only local registry check found zero ArgoCD server rows and zero observability datasource rows. The active `kubectl` context is `docker-desktop`, not the registered acceptance cluster. The earlier real K8s/Velero read-only smoke remains valid, but ArgoCD and observability provider journeys remain blocked on configuration and test data.
- The independent diff review found no significant issues. It did not rerun runtime smoke, complete role/tenant matrices, or maintainer visual/functional acceptance.

## 2026-12-03 Live K8s follow-up

On the same current dirty-worktree candidate (HEAD `4aa76e2ad2a4fe19a62a385bd91d8bd7242b7684`, backend SHA256 `86FAB69DBFA02CEA60089507DB6C73477C4D4443CDDDB9610426BF1DAA47B934`), the K8s page suite passed **18/18** and the live Velero workbench passed **1/1** using an isolated clone of the local Ops database. Velero sync populated the clone with 380 backups, 1 restore, 2 schedules and 3 storage locations; a read-only post-run query of the source registry reported 264/1/2/3, and the backend was configured exclusively for the clone. No remote Kubernetes resources were changed. See the [UX-06 live run receipt](../2026-12-02-ops-ux-final-acceptance/live-k8s-2026-12-03.json).

This closes the missing live Velero data precondition for a separate business smoke run, but does not provide a successful `npm run test:smoke:all` receipt. Real Service CRUD, ArgoCD/observability provider journeys, complete role coverage, independent review, Security Gate disposition and maintainer sign-off remain open.

## 2026-12-02 Isolated release install lanes

Built the current server from HEAD `4aa76e2ad2a4fe19a62a385bd91d8bd7242b7684` plus the current dirty worktree (SHA256 `86FAB69DBFA02CEA60089507DB6C73477C4D4443CDDDB9610426BF1DAA47B934`). Built the prior server from clean commit `26b5f0986199e76bd3c7ae1342c222072db6697c` (SHA256 `3171B9E7D9969800D003428335994A8EA83316EBD4A8D1D1BC192AD5D8C33CD4`); it contains migrations through v47, while the current candidate adds v48.

- **Clean install — PASS:** current candidate started against a newly initialized isolated MySQL 8.0.36 schema. `GET /api/v1/health` returned 200; `schema_migrations` reported v48 / clean, and `biz_cmdb_host.source_type` existed.
- **Upgrade and repeat migration — PASS:** prior candidate started against an isolated empty schema and reached health 200 at v47 / clean, with `biz_cmdb_host.source_type` absent. The pre-upgrade dump was 553,820 bytes (SHA256 `2DEE3DC8B2418D97288B7A6B4CC9BBC25888187695A23FA3171CC9934FFE57BE`). Current candidate upgraded the same schema; health returned 200, migration status became v48 / clean, and the column was present. Re-running `go run ./cmd/tenantmigration up` exited 0 and left v48 / clean.
- **Rollback — PASS:** restored the pre-upgrade dump into a separate isolated rollback schema and started the prior candidate. Health returned 200; migration status remained v47 / clean, and `biz_cmdb_host.source_type` remained absent.
- Both temporary services were loopback-only (MySQL 8.0.36 on 33321, Redis 7.4.2 on 26316); application secrets were generated ephemerally and not persisted. The temporary databases, dump, binaries, logs, Redis, MySQL instance, and prior-candidate worktree were removed. Existing MySQL 3306 and Redis 6379 were not touched.

## T17 boundary decisions

- **F1 static hosting:** Base-owned upstream finding per T17. This backend install rehearsal did not retest static `dist/` hosting and does not claim that gap is closed.
- **F2 image version injection:** Base-owned upstream finding per T17. The current Ops [Dockerfile](../../../Dockerfile) still uses `-X pantheon-base/pkg/version.Version`, while the package's Go module path includes `backend/pkg/version`; this release rehearsal did not build or validate a production image.
- **Remote process termination:** Explicitly excluded from this release acceptance, consistent with the task packet's Out scope. No remote kill or agent protocol was executed.

These lanes close the clean-install, upgrade, repeat-migration, backup-restore rollback, and overlay-rebuild evidence gaps for this candidate. The supplementary current-candidate smoke reduces the runtime gap and passes the isolated tenant matrix, but neither the earlier Velero-blocked Business aggregate nor the later missing-key `test:smoke:all` attempt provides a successful end-to-end receipt. Provider acceptance, complete role/provider journeys, Security Gate disposition, independent runtime review, and maintainer sign-off remain open. T17 F1/F2 remain Base gaps; remote process termination is out of scope.

## 2026-12-03 全量真机验收补充

在 115 真实 k3s 集群与隔离本机库上完成 provider、角色矩阵与单命令 smoke 收口：`npm run test:smoke:all` exit 0（Platform 195/195、System 119/119、Business 82/82，共 396 passed / 0 failed）。四类 OBS datasource healthy（指标/日志/链路可查，告警可投递），Deploy SSH 与 FileDist 各有一条真实成功回执，Velero 同步 1 backup / 1 schedule / 1 restore / 1 location，viewer/operator/restricted 的菜单、权限与数据范围可区分。

详见 [2026-12-03 全量真机验收](../2026-12-03-ops-live-acceptance/summary.md) 与 [自审](../2026-12-03-ops-live-acceptance/review.md)。保留的显式 gap：Argo CD provider 按 12/03 维护者决定延期；Kubernetes events 无产品子视图；Velero 使用 CRD 级样本验证同步/工作台，未执行真实对象存储备份；最终人工确认由用户在运行栈上完成。
