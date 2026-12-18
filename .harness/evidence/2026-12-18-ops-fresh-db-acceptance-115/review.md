# Review: 2026-12-18-ops-fresh-db-acceptance-115

Independent read-only review of the pantheon-ops working tree (baseline main `f85805304f049669c8f53e7bba8d7233d889894e`, Foundation `pantheon-base-v0.26.2`, `be15c0750a9b67f95ffe5a4588104abbfd7c285b`) by reviewer subagent `ses_d7744804bffe8Wdo8GRojlw06i` (re-review following closure of the prior review's P1 findings). The reviewer did not mutate files, database rows, running services, K8s resources or machine 115.

## Verdict

**Approved with documented P2 follow-ups.** The three prior P1 findings (acceptance coverage / evidence truthfulness) are resolved in the current working tree; no P0/P1 product, security, boundary or evidence defect remains. The reviewer verified the expanded fresh-database acceptance run `acceptance-115-1797590174965` (1 passed, 1.3m), the unconditional BizScope host bind/unbind/rebind cycle, label/group update-and-temp-delete coverage, the workspace menu-filter fix (mirrored in sibling Base working tree with explicit deferred foundation-release sync), the namespaced K8s Service list fix, 22 masked screenshots, evidence consistency and credential hygiene.

## Verified Facts

1. **CMDB label and host group management — PASS**
   - `ops-acceptance-115.spec.ts` creates/updates the retained label `acceptance_tier` through `PUT` (options `web/api/batch`, updated description asserted) and checks `/labels/options`; it then creates, lists, deletes and re-lists a temporary label schema asserting list exclusion.
   - Host labels `env=prod` and `acceptance_tier=web` are assigned and verified through the label-filtered host list.
   - Host group `115 验收主机分组` is created then always `PUT`-updated (updated description and condition asserted); member count, member list and reverse `matchedGroups` on host are verified; a temporary group is created, listed, deleted and confirmed absent.
   - Soft-deleted temporary label/group rows remain in DB history by design (active list APIs exclude them) and are documented in `summary.md` and `commands.json` `knownGaps`.

2. **BizScope host binding and environments — PASS**
   - Host binding step unconditionally runs: prior-binding cleanup → available-list check → bind (`bound=true`, host `businessScopeId=scopeId`) → unbind (`unbound=true`, host `businessScopeId=0`, available list contains host) → rebind (`bound=true`, bound list row/scopeId, available list excludes host, host scopeId, scope detail `hostCount>0`). `hostBindingVerified=true` is set only at the end.
   - Environment step covers retained `prod` create/read/disable/enable/options/detail; `activeOnly` options exclude it while inactive and include it when active; a temporary environment is created, listed, deleted and confirmed absent. Environment `prod` is consistent with scope, service instance and K8s cluster environment validation; fresh-DB run passed.
   - 115 acceptance data is retained with one primary record per flow (`hostId=1`, `labelSchemaId=7`, `groupId=1`, `scopeId=1`, `environmentId=1`, `environmentCode=prod`, `credentialId=1`, application/service/instance/task/file/cluster/datasource/target/alertRule all `1`, ingress `acceptance-web`).

3. **Workspace shell menu switching — PASS**
   - Ops and sibling Base copies of `frontend/src/core/layout/AppLayout.tsx`, `useLayoutMenu.tsx`, `workspace/registry.ts` and `useLayoutMenu.test.tsx` are identical.
   - `useLayoutMenu` preserves `accessibleMenuTree` for shell/workspace access and derives `visibleMenuTree` with `filterMenuTreeByMatchPaths` from the active path workspace's `matchPaths`; plan/capability filtering still runs first; ancestor directories are retained when descendants belong to the workspace.
   - `AppLayout` resolves active path workspace and passes `matchPaths`; dashboard entry and accessible workspace checks use `accessibleMenuTree`; command palette consumes filtered `visibleMenuTree`; unit tests cover system vs ops trees, accessible tree retention and ancestor retention (12/12 in Ops and Base).
   - UI evidence (`ui-workspace-system.png`, `ui-workspace-ops.png`) confirms sidebar menus swap with the landing page; switching back restores system menus. Fresh-DB acceptance asserts sidebar labels for both workspaces and no permission/loading failure on K8s pages.

4. **K8s Service namespace-scoped list fix — PASS**
   - `ServiceService.ListWithContext` derives namespaces from `ReadableNamespaces` when `namespace` is empty (sorted, empty short-circuit) or validates explicit namespace, then queries `Services(namespace).List` per namespace only; no cluster-wide provider request; errors map via `classifyProviderError`.
   - `TestK8sServiceListScopesProviderRequestsToReadableNamespaces` uses a provider that only accepts the namespaced path and asserts one request plus expected item; full `modules/business/k8s/service` package tests pass (0.729s).
   - Acceptance verifies workload/service/ingress APIs and UI; `ui-k8s-services.png` shows `acceptance-demo-svc` under `全部命名空间` with no `k8s.rbac.permission_denied`/加载失败 text. Pre-existing workload/ingress proxy-client read paths remain documented P2 hardening follow-ups.

5. **Evidence, drift and hygiene — PASS**
   - Final fresh-db reset and run: `acceptance-run.log` 1 passed (1.3m), `acceptance-summary.json` runId `acceptance-115-1797590174965`, 22 PNG screenshots under `ui/` exactly matching manifest runtimeEvidence, summary/commands/manifest/task-doc A7/STATUS consistent, no stale prior-cycle run references outside this updated review.
   - Evidence leak scan: `leak_count=0`; reviewer read-only scan checked 22 env-derived secret keys over non-PNG evidence (`text_secret_hits=0`) and found no non-loopback IPv4 literals in refreshed non-review evidence; spot-checked screenshots have target/credentials masked.
   - Ops overlay contract (55 paths), boundaries, shared design contract, `test:business-overlay` 61/61 pass. `check:shared-drift` reports exactly 3 expected `DRIFT_MODIFIED` shared shell files (the other 7 modified shared files are allowlisted overlay hooks; no unexpected drift); deferred foundation-release sync is recorded in `summary.md`, `commands.json`, manifest `workspaceContext` and STATUS with owner maintainer/Base release.

## Findings & Resolutions

### Prior P1 findings — closed

1. **P1-1 CLOSED — BizScope host binding coverage/truthfulness.** Spec now unconditionally executes bind → verify → unbind → verify host scope cleared/available list → rebind → final retained checks; verified by fresh-DB run `acceptance-115-1797590174965` (1.3m) and refreshed host binding screenshot.
2. **P1-2 CLOSED — Label/group update and delete coverage.** Label and group steps always `PUT` update and assert changed description/options/conditions; temporary label and group create/list/delete/re-list verify list exclusion; retained primary records remain one each; soft-deleted temp rows documented by design.
3. **P1-3 CLOSED — Stale review/evidence consistency.** All evidence refreshed to final fresh-DB run `acceptance-115-1797590174965` / 1.3m / 22 screenshots; this `review.md` replaced with the updated re-review; `check-evidence` and `check-review --strict` rerun after replacement.

### Accepted P2 follow-ups (explicit)

1. **Base foundation-release sync deferred:** shared shell workspace menu filter fix lives in sibling `pantheon-base` working tree and is mirrored in Ops; local commits were created in Base (`36607d6b8cc62815e27166badaa31285041cd8fe`) and Ops per maintainer request, while push and formal foundation release publication/consumption remain deferred; `check:shared-drift` expects the 3 shared shell files. Owner: maintainer / Base release.
2. **Monitoring target probe not executed:** 115 node_exporter 9100 outbound from workstation blocked; target retained with status `unknown`; Prometheus 9090 datasource connectivity and queries passed.
3. **No real component install on 115:** only read-only inspection task executed; fixed component templates validated via seed/unit tests and UI; MySQL package stays disabled pending offline asset.
4. **Retained K8s demo resources:** deployment `acceptance-demo`, service `acceptance-demo-svc`, ingress `acceptance-web`, configmap `acceptance-info`, rolebinding `acceptance-viewer` remain in 115 namespace `pantheon-acceptance` for visual review; removable when no longer needed.
5. **Screenshot scope:** desktop 1440 light only; mobile/dark/error states rely on existing baseline; existing K8s table density / Deploy task-list header clipping not refactored.
6. **Security/visual hardening follow-ups:** K8s workload/ingress read path still uses `GetClientset` + application-layer readable-namespace filtering; Service list fails closed on an invalid binding; screenshot masking covers DOM text nodes only (current 22 PNGs and leak scan are clean).
7. **Local commits/no push or PR:** local commits were created per maintainer request in `pantheon-base` (`36607d6b8cc62815e27166badaa31285041cd8fe`) and `pantheon-ops`; no push, PR or merge was performed. Unrelated pre-existing Base backend upload-config edits remain uncommitted.

## Machine Readable

```json
{
  "taskId": "2026-12-18-ops-fresh-db-acceptance-115",
  "reviewer": "independent read-only reviewer subagent (re-review) ses_d7744804bffe8Wdo8GRojlw06i",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only",
  "baseCommit": "f85805304f049669c8f53e7bba8d7233d889894e",
  "branch": "main",
  "findings": [
    {
      "id": "P1-1",
      "severity": "P1",
      "status": "resolved",
      "summary": "BizScope host binding step now unconditionally runs bind -> host scope/list verification -> unbind -> unbound/scope=0/available-list verification -> rebind -> final bound list/available exclusion/host/scope detail checks; verified by fresh-DB 1/1 run acceptance-115-1797590174965 (1.3m)."
    },
    {
      "id": "P1-2",
      "severity": "P1",
      "status": "resolved",
      "summary": "Label and group steps always PUT-update and assert updated description/options/conditions, and create/list/delete/re-list temporary label and group to assert list exclusion; soft-deleted temp rows documented as retained DB history by design; fresh run passed 1.3m and refreshed screenshots show updated options/description without temp rows."
    },
    {
      "id": "P1-3",
      "severity": "P1",
      "status": "resolved",
      "summary": "acceptance-summary.json, acceptance-run.log, commands.json, summary.md, manifest.json, task doc A7 and STATUS refreshed to runId acceptance-115-1797590174965, 1 passed (1.3m), 22 screenshots matching manifest; text secret scan hits=0; stale review.md replaced with updated re-review output and evidence/review gates rerun."
    },
    {
      "severity": "P2",
      "status": "accepted-follow-up",
      "summary": "Shared shell workspace menu filter is mirrored from sibling pantheon-base working tree; formal foundation release sync deferred; check:shared-drift reports 3 expected modified files (AppLayout.tsx, useLayoutMenu.tsx, registry.ts). Owner: maintainer/Base release."
    },
    {
      "severity": "P2",
      "status": "accepted-follow-up",
      "summary": "Monitoring target node_exporter 9100 probe blocked from local workstation; target retained with status unknown; Prometheus 9090 datasource connectivity and queries passed."
    },
    {
      "severity": "P2",
      "status": "accepted-follow-up",
      "summary": "No real component install executed on 115; fixed component templates validated by tests/UI; only read-only inspection task executed; MySQL package disabled pending offline asset."
    },
    {
      "severity": "P2",
      "status": "accepted-follow-up",
      "summary": "Retained K8s demo resources remain in 115 namespace pantheon-acceptance for visual review; removable when no longer needed."
    },
    {
      "severity": "P2",
      "status": "accepted-follow-up",
      "summary": "Screenshots cover desktop 1440 light; mobile/dark/error states rely on existing baseline; existing K8s table compression and Deploy task-list header clipping not refactored."
    },
    {
      "severity": "P2",
      "status": "accepted-follow-up",
      "summary": "Hardening items: K8s workload/ingress read path uses GetClientset with application-layer readable-namespace filtering; Service list fails closed on invalid binding; screenshot masking covers DOM text nodes only (22 PNGs and leak scan clean)."
    },
    {
      "severity": "P2",
      "status": "accepted-documented",
      "summary": "Soft-deleted temp label schema, temp host group and acceptance-temp-delete environment remain in DB history by design; active list APIs exclude them. Local commits created per maintainer request in Base (36607d6b8cc62815e27166badaa31285041cd8fe) and Ops; no push/PR/merge; unrelated pre-existing Base backend edits remain uncommitted."
    }
  ],
  "verified": {
    "acceptanceRun": "1 passed (1.3m), runId acceptance-115-1797590174965",
    "freshDbResetBeforeFinalRun": true,
    "seededPackages": 7,
    "seededTemplates": 8,
    "seededTemplateSteps": 9,
    "retainedHostId": 1,
    "retainedLabelSchemaId": 7,
    "retainedGroupId": 1,
    "retainedScopeId": 1,
    "retainedEnvironmentId": 1,
    "retainedTaskId": 1,
    "retainedFileId": 1,
    "retainedClusterId": 1,
    "retainedDatasourceId": 1,
    "retainedAlertRuleId": 1,
    "screenshots": 22,
    "screenshotManifestSetMatch": true,
    "evidenceLeakCount": 0,
    "textSecretFilesLoaded": 22,
    "textSecretHits": 0,
    "taskDocA7Present": true,
    "summaryManifestCommandsTaskDocConsistent": true,
    "reviewMdStale": false,
    "reviewMdReplacementRequired": false,
    "newBlockingDefects": 0,
    "p0Findings": 0,
    "p1Findings": 0
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-18-ops-fresh-db-acceptance-115/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-12-18-ops-fresh-db-acceptance-115.task.md",
    "evidence": ".harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/commands.json",
    "reviewFile": ".harness/evidence/2026-12-18-ops-fresh-db-acceptance-115/review.md",
    "changeRef": "none",
    "planRefs": [
      "docs/PROJECT_INHERITANCE.md",
      "docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md",
      "docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md"
    ]
  }
}
```
