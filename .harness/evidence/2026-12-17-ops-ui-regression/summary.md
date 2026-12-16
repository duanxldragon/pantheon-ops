# Ops v0.26.0 Real-Data UI Regression & Final Acceptance Evidence

Date: 2026-12-17
Repository: `pantheon-ops`
Task: `2026-12-17-ops-ui-regression`
Branch: `feat/ops-v0260-ui-regression` (base `origin/main` = PR #278 merge `a0e6dceb4cb572a322909ce6950963f3b50b5e87`)
Foundation: `pantheon-base-v0.26.0` (`0845e088589d51a555055302480b9f8f1e220be8`)

## Scope

Stage 4 real-data UI regression and cross-repo final acceptance for the frontend directory convergence and Design System governance task book. No product source, API, permission, menu, i18n, database or business behavior changes in this task; evidence, smoke runs, reports and closure bookkeeping only.

## Evidence Artifacts

- `screenshots/` — 17 pages × 15 captures = **255 PNG** + `manifest.json`.
- `capture.spec.ts` — reproducible Playwright capture spec (executed by temporarily placing it at `frontend/tests/__ui_regression_capture_v2.spec.ts`; removed after run).
- `compare-pre-post.py`、`analyze-final-matrix.mjs` — 前后截图对照与矩阵统计复现脚本。
- `pr-body.md` — PR 描述证据。
- Pre-migration baseline preserved untouched: `pantheon-ops/.harness/evidence/2026-12-16-ops-design-system-phase7/screenshots` (48 PNG).
- Base rendered evidence preserved: `pantheon-base/.harness/evidence/2026-12-16-base-frontend-directory-governance/visual/` (32 fresh + 16 fixture PNG).
- Final cross-repo reports: `pantheon-base/docs/reports/frontend-directory-governance/{migration-report,token-audit-report,theme-compatibility-report,base-ops-drift-report,visual-regression-report,final-acceptance-report}.md`.

## Matrix Result

- 17 pages: `base-dashboard`, `base-user-list`, `base-user-detail`, `base-role-list`, `base-menu-list`, `base-dept-list`, `base-generic-list`, `ops-cmdb-host-list`, `ops-cmdb-host-detail`, `ops-service-catalog`, `ops-k8s-workload`, `ops-k8s-cluster-detail`, `ops-deploy-template`, `ops-deploy-task-detail`, `ops-argocd-flow`, `ops-observability-dashboard`, `ops-log-query`.
- 8 states: loading=17, empty=17, normal=136, large=17, long=17, error=17, forbidden=17, partial=17.
- Modes/themes: Light 187 (resolved `light/indigo`), Dark 68 (resolved `dark/indigo`); 0 theme/mode mismatches.
- Viewports: Light 1440×900 for all 8 states; Normal extra Light 1920×1080 / 1024×768 / 390×844 and Dark 1920×1080 / 1440×900 / 1024×768 / 390×844.
- Completeness: expected combos 255 / actual records 255 / files on disk 255 / missing combos 0.
- Stability: `failures=[]`, `overflowX>1` records **0**, `pageErrors` records **0**, `consoleErrors` records **0**.
- Matrix command: `npx playwright test tests/__ui_regression_capture_v2.spec.ts --config playwright.config.ts --reporter=line` → 1 passed (18.8m), exit 0.

## Data Provenance

- `real-backend` (11 pages): Base dashboard/user list+detail(id 1)/role/menu/dept/operation-log, CMDB host list+detail(id 1), Deploy template and real running task detail(id 86).
- `real-backend-seeded` (1 page): Service Catalog app “支付网关应用” + service `payment-api` created via real backend API in capture setup and deleted after run.
- `stable-route-mock` (5 pages): K8s workload and cluster detail (cluster/node/namespace/ConfigMap/Secret/workloads DTOs), ArgoCD flow (server/repository/applications + 7-node resource-tree DAG/diff/sync-status/history), Observability monitoring (datasources/targets/query-fields + Prometheus vector/range series), Log query (Loki datasource/query-fields + 5 streams/20 hits). Mock DTO structures follow real backend/frontend types and are marked per page in manifest `dataSource`/`dataNote`.

## Interactions & Visual Checks

- ArgoCD detail “资源树 (7)” renders 7-node topology flow graph (`Application → Deployment/Service/Ingress → ReplicaSet/ConfigMap → Pods`) with Healthy/Degraded and Synced/OutOfSync states; FlowBox canvas presence verified.
- Observability monitoring executes real query workspace against mocked Prometheus datasource: `up` returns 4 vector rows and 3-series 24-point range chart.
- Log Explorer executes Loki query: 20 hits rendered in table + log volume histogram.
- Pre/post comparison (Phase 7 pre-migration 48 PNG vs final 255 PNG) at 1440×900 Light/Dark for 6 overlapping pages: 12 pairs changed pixel ratio 5.72%–21.69% (mean abs diff 1.51%–5.42%) driven by data/time/refresh updates and intentional normalized states (pre Service Catalog skeleton, pre Observability 403, post K8s normal data, ArgoCD flow graph; Service Catalog was recaptured once after clearing an earlier leftover seed row to keep a clean single seeded app/service screenshot set, recorded in manifest `recapture`); no layout/token regression observed. Details recorded in Base `visual-regression-report.md`.
- Historical Base exceptions remain documented: stale `theme-baseline` snapshot (2026-09-24 vs 2026-10-26 UI copy) not blindly updated; 36 status-color contrast advisories deadline 2027-03-31.

## Smoke Verification

Real-backend Ops smoke suites (local backend `127.0.0.1:8080` + Vite smoke runner):

- `npm run test:smoke:business:cmdb` — PASS (10/10 tests, 43.7s): host/group lifecycle, list/detail, labels/status/members cleanup, mobile viewport.
- `npm run test:smoke:business:service` — PASS (22/22 tests, 3.5m): catalog desktop/mobile rendered states, application/service/instance lifecycle, filters/pagination, create/edit forms, permission read-only states, deep link detail.
- `npm run test:smoke:business:observability` — PASS (5/5 tests, 42.7s): target/datasource/rule lifecycle, mobile centers, file distribution upload/detail/list, synthetic host relations CMDB/business-scope/deploy task.
- `npm run test:smoke:platform:contracts` — PASS (21/21 tests, 2.1m): shell visual contract, single formal rhythm filter/governance bars, business actions/dialogs, narrow mobile layout/pagination contract.
- `npm run test:smoke:business:k8s` — 7 passed / 13 failed; all 13 failures are the same pre-existing assertion `expectNoVisibleK8sI18nKeys` matching raw sidebar key `operations.k8s.pod.menu` (menu seed title key missing in Ops zh-CN resources at pre-migration commit `e4ad51e1`, also visible in pre-migration Phase 7 screenshot `k8s-workload/light-1440.png`). The 7 passed include K8s list mobile, stale business details view-only exit, Service edit/create/validation/multi-port and incomplete read-identity behaviors. This missing Ops-i18n key is unrelated to v0.26.0 directory/token governance and is recorded as explicit pre-existing exception (no i18n/menu edits in this task).

## Cross-Repo Publication

- Base consumption PR: `pantheon-ops#278` merged as `a0e6dceb4cb572a322909ce6950963f3b50b5e87` (required CI checks green; non-required external `Automate Solo PR` failed due missing `RELEASE_GATE_TOKEN`).
- Base final reports: `pantheon-base/docs/reports/frontend-directory-governance/`; Base closure report published in release task `2026-12-16-base-v0260-release` with final status task `2026-12-16-base-frontend-directory-governance`.
- This task's PR: branch `feat/ops-v0260-ui-regression` corresponding GitHub PR (merged commit recorded in GitHub PR and Base final report).

## Known Gaps / Explicit Exceptions

- Local DB has no seed K8s cluster, ArgoCD server, Prometheus/Loki data; stable route mocks with realistic DTO structures used as permitted by task book and marked in manifest.
- Base inherited contrast advisories and stale theme-baseline snapshot remain explicit follow-ups, not masked.
- Non-required external workflow `Automate Solo PR` fails due missing `RELEASE_GATE_TOKEN` (pre-existing external; required checks unaffected).
- No remaining blocking gaps for this task.

## Post-Closure Addendum (2026-12-17)

本轮保留的 K8s smoke 7 passed / 13 failed 既有例外已由任务 `2026-12-17-ops-v0261-exception-closure-and-consume` 关闭：`operations.k8s.pod.menu` 原始 key 来自本地 DB 中未合并分支 `codex/o06-k8s-workload` 遗留的过期 `system_menu` 行（id 349，path `/business/k8s/pod`）及 1 条角色菜单关联，已清理本地 DB 数据；同时 5 语言业务资源补齐 `common.copy` 翻译。消费 Base v0.26.1 后 `test:smoke:business:k8s` 20/20 PASS。Base 继承的 36 项对比度 advisory 与 stale `theme-baseline` 快照亦已在 Base v0.26.1 关闭；本报告保留原始迁移时点结论作为历史记录。

## Conclusion

17-page × 8-state × Light/Dark × 4-viewport real/structured-data UI regression passed with zero overflow/page/console errors; interaction smoke suites pass except the pre-existing K8s i18n-key assertion (documented above), and migration caused no unexpected visual or behavioral regression. Final cross-repo acceptance reports complete.
