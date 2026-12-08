# Pantheon Base v0.20.0

Pantheon Base v0.20.0 delivers multi-tenant & DataScope security hardening, narrow Plan B operational workbench extensions for downstream business consumers, and Stage A + Stage B general-admin capability extensions — all while preserving backward compatibility without shell refactoring.

## Highlights

### 1. Multi-Tenant, DataScope & Runtime Hardening (`2026-12-04-base-security-and-tenant-hardening`)
- Mounted `PlatformCapabilityMiddleware` on `lowcode/generator` and `lowcode/dynamicmodule` routes and scoped `platform.tenant_mode` / `audit.security_event_retention_*` reads to `tenant_id = 0`.
- Bound tenant context and `Scoped` filters in `CleanupLoginLogs` and `CleanupHistoricSessions`; fixed admin session Browser/OS/Device filter discrepancy.
- Enforced `DataScope` on single-user and batch user endpoints (`GET/PUT/DELETE /user/:id`, `reset-password`, `batch-status`, `batch-delete`), fixed multi-role `custom` + `dept`/`dept_and_children` union and empty-role fail-closed default, and wired `contracts.NotifyUserStatusChange` on user disable.
- Split `/healthz` (liveness) and `/readyz` (readiness) on both root and `/api/v1` while retaining `/api/v1/health`, and aligned `k8s/backend/deployment.yaml` probes.
- Added Redis distributed locking (`pkg/maintenance/locker.go`) for maintenance sweeps, removed inline write side-effects from `DashboardService.GetSummary`, added W3C trace propagation & configurable OTLP sampler/TLS, constant-time `/metrics` Bearer token check, and graceful Redis shutdown.

### 2. Ops Plan B Shared Workbench Extensions (`2026-12-04-base-ops-workbench-extensions`)
- **Backend contracts**: Added `contracts.RegisterShutdownHook` / `RunShutdownHooks` (reverse-order graceful shutdown drain), `contracts.DashboardSectionProvider` / `LoadDashboardSections` (timeout & panic isolated), and `contracts.RegisterUserStatusChangeHook` / `NotifyUserStatusChange`.
- **Frontend primitives**: Added tree-shaken `<ChartBox />` (`echarts/core`), lazy-loaded `<CodeEditor />` (CodeMirror 6 YAML/JSON/text), and `<CodeDiffViewer />` (Unified/Split diff with sensitive masking), and upgraded Base `CodePreview`, `SettingGroupForm`, and `OperationLogList`.
- **Operational primitives & shell slots**: Upgraded `TaskLogViewer` (pause buffer, follow-tail, level/source filters, copy/download), `ExecutionStepRail`, `ConditionBuilder` (non-HTTPS fallback ID), `TimeRangeFilter` (explicit `dayjs` + custom presets), `DashboardOperationalWidget` optional `render` slot & `businessFirst` layout, configurable `homePath`, tab refresh action, and Command Palette keyboard navigation + `registerCommandPaletteProvider`.

### 3. General-Admin Capabilities (`2026-12-04-base-general-admin-backlog`)
- **Stage A**: Self-service MFA enrollment/enable/disable/recovery codes, 5-attempt challenge lockout, admin MFA reset, revoke-other-sessions, `AppTable` `viewKey` across core system lists, `system` color mode with persisted preferences, clickable breadcrumbs, `<SensitiveText />` masking, optional timezone display, and debounced remote search in `TenantList`.
- **Stage B**: Versioned migration `000050_base_v020_admin_extensions` (intentionally clearing Ops's `000032..000047` range) and tenant-isolated `system/config/extensions` module for notifications/announcements, file asset registry, SHA-256 hashed personal API keys, and scheduled jobs + execution logs.

## Upgrade Notes
- Apply migration `000050_base_v020_admin_extensions` (automatic on startup or via migration CLI).
- Consumers (`pantheon-ops`) upgrade via `npm run fetch:base-release -- --release pantheon-base-v0.20.0` and `npm run rebuild:from-base`.
- No breaking changes to existing Base routes, permissions, or menu contracts.

## Delivery Evidence
- [2026-12-04-base-security-and-tenant-hardening](https://github.com/duanxldragon/pantheon-base/blob/main/.harness/evidence/2026-12-04-base-security-and-tenant-hardening/summary.md)
- [2026-12-04-base-ops-workbench-extensions](https://github.com/duanxldragon/pantheon-base/blob/main/.harness/evidence/2026-12-04-base-ops-workbench-extensions/summary.md)
- [2026-12-04-base-general-admin-backlog](https://github.com/duanxldragon/pantheon-base/blob/main/.harness/evidence/2026-12-04-base-general-admin-backlog/summary.md)
