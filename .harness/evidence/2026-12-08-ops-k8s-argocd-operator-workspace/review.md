# Review: 2026-12-08-ops-k8s-argocd-operator-workspace

Independent findings-first L2 code review conducted by a dedicated read-only review agent (`research` subagent `9664d511-4e4a-400b-9166-362fcf657489`) across all modified and created K8s and Argo CD workspace files, followed by full remediation, regression test expansion, and re-review verification.

## Findings & Resolutions

| ID | Severity | Status | Summary |
| --- | --- | --- | --- |
| S3-REV-01 | P1 | closed | Cross-page quick-jump buttons in `ClusterList.tsx`, `K8sRbacConsole.tsx`, `K8sContextBar.tsx`, and `ArgoCDAppDetailDrawer.tsx` used broader fallback permissions (`canView` / `canManage` / `oidc:view`) than the target routes' `RoutePermissionGuard` (`business:k8s:workload:list` for `/business/k8s/workload` and `business:k8s:rbac:view` for `/business/k8s/access`). Fixed by gating all `/business/k8s/workload` jumps strictly on `hasPerm('business:k8s:workload:list')` (including tree & flow graph nodes in `ArgoCDAppDetailDrawer`) and all `/business/k8s/access` jumps strictly on `hasPerm('business:k8s:rbac:view')`. |
| S3-REV-02 | P1 | closed | `WorkloadDetailDrawer.tsx` did not exempt intentionally `scaled_down` (`0/0`) workloads from `workloadHasAnomaly`, causing `0/0` scaled-down workloads with 0 abnormal pods and 0 Warning events to show a false anomaly alert on Overview. Fixed by matching `WorkloadList.tsx`'s `!(workload.status === 'scaled_down' && workload.replicas === 0)` exemption and adding a `scaled_down` (`0/0`) list + drawer regression check to `workload-anomaly-triage.test.tsx`. |
| S3-REV-03 | P2 | closed | `K8sRbacConsole.tsx` ignored `initialClusterId` transitions from a positive ID back to `undefined` (browser Back / sidebar reset), and `K8sRbacConsole` / `K8sAccessPage` issued ungated `getK8sRbacDrifts` / `K8sOidcWorkbench` requests for minimal `rbac:view`-only users. Fixed by tracking `prevInitialClusterIdRef` to clear `clusterId` on `number -> undefined` transitions, gating `getK8sRbacDrifts` on `canAckDrift` (`business:k8s:rbac:drift`), and gating `<K8sOidcWorkbench />` in `K8sAccessPage.tsx` on `oidc:view \| oidc:update \| oidc:export` (`BusinessForbiddenNotice` fallback), verified in `k8s-context-and-rbac-sync.test.tsx`. |
| S3-REV-04 | P3 | closed | Populated L2 Harness evidence artifacts (`summary.md`, `commands.json`, `review.md`) alongside 12 live 115 k3s & Argo CD screenshots and sanitized receipt `live/live-115-stage3-receipt.json`. |

## Compliance Checks

- **Do Not Touch**: Verified zero changes to `foundation-release.lock.json`, Base shared source, system-domain permissions, or migrations.
- **UI & i18n Contracts**: Verified `0` inline styles across all modified components (cleaned legacy inline styles in `ClusterList.tsx`, `K8sOidcWorkbench.tsx`, and `ArgoCDList.tsx`) and 100% 5-locale key parity (`5,796` keys across `zh-CN`/`en-US`/`ja-JP`/`ko-KR`/`fr-FR`).

## Verdict

Approved after remediation and re-review; manifest remains `in-progress` pending maintainer final visual and functional acceptance (Touchpoint ③).

## Machine Readable

```json
{
  "taskId": "2026-12-08-ops-k8s-argocd-operator-workspace",
  "reviewer": "independent research subagent (9664d511-4e4a-400b-9166-362fcf657489)",
  "verdict": "approved",
  "scope": "Developer namespace workload anomaly filter/triage & auto-selected abnormal Pod logs, Cluster Admin K8sContextBar scope badges & RBAC/OIDC deep-link permission check, Argo CD OutOfSync Manifest Diff & release outcome feedback, 5-locale i18n, unit/smoke tests, and live 115 k3s/ArgoCD verification.",
  "findings": [
    {
      "id": "S3-REV-01",
      "severity": "P1",
      "status": "closed",
      "summary": "Aligned cross-page quick jumps strictly with RoutePermissionGuard pagePermission (business:k8s:workload:list and business:k8s:rbac:view) across ClusterList, K8sContextBar, K8sRbacConsole, and ArgoCDAppDetailDrawer."
    },
    {
      "id": "S3-REV-02",
      "severity": "P1",
      "status": "closed",
      "summary": "Exempted intentionally scaled_down (0/0) workloads from WorkloadDetailDrawer overview anomaly alert when 0 abnormal pods and 0 Warning events exist."
    },
    {
      "id": "S3-REV-03",
      "severity": "P2",
      "status": "closed",
      "summary": "Handled number -> undefined initialClusterId resets in K8sRbacConsole and gated getK8sRbacDrifts and K8sOidcWorkbench on their respective RBAC drift and OIDC permissions."
    },
    {
      "id": "S3-REV-04",
      "severity": "P3",
      "status": "closed",
      "summary": "Completed L2 summary.md, commands.json, review.md, and live 115 k3s/ArgoCD runtime evidence."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-08-ops-k8s-argocd-operator-workspace/manifest.json",
    "taskDoc": "docs/harness/tasks/2026-12-08-ops-k8s-argocd-operator-workspace.task.md",
    "evidence": ".harness/evidence/2026-12-08-ops-k8s-argocd-operator-workspace/commands.json",
    "reviewFile": ".harness/evidence/2026-12-08-ops-k8s-argocd-operator-workspace/review.md",
    "runtimeEvidence": ".harness/evidence/2026-12-08-ops-k8s-argocd-operator-workspace/live/live-115-stage3-receipt.json",
    "changeRef": "none",
    "planRefs": []
  }
}
```
