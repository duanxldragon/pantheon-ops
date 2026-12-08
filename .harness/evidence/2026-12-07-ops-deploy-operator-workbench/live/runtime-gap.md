# Live Runtime & Isolated SSH Verification Status

- **Task ID**: `2026-12-07-ops-deploy-operator-workbench`
- **Original Baseline / Merge Candidate**: `3aaecad778a8d390972fecb489b691f50dfd7126` -> PR #250 (`2a02843a`); live SSH re-verified on `HEAD` `19bc268d` (including PR #250 + PR #253 `5ec9da49`, foundation `pantheon-base-v0.20.0` / `f33b38d67e5aedb1784c292441579bbd1b62543d`)
- **Live Acceptance Backend Binary SHA256**: `8D54364D9CC19C65CB1AD64F4C93B6B076DCC2DBAE4FDFA98A952BBBE1A5285E`
- **Date**: `2026-12-08`

## Executed & Passed Against Live Isolated Stack & Real 115 SSH Target (Outside Sandbox)

1. **Isolated Real Linux SSH Target End-to-End Acceptance (`115.190.***.143:22`, `Ubuntu 24.04 LTS`, 4 CPU / 3.8 GiB RAM)**:
   - Pre-run k3s cleanup on 115 removed leftover 5-minute test schedule `velero/accept-real-schedule` + 1,015 test Backup CRDs, leftover `argocd/accept-live-app`, 5 unused test namespaces (`ops-app-live`, `ops-prod-demo`, `pantheon-restore`, `pantheon-restore-nosvc`, `pantheon-accept`), and 38 exited containers / 12 unused images (~2.1 GiB freed; core `kube-system`, `argocd`, `pantheon-obs`, `velero` all `1/1 Running`).
   - Executed isolated full-stack Playwright + live SSH suite (`pantheon_ops_live115_20261207` on MySQL 8.0 + Redis + candidate backend `:18084` + Vite `:15174`; temporary DB and remote `/tmp/pantheon-live-accept` cleaned in `finally`):
     - **Minimum Deploy Operator & Negative RBAC/DataScope Matrix**:
       - Department-scoped minimum deploy operator (`live_deploy_op`, `dataScope=dept`, 34 grants) completed the full CMDB Host Detail -> Step 1 (`0` duplicate host/scope input) -> Step 2 (`0` forced return to task list, bound `intentVersion` + `X-Idempotency-Key`) -> Step 3 real SSH install on 115 (`task #1` `status=success`, remote state file verified over SSH) -> service instance link (`serviceId=1, instanceId=1`) -> return to original CMDB host (`installedComponents` `pantheon-live-probe 1.2.0`, `recentDeploys`, linked service instance).
       - Read-only role (`live_readonly_op`): no `发起部署` button on CMDB host detail; `POST /api/v1/business/deploy/tasks` rejected `403`; `POST /api/v1/business/deploy/tasks/4/retry` rejected `403` (audit `failureCategory=permission`).
       - Cross-scope role (`live_cross_scope_op`, Dept B): blocked by Verified Host Context error alert on `/business/deploy/task?createFor=cmdb-host&hostId=1&businessScopeId=1` with confirm button disabled (`actualStarts=0`), and backend rejected cross-scope host read/task create.
     - **Multi-Target Partial Failure, Stderr Log Jump & Retry/Attempt-Budget Closure**:
       - 2-host SSH task (`task #3`, `PINNED_PER_HOST` across real 115 + unreachable `192.0.2.254`): real 115 host succeeded (`successCount=1`) while peer host failed (`failedCount=1`); `DeployTaskDetail` rendered `部署部分失败（真实终态）` and `定位失败日志` jumped directly to `?host=4&attempt=all&stream=stderr&firstError=1`.
       - Unrecoverable real-SSH failure (`task #4`): executed 3 durable SSH attempts on 115, settled `failed`, and enforced `409 business.deploy.attempt.exhausted` on post-exhaustion retry (audit `failureCategory=business`).
       - Transient real-SSH failure (`task #5`): Attempt 1 failed over real SSH on 115 (`exit 42`, real stderr captured), Attempt 2 automatically retried over real SSH on 115 and transitioned to `status=success` (`stepKey=package_default, attemptNo=2, status=success`).
     - **Visual, Viewport & Backend Audit Receipt**:
       - 13 real-machine screenshots (`1440x900` light & `390x844` dark) saved in `live/screenshots/` (`0px` horizontal overflow, `0` console errors, `0` page errors, `0` raw i18n keys).
       - Sanitized receipt & 20+ `/api/v1/system/operation-log/list` audit entries (verified `0` secret plaintext in `operParam`/`jsonResult`) saved in [live-115-ssh-receipt.json](./live-115-ssh-receipt.json).
2. **GitHub Release Drift & Clean Compatibility Rebuild**:
   - `npm run check:shared-drift`: **PASS** (900 shared files compared, 0 unexpected drift).
   - `npm run test:business-overlay`: **PASS** (59/59 tests passed).
   - `npm run rebuild:from-base -- --target .tmp/clean-base-overlay`: **PASS**.
3. **Live Isolated Backend + MySQL 8.0 / Redis Playwright Smoke Suites**:
   - `cmdb` 10/10, `deploy:api` 5/5, `deploy` 18/18, `service` 21/21 (**54/54 PASS**, plus `observability` 5/5 = **59/59 PASS** on combined candidate).
4. **Go `-race` Verification**:
   - Hosted GitHub CI `Backend Tests` (Linux MySQL `-race` across full `modules/business/...`, including `modules/business/deploy`) **PASS**; local Windows MinGW64 CGO `-race` observed **0 DATA RACE** across 30/31 business packages.

## Explicit Remaining Gaps

None. Maintainer Human Gate sign-off completed on 2026-12-08; manifest status transitioned to `completed`.
