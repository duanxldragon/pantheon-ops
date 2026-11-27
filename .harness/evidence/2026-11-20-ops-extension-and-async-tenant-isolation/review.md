# T14 Review — 扩展业务与异步链路租户隔离

Findings-first review，候选绑定 `ce8e114f011b2492c755c6bb0b3993827b7fb4d6` + 工作树。

## Machine Readable

```json
{
  "taskId": "2026-11-20-ops-extension-and-async-tenant-isolation",
  "candidate": "ce8e114f011b2492c755c6bb0b3993827b7fb4d6+worktree",
  "verdict": "approved with documented P2 follow-up",
  "findings": [
    {
      "id": "T14-R1",
      "severity": "high",
      "status": "fixed",
      "summary": "cmdb group CRUD/export/import read and wrote biz_cmdb_group without tenant filtering despite the model carrying tenant_id.",
      "resolution": "GroupService now clones with tenant context, scopes every group/parent/member/host query, and stamps tenant_id on create/import; handlers bind tenant.FromGin per request.",
      "evidence": "modules/business/cmdb/group/group_service.go, group_handler.go, group_import_export.go; TestGroupTenantIsolationAcrossListGetUpdateDeleteAndImport"
    },
    {
      "id": "T14-R2",
      "severity": "high",
      "status": "fixed",
      "summary": "group.Host projection lacked tenant_id, so scoped host membership queries could fail or bypass tenant filtering.",
      "resolution": "Added tenant_id column to the projection; membership queries now run through tenantScoped + DataScope.",
      "evidence": "modules/business/cmdb/group/group_model.go:27"
    },
    {
      "id": "T14-R3",
      "severity": "medium",
      "status": "verified",
      "summary": "ArgoCD webhook paths could accept cross-tenant or ambiguous events.",
      "resolution": "T14 tenant fail-closed logic (tenantOfSameTenant, ambiguity refusal) verified by argocd tenant/webhook tests; inbound identity/secret ownership remains T12.",
      "evidence": "modules/business/cicd/argocd/argocd_webhook.go; argocd test run 84.9s green"
    },
    {
      "id": "T14-R4",
      "severity": "medium",
      "status": "verified",
      "summary": "Async filedist/deploy work must keep the originating tenant across restart and retry.",
      "resolution": "Tenant-scoped clones and persisted tenant_id in filedist/deploy async paths; tenant_async_recovery and filedist tenant/data-scope tests pass.",
      "evidence": "filedist 64.3s green; deploy tenant tests run inside full deploy suite"
    },
    {
      "id": "T14-R5",
      "severity": "medium",
      "status": "accepted-gap",
      "summary": "cmdb capability group-condition lookup used during deploy target resolution is not tenant-filtered.",
      "rationale": "Resolved host rows remain DataScope-filtered; no cross-tenant read observed. Recorded as classification gap rather than an unverified fix in a cross-module capability."
    },
    {
      "id": "T14-R6",
      "severity": "medium",
      "status": "accepted-gap",
      "summary": "service/deploy/cmdb core modules keep tenant_id columns but rely on T01 DataScope/dept isolation instead of request-level tenant filters.",
      "rationale": "Out of T14 extension scope; tracked against the T01 core-tenant contract and real two-tenant acceptance in T19."
    },
    {
      "id": "T14-R7",
      "severity": "low",
      "status": "accepted-gap",
      "summary": "Real ArgoCD/Gitea providers, signed webhooks and cross-tenant callbacks cannot be exercised without Base CSRF exemption/release or live services.",
      "rationale": "Delegated to T12 (mount/auth) and T19 (real environment)."
    }
  ],
  "checks": {
    "tableAudit": "53 unique business tables: 47 tenant-owned, 5 scope/dept-derived, 1 global metadata; no implicit shared business tables.",
    "tests": "group two-tenant counterexamples, cmdb full suite, tenant-focused argocd/filedist/k8s/observability suites all green.",
    "build": "go build ./modules/business/cmdb/... and go vet group exit 0."
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-20-ops-extension-and-async-tenant-isolation/manifest.json",
    "evidence": ".harness/evidence/2026-11-20-ops-extension-and-async-tenant-isolation/commands.json",
    "reviewFile": ".harness/evidence/2026-11-20-ops-extension-and-async-tenant-isolation/review.md",
    "changeRef": "none",
    "planRefs": [".harness/tasks/2026-11-20-ops-review-remediation/plan.md"],
    "summary": ".harness/evidence/2026-11-20-ops-extension-and-async-tenant-isolation/summary.md",
    "commands": ".harness/evidence/2026-11-20-ops-extension-and-async-tenant-isolation/commands.json"
  }
}
```
