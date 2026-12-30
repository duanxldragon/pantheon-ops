---
title: Ops business capability contract matrix
doc_type: Contract
layer: business/*
status: Active
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/architecture/module-governance/2026-12-29-architecture-corrections.md
  - backend/modules/business/capability/capability.go
---

# Ops Business Capability Contract Matrix

本矩阵是跨业务模块 capability 的当前合同入口。接口签名由 Go 编译器约束；这里补齐 owner、消费者、范围、错误、超时/取消和幂等兼容语义。`v1` 表示当前仓库内的稳定合同版本，不等同于产品发布版本。

## 1. 公共 capability（`business/capability`）

| Contract v1                                                | Owner                     | Consumers                                                    | Scope / safety                                                                                                              | Error and compatibility                                                                                                            | Timeout / idempotency                                                                        |
| ---------------------------------------------------------- | ------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `BizScopeReader`                                           | BizScope                  | CMDB、Applications、Deploy、K8s、Observability、Credential   | `DataScopeReq` plus request tenant context                                                                                  | owner error is propagated; missing optional integration returns stable `business.*readerNotConfigured` or integration-disabled key | caller context controls cancellation; reads are repeatable                                   |
| `BizScopeReferenceReader`                                  | Applications、K8s、Deploy | BizScope delete guard                                        | owner query is tenant-scoped and excludes soft-deleted rows                                                                 | missing/incomplete readers fail-closed; live reference returns `business.bizscope.inUse`                                           | request context controls cancellation; read-only and idempotent                              |
| `CMDBHostReader` / `CMDBOwnershipCommand`                  | CMDB                      | BizScope、Applications、K8s、Deploy、Observability、FileDist | owner-side tenant and data scope; ownership command uses owner lock                                                         | unavailable capability fails closed for the affected integration                                                                   | caller context; bind/unbind are lock-protected and retry-safe by ownership checks            |
| `CMDBHostDiscoveryCapability`                              | CMDB                      | K8s Sync VMProbe                                             | tenant-scoped host snapshots; writeback limited to connectivity fields                                                      | missing capability or disabled integration returns stable integration error                                                        | probe uses request timeout; connectivity write is repeatable for same observation            |
| `TargetSelectionCapability` / `DeployReadCapabilityBinder` | CMDB                      | Deploy（生产代码不再 import `cmdb` 包）                      | owner-side tenant and data scope; `WithTargetTransaction` locks ownership, `BindReadDatabase` returns an unlocked read view | missing/inconsistent provider returns `business.cmdb.selection.notConfigured/invalid/conflict`                                     | caller context; discovery read is repeatable; legacy `cmdb` alias retained for compatibility |
| `K8sTargetReader`                                          | K8s                       | Applications / Deploy                                        | target resolution is owner-side and data-scoped                                                                             | missing reader blocks K8s target operation, not non-K8s instances                                                                  | request context; read-only                                                                   |
| `ServiceInstanceStateApplier`                              | Applications              | Deploy                                                       | state transition remains owner-validated and version-checked                                                                | stale lifecycle version or owner validation error propagates                                                                       | request context; expected-version makes retries safe                                         |
| `ServiceInstanceReferenceReader`                           | Applications              | CMDB host retirement                                         | active-instance lookup remains owner-scoped                                                                                 | active reference blocks destructive retirement                                                                                     | read-only and repeatable                                                                     |
| `DeploymentReferenceReader`                                | Deploy                    | Applications retirement                                      | execution references are owner-authoritative                                                                                | executing reference blocks retirement                                                                                              | read-only and repeatable                                                                     |

## 2. Owner-exported dashboard read capabilities

These narrow methods are consumed only by the OpsInit dashboard composition root. They intentionally stay owner-side rather than becoming a generic table query API.

| Contract v1                 | Owner method                                                                  | Consumer | Scope / disabled behavior                                                            | Error / compatibility                                                                                |
| --------------------------- | ----------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `dashboard.alerts.firing`   | `ObservabilityModule.CountFiringAlerts(ctx, tenantCtx)`                       | OpsInit  | tenant context is applied for multi-tenant requests; disabled owner yields no reader | dashboard converts owner error to zero for that item, preserving existing partial dashboard behavior |
| `dashboard.k8s.unhealthy`   | `ClusterService.CountUnhealthyClusters(ctx, tenantCtx)` via K8s target reader | OpsInit  | owner cluster scope; no cross-module table access                                    | same partial zero-count compatibility                                                                |
| `dashboard.deploy.failed`   | `DeployService.CountFailedDeploys(ctx, tenantCtx)`                            | OpsInit  | tenant-scoped live deploy tasks                                                      | same partial zero-count compatibility                                                                |
| `dashboard.filedist.failed` | `FileDistModule.CountFailedFileDistributions(ctx, tenantCtx)`                 | OpsInit  | distribution owner scope                                                             | same partial zero-count compatibility                                                                |
| `dashboard.argocd.degraded` | `ArgoCDService.CountDegradedApplications(ctx, tenantCtx)`                     | OpsInit  | ArgoCD owner scope; sync/health predicate remains unchanged                          | same partial zero-count compatibility                                                                |

## 3. Compatibility policy

- Capability consumers must depend on the narrow interface or owner method, never on another module's model/table.
- A capability signature change requires a new contract version or a compatibility adapter; silent parameter/tenant semantic changes are forbidden.
- Every owner read accepts the caller `context.Context`; cancellation and deadlines must reach the database/client operation.
- Tenant-scoped capabilities must receive the request tenant context. Compat/platform mode is explicit and must not be inferred from a table name.
- Query capabilities are idempotent. Commands must document expected-version, lock, or deduplication semantics in their owner contract.
- Optional module disablement is explicit: missing optional readers degrade only the dependent sub-feature; destructive integrity guards (BizScope reference checks) fail closed.

## 4. Evidence and maintenance

- Public interface definitions: `backend/modules/business/capability/capability.go`.
- Composition-root wiring: `backend/modules/business/opsinit/opsinit.go`.
- Dashboard wiring: `backend/modules/business/opsinit/dashboard_provider.go`.
- NEXT-201 evidence: `.harness/evidence/2026-12-29-ops-next-201-bizscope-reference-capability/`.
- NEXT-202 evidence: `.harness/evidence/2026-12-29-ops-next-202-dashboard-capabilities/`.
- NEXT-204 evidence (Deploy→CMDB alias removal): `.harness/evidence/2026-12-29-ops-next-204-deploy-cmdb-alias-removal/`.
