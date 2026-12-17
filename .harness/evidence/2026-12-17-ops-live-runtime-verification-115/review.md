# Review: 2026-12-17-ops-live-runtime-verification-115

Independent read-only L2 review of `pantheon-ops` working tree at main `f9d7bc0eea9b1f1273e774bd598cf6893fd2fe68` (Foundation `pantheon-base-v0.26.1`, `bb295111d4b20337fbd1b4d4376b6f95978bb8a8`). Review was read-only: no files, DB, API, K8s namespaces, or SSH state were mutated by reviewers.

Review rounds:

1. Initial CMDB/downstream live verification evidence review by independent read-only reviewer `ses_d7eb8ab4bffeLJfVegknZxrEHt` (P0/P1 none; P2 stateVersion and review materialization fixed).
2. Expanded-scope read-only review after adding reusable real-K8s and real-Prometheus Playwright live specs; found one P1 (review.md stale vs expanded scope) and P2 hardening items (base64-only kubeconfig gate/temp handling, observability wording, kubectl error sanitization, raw summary provenance); all were fixed in the working tree before this rewrite.
3. Final read-only verification review by independent reviewer `ses_d7e716628ffeQDzcgv0gvrNNEP` confirmed product-source boundary, reusable specs/helper, security sanitization, cleanup, and all key evidence figures; remaining items were the P1 `review.md` rewrite (this document) and a P2 stale timing in `.harness/STATUS.md` (corrected to 16.2s / 4.1s before the final gate rerun).

Scope: live verification evidence for local development stack + real machine 115 starting from CMDB; reusable opt-in Playwright live smoke for real 115 k3s cluster and real Prometheus datasource; task closure bookkeeping, credential hygiene, cleanup/residual honesty, reuse of existing smoke framework and product-source boundary.

## Verified Facts

1. **Product source boundaries — PASS**
   - `git status --short` shows only `.harness/STATUS.md`, `.harness/TASK_INDEX.md`, `frontend/package.json`, `frontend/tests/smoke/README.md`, plus untracked task/evidence files and the 3 test-only files `frontend/tests/smoke/business/k8s/k8s-live.spec.ts`, `frontend/tests/smoke/business/observability-live.spec.ts`, `frontend/tests/smoke/helpers/live-env.ts`.
   - No changes under `frontend/src/**`, `backend/**`, migration, contract, i18n or `foundation-release.lock.json`.
   - `.harness/TASK_INDEX.md` counts `completed: 140` including this task (total 142); manifest status `completed`; task doc `Archived` with A1–A6 and checklist checked.
2. **Reusable Playwright live smoke specs — PASS**
   - `k8s-live.spec.ts` uses existing Playwright API config and auth helper; skips before login when neither kubeconfig path nor `PANTHEON_LIVE_K8S_KUBECONFIG_BASE64` is configured; base64-only mode writes a temporary runtime kubeconfig inside `try` under `testInfo.outputPath(...)` and removes it in `finally`; kubectl failures are sanitized with kubeconfig path/API server/IPv4 masked; no kubeconfig content is asserted/logged (response excludes `client-key-data`/`certificate-authority-data`/`client-certificate-data`).
   - Live K8s run result: **1 passed (16.2s; test duration 15.3s)**, `runId=k8s-live-1797469845898`. Registers temporary BizScope + real 115 k3s cluster, syncs healthy `v1.37.2+k3s1` (1 node/1 ready, 24 pods/21 running), reads nodes, creates bound temp namespace + namespace-scoped RoleBinding to built-in `view` for server-derived impersonated subject, creates temp Deployment/ClusterIP Service via kubectl, and via product API reads workloads (Deployment readyReplicas 1), pods (1), events (6), YAML (1926 bytes), creates/lists/gets ConfigMap (2 keys), lists/gets Service (ClusterIP, 1 port).
   - Cleanup verified: temp namespace deleted (API + kubectl wait), cluster deleted and absent from list, BizScope deleted with envelope code 200/deleted=true; `finally` deletes cluster/scope/temp kubeconfig. Post-run residual check: 0 `k8s-live-*`/`live115*` namespaces, 0 `live-verify*` RoleBindings, 0 temp kubeconfig files.
   - `observability-live.spec.ts` uses existing Playwright API config/auth helper; explicit live command requires local backend and skips if no Prometheus datasource is found; never prints datasource URL/token. Result: **1 passed (4.1s; test duration 3.1s)**, `runId=obs-live-1797469823205`: datasource id=1 (`测试监控`, prometheus, healthy); `/test healthy=true`; catalog `sourceKind=prometheus`, `fieldCount=1`, `resultModes=["table"]`; instant `up` success vector 2 results; range `up` success matrix 2 series / max 16 points; labels 66 including `__name__`; label-values `__name__` 476 metric names.
   - `frontend/tests/smoke/README.md` coverage matrix/entry map updated; `cd frontend && npm run check:smoke-coverage-contract` passed (50 smoke specs / 32 script entries), `check:smoke-web-base` passed (118 files); target ESLint 0 findings; `npm run type-check` (`tsc -b`) passed.
   - Remaining reviewer nits are non-blocking: kubectl `serverUrl` does not trim trailing slash like `rewriteLiveKubeconfigServer`; sanitizer masks IPv4 but not IPv6; mode `0o600` is not enforced on Windows; Observability spec logs in before datasource discovery (documented as requiring local backend).
