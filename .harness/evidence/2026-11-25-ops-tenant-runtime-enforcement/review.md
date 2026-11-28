# bizscope + cmdb + deploy + k8s 租户强制 findings-first 审查（实现者自审，独立评审待补）

作者：主 agent（business/* 实现者）。范围：PLAN 第 1 组 bizscope、第 2 组 cmdb、第 3 组 deploy、第 4 组 k8s。**这是执行者自审，不替代独立评审。**

## Machine Readable

```json
{
  "taskId": "2026-11-25-ops-tenant-runtime-enforcement",
  "verdict": "changes requested",
  "reviewerType": "implementer-self-review",
  "findings": [
    {
      "id": "TRE-BIZSCOPE-WRITE-OWNER",
      "status": "passed",
      "severity": "none",
      "summary": "Create/Import/CreateEnvironment stamp tenant_id from TenantOwnerID(); the isolated row now reads tenant_id=1 for tenant A instead of 0."
    },
    {
      "id": "TRE-BIZSCOPE-READ-SCOPE",
      "status": "passed",
      "severity": "none",
      "summary": "All scope and environment queries apply tenant.WithTenantScope; tenant B list returns 200 with 0 rows and no export leak, and guessed-id read/update/delete are refused with no side effect on tenant A."
    },
    {
      "id": "TRE-BIZSCOPE-COMPAT",
      "status": "passed",
      "severity": "none",
      "summary": "Compat context pins tenant_id=0: compat rows stay invisible to multi tenants and vice versa; proven in the real-MySQL test."
    },
    {
      "id": "TRE-BIZSCOPE-FAILCLOSED",
      "status": "passed",
      "severity": "none",
      "summary": "Route group switched to TenantScopedBusinessGroup with all 19 routes registered in permission_routes.go, so an unbound route cannot stay open to non-admins."
    },
    {
      "id": "TRE-CMDB-WRITE-OWNER",
      "status": "passed",
      "severity": "none",
      "summary": "CMDB host and label Create/Import stamp tenant_id from TenantOwnerID(); the live lane reads the tenant A id in biz_cmdb_host, biz_cmdb_label_schema and biz_cmdb_group (v49)."
    },
    {
      "id": "TRE-CMDB-READ-SCOPE",
      "status": "passed",
      "severity": "none",
      "summary": "Host/label/group queries, exports, imports, ipExists, label uniqueness and in-use checks are tenant-scoped; tenant B gets 200 with no tenant A rows, exports do not leak, and guessed ids are refused for all three tables (v50-v51)."
    },
    {
      "id": "TRE-CMDB-FAILCLOSED",
      "status": "passed",
      "severity": "none",
      "summary": "All three CMDB modules mount TenantScopedBusinessGroup; the existing permission routes already cover every host/group/label route, so the switch did not open an unregistered route."
    },
    {
      "id": "TRE-CMDB-NATURAL-KEYS",
      "status": "passed",
      "severity": "none",
      "summary": "The same host IP and the same label key can be created once per tenant; the natural keys are tenant-first and one tenant cannot block the other."
    },
    {
      "id": "TRE-DEPLOY-WRITE-OWNER",
      "status": "passed",
      "severity": "none",
      "summary": "Deploy package/template/credential/task Create and Import stamp tenant_id from TenantOwnerID(); rollback copies the source task TenantID. Verified on real MySQL for two tenants."
    },
    {
      "id": "TRE-DEPLOY-READ-SCOPE",
      "status": "passed",
      "severity": "none",
      "summary": "All four top-level entities filter list/detail/options/stats/export/uniqueness/visibility through the tenant scope; tenant B cannot read or mutate tenant A's rows by guessed id and tenant A rows are unchanged."
    },
    {
      "id": "TRE-DEPLOY-COMPAT",
      "status": "passed",
      "severity": "none",
      "summary": "Compat context sees only tenant_id=0 packages and not multi-tenant rows; covered by TestDeployCompatModeKeepsTenantZeroPopulation."
    },
    {
      "id": "TRE-DEPLOY-FAILCLOSED",
      "status": "passed",
      "severity": "none",
      "summary": "The 64-route deploy group (plus the separate log-download group) mounts TenantScopedBusinessGroup; existing permission-route registration covers them."
    },
    {
      "id": "TRE-DEPLOY-CHILD-ROWS",
      "status": "open",
      "severity": "medium",
      "summary": "Deploy child rows have no tenant_id and are intentionally reached only through an already-checked task id. Any future direct child-row query must first load the parent task under tenant scope."
    },
    {
      "id": "TRE-DEPLOY-WORKER-REPLAY",
      "status": "open",
      "severity": "medium",
      "summary": "Queue recovery reads the task row without tenant scope and replays credential/package definitions from that row (the T04 contract). It does not re-check credential tenant ownership at the worker."
    },
    {
      "id": "TRE-K8S-ROUTE-TENANT",
      "status": "passed",
      "severity": "none",
      "summary": "The k8s main group, backup group and install group mount TenantScopedBusinessGroup; install keeps its original path and stays admin-only until permission routes are registered."
    },
    {
      "id": "TRE-K8S-ROOT-SCOPE",
      "status": "passed",
      "severity": "none",
      "summary": "Cluster, namespace binding, ingress, storage snapshots, helm, release and the four Velero roots apply tenant read filters and stamp TenantOwnerID on create; guessed-id reads/updates/deletes are refused and leave the other tenant's row unchanged."
    },
    {
      "id": "TRE-K8S-DERIVED",
      "status": "passed",
      "severity": "none",
      "summary": "Workload, ConfigMap, Secret, Service, Namespace, Release, Ingress, Storage and Backup rebind their cluster/namespace services in WithTenantContext, so live-resource authorization inherits the request tenant."
    },
    {
      "id": "TRE-K8S-RECONCILER",
      "status": "passed",
      "severity": "none",
      "summary": "The Velero reconciler and expiry cleanup rebind the cluster service to each durable row's TenantID before touching the cluster."
    },
    {
      "id": "TRE-K8S-INSTALL-PERMISSIONS",
      "status": "open",
      "severity": "medium",
      "summary": "The two install routes have no permission-route binding, so switching them to the fail-closed group makes them admin-only. Product must decide whether to expose them to scoped roles."
    },
    {
      "id": "TRE-K8S-DRILL",
      "status": "open",
      "severity": "medium",
      "summary": "biz_velero_drill has a TenantID column, but DrillService is not routed and not scoped; it must be finished before drill endpoints are exposed."
    },
    {
      "id": "TRE-K8S-RBAC",
      "status": "open",
      "severity": "low",
      "summary": "The namespace allow-list query filters cluster_id and namespace without an explicit tenant predicate; the cluster id is already validated by the tenant-bound cluster service in the same request."
    },
    {
      "id": "TRE-ENFORCEMENT-INCOMPLETE",
      "status": "open",
      "severity": "high",
      "summary": "PLAN groups 5-7 (filedist, cicd/argocd, observability) still mount DataScopedGroup, so multi-mode rows in those modules can still be written with tenant_id=0. Multi-tenant mode remains partially enforced by design until they land."
    },
    {
      "id": "TRE-BIZSCOPE-ERROR-SHAPE",
      "status": "open",
      "severity": "low",
      "summary": "Cross-tenant guessed ids answer envelope code 500 with a notFound message key because these modules map every business error to CodeError. Refusal is correct; the status shape is the module's pre-existing convention and was not changed here. CMDB uses the same shape."
    },
    {
      "id": "TRE-CAPABILITY-READER",
      "status": "open",
      "severity": "medium",
      "summary": "Cross-module capability reads (Service -> BizScopeReader, CMDB host -> BizScopeReader) still call an unbound background instance, so the tenant boundary is the caller module's own scope. Not changed in these groups."
    },
    {
      "id": "TRE-CMDB-INUSE-SCAN",
      "status": "open",
      "severity": "low",
      "summary": "Label in-use detection loads all hosts and groups for the current tenant on every delete; acceptable at current volumes but not paginated."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-25-ops-tenant-runtime-enforcement/manifest.json",
    "evidence": ".harness/evidence/2026-11-25-ops-tenant-runtime-enforcement/commands.json",
    "reviewFile": ".harness/evidence/2026-11-25-ops-tenant-runtime-enforcement/review.md",
    "summaryFile": ".harness/evidence/2026-11-25-ops-tenant-runtime-enforcement/summary.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-25-ops-tenant-runtime-enforcement/PLAN.md"
    ],
    "candidateHead": "1df9ba3d + uncommitted k8s worktree"
  }
}
```

## 为什么判 changes requested

bizscope、cmdb、deploy、k8s 这四组本身是干净的：写归属、读作用域、fail-closed 权限路由、compat 不变、真实 MySQL 测试都对得上；deploy 全量 269 个测试和 k8s 13 个包也通过。判 changes requested 的原因是**任务整体**还没完成：PLAN 里 5–7 组仍挂在 `DataScopedGroup` 上，multi 模式下这些模块的行依旧可能是 `tenant_id=0`。一个只覆盖 4/7 的"租户强制"不能按完成关闭。

## 执行者没有做的事

- 没有为了让 V4 变绿去直接 UPDATE 业务表的 `tenant_id`，而是改写入路径的办法。
- 没有把 5–7 组顺手一起改；那会让回滚粒度变成整仓。
- 没有把 k8s 的 live API 代理（workload/configmap/secret/service）也塞进一个空 Scoper：它们没有自有租户表，真正需要的是把租户传给 cluster/namespace 授权。
- 没有给 Velero drill 补半成品接口：它当前没有路由，先记为 gap，避免暴露未完成能力。
- 没有为了让 deploy worker“看起来按租户执行”而把队列恢复绑定到任务租户：那会破坏 T04 的全局凭据重放合同；改为保留 `TestAsyncRecoveryKeepsOriginatingTenant` 作为行为锚点。
- 没有改 bizscope / cmdb 的全局错误码映射（会动前端约定），只记为 gap。
- 没有宣称完整 race；本机 CGO 工具链不可用（cygwin gcc 拒绝 native Windows cgo，MinGW 不存在）。
- 实时 lane 的二进制是从未提交的工作区重建的；发布前应针对提交后的候选重跑一次。
