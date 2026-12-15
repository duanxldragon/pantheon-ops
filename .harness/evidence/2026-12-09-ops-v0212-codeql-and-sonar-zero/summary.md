# Summary: 2026-12-09-ops-v0212-codeql-and-sonar-zero

## Background & Scope

After PR #258 (`b6bd5fb7`) cleared `604 / 605` historical SonarCloud Code Smells on `duanxldragon_pantheon-ops` `main`, two remaining quality & security items required final closure:

1. **SonarCloud (`1` remaining issue on `main`)**: `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx:280` (`typescript:S3776`, Cognitive Complexity `16 > 15`).
2. **GitHub Security and quality (`8` open CodeQL alerts on `main`)**:
   - **Platform Layer (`1` alert, `#65`)**: `go/log-injection` at `backend/internal/middleware/request_context_middleware.go:28` inherited from `pantheon-base`.
   - **Business Domain (`7` alerts, `#76, #81, #82, #83, #84, #85, #86`)**: `js/client-side-request-forgery` at `frontend/src/modules/business/k8s/api.ts` where `clusterId` flowed from `opsContextStore` into URL path segments without `encodeURIComponent(...)`.

## Remediation Highlights

1. **Base-First Platform Upgrade (`pantheon-base-v0.21.2` @ `f1ba3232ece8d14a80a901f63b9e600f8bb1d328`)**:
   - Merged `pantheon-base` PR #552 (`0f01b6c4 -> f1ba3232`, all 35 Release Gate / SonarCloud / CodeQL / Full Smoke checks green), published immutable release `pantheon-base-v0.21.2`, and upgraded `pantheon-ops` via `fetch:base-release` + `rebuild:from-base` (`901` shared files `0` unexpected drift), inheriting `auditpolicy.Match` untainted registered-route return and `logging.SanitizeLogValue` `strings.ReplaceAll` CR/LF barrier to close CodeQL Alert `#65`.
2. **Business K8s API URL Sanitization (`frontend/src/modules/business/k8s/api.ts`)**:
   - Wrapped all `${clusterId}`, `${id}`, and `${name}` cluster/namespace/workload-YAML/configmap/secret/service/OIDC path segments with `encodeURIComponent(String(...))` / `encodeURIComponent(...)`, closing all 7 CodeQL `js/client-side-request-forgery` alerts (`#76, #81..#86`).
3. **Final SonarCloud Cognitive Complexity Decomposition (`frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`)**:
   - Extracted `useTaskMonitoringController`, `useAutoTaskMonitoringSync`, `useTaskTemplateAndRollbackIds`, and pure DAG/host/URL helpers so every function/hook in `DeployTaskDetail.tsx` has Cognitive Complexity `<= 11` (`< 15`), closing the final SonarCloud issue on `main`.

## Key Verification

- `check:shared-drift`: `901` shared files compared against `pantheon-base-v0.21.2` (`891` identical, `10` allowlisted, `0` unexpected drift, `36` derived business migrations verified).
- `go test -count=1 ./pkg/auditpolicy/... ./pkg/logging/... ./internal/middleware/...`: PASS.
- `npm --prefix frontend run type-check`, `npm --prefix frontend run lint`, `npm --prefix frontend run build` (15 prebuild gates + Vite production bundle), and business unit tests: PASS.
- All strict L2 Harness gates and independent L2 review (`approved, 0 findings`) passed.

## Closeout (2026-12-15)

- Disposition: `completed`.
- Basis: v0.21.2 消费、CodeQL 8 项与最后 1 个 SonarCloud 异味已清零并评审通过；相关修复仍保留在当前主干，维护者确认接受。
- Evidence: historical implementation, verification, and review artifacts above remain preserved; this closeout only updates task lifecycle disposition.