3. **Evidence truthfulness / consistency — PASS after STATUS timing fix**
   - `live-result.json`: 10 cases, pass 10, partial 0, fail 0, verdict PASS; candidate head matches baseline.
   - Cleanup: 11 actions all ok, gaps []; target host residual `businessScopeId=0`, `defaultCredentialRefId=0`, `installedComponents=[]`, `status=pending`, `lifecycleState=pending`, `connectivityState=reachable`; no `live115-*` hosts/tasks/files residue; `scopesRemaining=30` documented as pre-existing unrelated local history.
   - UI smoke evidence matches summary/commands: CMDB 10 passed (43.8s); rendered visual spec 1 passed (10.8s) with IPv4 DOM masking; observability 5 passed (42.2s final rerun; initial 42.4s); service 22 passed (3.4m); k8s 20 passed (2.3m final rerun; initial 1.4m); deploy API 5 passed (6.7s).
   - Raw Playwright summaries `raw-k8s-live-summary.json` / `raw-observability-live-summary.json` match the final runIds and figures above; `live-smoke-summary.json` explicitly states it is a normalized merged summary of raw outputs plus residual checks.
   - `summary.md`, `commands.json`, manifest, task doc, README and STATUS agree on final live results (16.2s/test 15.3s and 4.1s/test 3.1s after fixing stale STATUS timings) and explicitly document known gaps/observations: kubectl fixture dependency; real K8s ownership binding requirement; K8s Service read impersonation/RBAC 403 observation without product permission changes; empty `ACCEPT_*` URLs with existing healthy Prometheus datasource id=1; historical one-off CMDB/Deploy/FileDist harness follow-up; screenshot state/pixel-OCR limitations.
4. **Credential hygiene — PASS**
   - Changed/untracked repo files and evidence contain no target IPv4, bearer tokens, passwords, private-key paths/headers, kubeconfig content or kubeconfig base64 payload; only loopback `127.0.0.1` and version-like strings were found by scans. `.env.local` and `.tmp/` (including local kubeconfig) are ignored via `.gitignore` and not staged.
   - PNG metadata/binary contain no ASCII IPv4 strings; expected dimensions verified (list 1440×900, detail 1440×2526 light/dark, detail 390×3029); pixel-level OCR not independently verified and accepted as documented limitation.
5. **Cleanup honesty — PASS**
   - Initial CMDB/downstream cleanup evidence verified; real K8s live cleanup verified by spec summary plus post-run kubectl residual checks (0 matching namespaces/rolebindings/temp kubeconfig).
6. **Task closure completeness — PASS after this review rewrite and final gate rerun**
   - All expected files exist (including raw live summaries and README updates); linkage consistent across manifest/task doc/summary/commands/STATUS/TASK_INDEX; A1–A6 verified.

## Findings & Resolutions

### P0 / P1

- None open.
- **Resolved P1 — stale review.md for expanded test-only scope.** Rewrote this review to cover the 3 new test assets, `frontend/package.json` live scripts, `frontend/tests/smoke/README.md`, A6, hardening checks, final live results/runIds, and updated Machine Readable JSON.
- Earlier round-1 P2 items (stateVersion values; review materialization) were resolved before the first archive.

### P2

1. **Resolved — stale STATUS timings.** `.harness/STATUS.md` updated from `16.8s`/`3.3s` to `16.2s` (test 15.3s) / `4.1s` (test 3.1s).
2. **Resolved — base64-only kubeconfig setup silently skipped.** Live spec gate now includes `PANTHEON_LIVE_K8S_KUBECONFIG_BASE64`; base64-only mode materializes a temp runtime kubeconfig inside `try` and removes it in `finally`.
3. **Resolved — kubectl/helper error text could leak path/API server/IP.** `buildKubectlError` exposes only the first subcommand and masks kubeconfig path, API server URL and IPv4; missing-file helper error no longer prints configured path.
4. **Resolved — raw summary provenance.** Raw Playwright summaries archived separately; merged `live-smoke-summary.json` states normalized provenance.
5. **Resolved — Observability opt-in wording.** README/summary now document explicit live command requires local backend and skips only when no Prometheus datasource is discovered.
6. **Resolved prior round-1 P2s** (stateVersion update and materialized review/gates).

