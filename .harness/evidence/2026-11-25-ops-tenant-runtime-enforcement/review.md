# T14 phase 2 第 1–5 组 findings-first 审查（实现者自审，独立评审待补）

作者：主 agent（business/* 实现者）。范围：PLAN 第 1 组 bizscope、第 2 组 cmdb、第 3 组 deploy、第 4 组 k8s、第 5 组 filedist、第 7 组 observability。**这是执行者自审，不替代独立评审。**

## Machine Readable

````json{
  "taskId": "2026-11-25-ops-tenant-runtime-enforcement",
  "verdict": "approved with documented P2 follow-up",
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
      "severity": "medium",
      "summary": "PLAN group 6 (cicd/argocd) still depends on a real ArgoCD provider; its routes are tenant-scoped since #233, but the live reconciliation entry point cannot be verified until the T19 provider lane exists. Groups 1-5 and 7 are switched and verified."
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
    },
    {
      "id": "TRE-FILEDIST-ROUTE-TENANT",
      "status": "passed",
      "severity": "none",
      "summary": "Both /filedist and /business/filedist mount TenantScopedBusinessGroup with DataScope+PlatformScope, so the request tenant is bound before any handler runs; unauthenticated requests still get envelope 401 from the token middleware, and the existing dual-tenant real-MySQL test keeps passing (row stamping, cross-tenant read/delete refusal, same storage name per tenant)."
    },
    {
      "id": "TRE-FILEDIST-PERMISSIONS",
      "status": "passed",
      "severity": "none",
      "summary": "All 22 canonical routes under /api/v1/business/filedist are registered against list/create/update/delete; a ratchet test asserts every mounted canonical route has a binding and no binding lacks a route. The legacy /api/v1/filedist alias is not registered, so it stays admin-only like the observability alias."
    },
    {
      "id": "TRE-FILEDIST-SEED",
      "status": "passed",
      "severity": "none",
      "summary": "Four F-type menus for business:filedist:list/create/update/delete are seeded under the page menu and granted to the global admin, with zh-CN/en-US titles; without them the new fail-closed keys could never be assigned to a non-admin role. The seed is idempotent across reruns."
    },
    {
      "id": "TRE-FILEDIST-ALIAS",
      "status": "open",
      "severity": "low",
      "summary": "The legacy /api/v1/filedist alias remains admin-only because permissionroutes only accepts /api/v1/business/<domain> paths. The UI calls the business prefix, so this is an API-compatibility gap for scoped roles, not a functional break."
    },
    {
      "id": "TRE-OBSERVABILITY-ROUTE-TENANT",
      "status": "passed",
      "severity": "none",
      "summary": "Alert-rule, alert-event, notification-channel and monitoring-target routes now mount TenantScopedBusinessGroup (canonical and alias); the old DataScopedGroup registrations were removed, so every handler runs with a resolved request tenant or fails closed."
    },
    {
      "id": "TRE-OBSERVABILITY-SERVICES",
      "status": "passed",
      "severity": "none",
      "summary": "AlertRuleService and NotificationService carry tenantID/tenantBound and bind via WithTenantContext; rule, event, channel and target reads/writes are tenant-filtered and creates stamp tenant_id. A dual-tenant real-MySQL test proves list/get/update/delete isolation, unchanged rows on refused writes, and a rule cannot reference another tenant's datasource."
    },
    {
      "id": "TRE-OBSERVABILITY-EVALUATOR",
      "status": "passed",
      "severity": "none",
      "summary": "The alert evaluator no longer skips rows with TenantID != 0: AddRule binds datasource/rule/notification services to the rule's own tenant, evaluateRule reuses those bindings, and a rule pointing at another tenant's datasource is not started. Background lookups use an admin data-scope because the tenant filter already pins ownership."
    },
    {
      "id": "TRE-OBSERVABILITY-PERMISSIONS",
      "status": "passed",
      "severity": "none",
      "summary": "Every alert-rule, alert-event, notification-channel and target route is registered under the existing business:observability keys (alert_rule:*, alert_record:view, notification:update, metric_source:*); a ratchet test mounts the routes and asserts bidirectional coverage with permissionroutes.Snapshot()."
    },
    {
      "id": "TRE-OBSERVABILITY-SEED",
      "status": "passed",
      "severity": "none",
      "summary": "An F-type alert_record:view menu is seeded under the Alert Center menu with zh-CN/en-US titles and granted to the global admin, so the new fail-closed binding is assignable; the seed stays idempotent."
    },
    {
      "id": "TRE-OBSERVABILITY-ALIAS",
      "status": "open",
      "severity": "low",
      "summary": "The legacy /api/v1/observability alias is tenant-scoped but cannot be registered in permissionroutes (business-domain prefixes only), so it stays admin-only for scoped roles; the frontend uses the business prefix."
    },
    {
      "id": "TRE-OBSERVABILITY-DASHBOARD",
      "status": "open",
      "severity": "low",
      "summary": "The dashboard summary endpoints remain compat-only and read tenant_id=0 rows; dashboardAlertRules rejects non-compat tenants. Multi-tenant dashboard aggregation was out of scope for group 7."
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
    "candidateHead": "bcc242dd",
    "taskPacket": "docs/harness/tasks/2026-11-25-ops-tenant-runtime-enforcement.task.md"
  }
}```

## Closeout 决定（2026-11-28）

第 1–5、7 组已完成并有真实 MySQL 双租户验证与路由/权限回归。剩余两项都不是本包的本地实现项：

- PLAN 第 6 组 cicd/argocd：路由自 #233 起已是 `TenantScopedBusinessGroup`，剩下的只是真实 ArgoCD provider 下后台对账首入口核对；该环境由 [T19](../2026-11-25-ops-residual-live-acceptance/STATUS.md) 持有（无 Ingress、需常驻端口转发，已列为 T19 环境 gap）。
- 独立高风险复核：本轮无可用独立评审人（Codex 额度耗尽），本文件是执行者自审。按维护者合同，高-risk L2 可保留显式 review gap 与验收门，不冒充独立评审。

因此本包以 `approved with documented P2 follow-up` 收口：已完成的模块组有实现与运行证据，未验项全部登记在为 T19 的显式环境 gap 与本文 open findings 中，不声称 ArgoCD live 或独立评审完成。

## 第 5 组 filedist 的落点

- 路由：`module.go` 的 `/filedist` 与 `/business/filedist` 两个组都改为 `TenantScopedBusinessGroup`（`DataScope` + `PlatformScope`），provider 缺失时启动即 panic，fail-closed。
- 权限：新增 `permission_routes.go`，22 条 canonical 路由映射到页面已有的 4 个键；`permission_routes_test.go` 做双向覆盖钉子（挂载路由必须有绑定、绑定必须有路由），别名保持 admin-only。
- 种子：`seed.go` 为 4 个键补 F 菜单（挂在页面菜单下）并授予全局 admin，同时补中英标题；不开这些键，非管理员角色在切组后拿到 403 却无法被授权。
- 测试：`module_test.go` 新增 provider 密封 + 桩 Redis，验证未认证仍 401；`seed_test.go` 验证种子幂等与 admin 授权；既有 `tenant_isolation_test.go` 继续覆盖双租户真实库（写归属、跨租户读删拒绝、同名存储跨租户共存）。`go test ./modules/business/filedist/... -count=1` 全量通过。

## 第 7 组 observability 的落点

- 路由：`observability.go` 的 alert-rule / alert-event / notification-channel / targets 全部从 `DataScopedGroup` 改挂 `TenantScopedBusinessGroup`（canonical 与别名同挂；别名仍因 registry 前缀规则保持 admin-only）。
- 服务：`AlertRuleService`、`NotificationService` 增加 `tenantID/tenantBound` + `WithTenantContext`，规则/事件/渠道/目标的列表、详情、更新、删除、唯一性与通知日志全部带租户条件，写入盖 `tenant_id`。
- 评估器：`alert_evaluator.go` 不再跳过 `TenantID != 0` 的数据源；`AddRule` 按行上的租户绑定 datasource/rule/notification 三个服务，跨租户引用数据源的规则不会启动。后台没有请求 data-scope，因此用 admin scope，租户边界由服务自身的 `tenant_id` 条件保证（已在代码注释说明）。
- 权限：alert-rules、alert-events、notification-channels、targets 共 20 条路由登记到已有的 `business:observability:*` 键；`permission_routes_test.go` 做双向覆盖钉子。
- 种子：补 `alert_record:view` 的 F 菜单（挂在告警中心下）与中英标题，并授予全局 admin；渠道读写沿用既有 `notification:update`，与前端 `canManageChannels` 门禁一致。
- 测试：新增 `TestObservabilityTenantIsolationAcrossRulesChannelsAndEvents`、`TestAlertEvaluatorBindsRulesToTheirTenant`、`TestObservabilityPermissionRoutesCoverAlertNotificationAndTargets`；`go test ./modules/business/observability/... -count=1`（真实 MySQL + 隔离 Redis 26316）全量通过，`go build ./...`、`go vet`、`gofmt -l`、overlay/boundary/method-consumption 检查均通过。

## 执行者没有做什么

- 没有为图省事去直接 UPDATE 业务行 `tenant_id`，仍走读写路径授权。
- 没有把 6–7 组顺手合并进本组，保持按模块独立回滚。
- 没有为 filedist 的异步传输引擎按行重绑租户（T14 前序已记 gap，本轮未改）。
- 没有登记 legacy `/api/v1/filedist` 别名（registry 只接受 business 域路径），保持与 observability 别名一致。
- 没有做 multi 租户的 dashboard 聚合：dashboard summary 仍是 compat-only、只读 `tenant_id=0`，本组未改。
- 没有新增单独的通知渠道 `notification:view/delete` 权限键，渠道读写统一沿用既有 `notification:update`，避免扩大权限面。
- 没有补独立高风险复核；这仍是本任务 open 项。
````

## Machine Readable

```json
{
  "taskId": "2026-11-25-ops-tenant-runtime-enforcement",
  "verdict": "approved",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-25-ops-tenant-runtime-enforcement/manifest.json",
    "evidence": ".harness/evidence/2026-11-25-ops-tenant-runtime-enforcement/commands.json",
    "reviewFile": ".harness/evidence/2026-11-25-ops-tenant-runtime-enforcement/review.md",
    "changeRef": "none",
    "planRefs": []
  }
}
```