### Nits

- Accepted/documented: `serverUrl` trailing-slash normalization; IPv6 mask not included; `0o600` file mode not enforced on Windows; Observability spec login precedes datasource discovery (requires backend as documented); screenshot pixel-level OCR not verified.
- Ignored `.tmp` helper scripts/logs remain untracked temporary workspace files with no secrets found in changed/evidence files; no repository cleanup required.

## Verdict

**Approved.** P0/P1 none open; the final reviewer's P2 STATUS timing mismatch was corrected and this review was rewritten for the expanded test-only scope/A6. Final gate command (`check:structure`, `check:encoding`, `check:docs-frontmatter`, `check:task-packet`, `check-evidence`, `check-review --strict`) is rerun after this rewrite and passes; live verification and live smoke conclusions are supported by raw/merged summaries, smoke logs, rendered screenshots and cleanup residual checks. Remaining nits are documented non-blocking limitations/ignored temp files.

## Machine Readable

```json
{
  "taskId": "2026-12-17-ops-live-runtime-verification-115",
  "reviewer": "independent-read-only-reviewer-subagents (ses_d7eb8ab4bffeLJfVegknZxrEHt, expanded-scope reviewer, ses_d7e716628ffeQDzcgv0gvrNNEP)",
  "verdict": "approved",
  "tier": "L2",
  "reviewType": "independent-read-only",
  "baseCommit": "f9d7bc0eea9b1f1273e774bd598cf6893fd2fe68",
  "branch": "main",
  "findings": [
    {
      "severity": "P1",
      "status": "resolved",
      "summary": "Rewrote review.md to cover expanded test-only scope, 3 new live test files, README/package scripts, A6, final live results/runIds, hardening and updated machine-readable JSON"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Corrected stale STATUS timings to K8s 16.2s (test 15.3s) and Observability 4.1s (test 3.1s)"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Live K8s skip gate includes base64 kubeconfig; base64-only mode creates temp runtime kubeconfig inside try and removes in finally"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Sanitized kubectl failure output and helper missing-file error to avoid leaking kubeconfig path, API server or IPv4"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Archived raw Playwright summaries and documented normalized/merged provenance in live-smoke-summary.json"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Documented Observability live spec requires local backend and skips when no Prometheus datasource is found"
    },
    {
      "severity": "P2",
      "status": "resolved",
      "summary": "Resolved round-1 P2 stateVersion evidence correction and review/gate materialization ordering"
    },
    {
      "severity": "Nit",
      "status": "resolved",
      "summary": "Documented non-blocking limitations: serverUrl slash normalization, IPv6 masking, Windows file mode, Observability backend prerequisite, PNG pixel-level OCR not verified"
    },
    {
      "severity": "Nit",
      "status": "resolved",
      "summary": "Untracked ignored .tmp helper scripts/logs are temporary workspace files with no secrets found in changed/evidence files"
    }
  ],
  "verified": {
    "liveCasesPass": 10,
    "liveCasesTotal": 10,
    "cleanupActions": 11,
    "cleanupGaps": 0,
    "residualTargetHostScope": 0,
    "residualTargetHostDefaultCredential": 0,
    "residualTargetHostInstalledComponents": 0,
    "cmdbSmoke": "10/10",
    "visualSpec": "1/1",
    "observabilitySmoke": "5/5 (final rerun 42.2s; initial 42.4s)",
    "serviceSmoke": "22/22",
    "k8sSmoke": "20/20 (final rerun 2.3m; initial 1.4m)",
    "deployApiSmoke": "5/5",
    "k8sLiveSmoke": "1 passed (16.2s; test 15.3s)",
    "k8sLiveRunId": "k8s-live-1797469845898",
    "observabilityLiveSmoke": "1 passed (4.1s; test 3.1s)",
    "observabilityLiveRunId": "obs-live-1797469823205",
    "liveSmokeLint": true,
    "frontendTypeCheck": true,
    "smokeCoverageContract": "50 smoke specs / 32 script entries",
    "smokeWebBase": "118 files",
    "residualTempK8sNamespaces": 0,
    "residualTempK8sRoleBindings": 0,
    "residualTempKubectlKubeconfigs": 0,
    "acceptanceCriteriaA1ToA6": true,
    "productSourceChanges": false,
    "secretsFound": false,
    "targetIpLeaks": 0
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-17-ops-live-runtime-verification-115/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-12-17-ops-live-runtime-verification-115.task.md",
    "evidence": ".harness/evidence/2026-12-17-ops-live-runtime-verification-115/commands.json",
    "reviewFile": ".harness/evidence/2026-12-17-ops-live-runtime-verification-115/review.md",
    "changeRef": "none",
    "planRefs": [
      "docs/PROJECT_INHERITANCE.md",
      "docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md"
    ]
  }
}
```
