---
title: CMDB Business Module Design
doc_type: Design
layer: business/cmdb
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
updated_at: 2026-12-21
---

# CMDB Business Module Design

Chinese version: [BUSINESS_CMDB_MODULE_DESIGN.md](./BUSINESS_CMDB_MODULE_DESIGN.md)

This document defines the lightweight CMDB module for `pantheon-ops`. It replaces the retired low-code validation sample and is the canonical business design for host inventory, label governance, and reusable host groups.

The module covers `business/cmdb/host`, `business/cmdb/group`, and `business/cmdb/label`. `business/bizscope` is a separate peer module and the trust source for host assignment and downstream deployment.

---

## 1. Module Overview

CMDB owns the base resource ledger used by deployment and later operations capabilities. It maintains physical hosts, VMs, and Kubernetes nodes; orthogonal labels such as `env` and `biz`; reusable label-based groups; business-scope assignment snapshots; and manual or one-shot SSH collection.

It does not own authentication, IAM, organization, system configuration, realtime liveness monitoring, full ITIL dependency topology, or persistent SSH credentials.

## 2. Boundaries and Dependencies

| Area          | Allowed                                                    | Forbidden                                  |
| :------------ | :--------------------------------------------------------- | :----------------------------------------- |
| platform      | shared responses, audit metadata, data-scope context       | changing platform-shell or dashboard logic |
| system/auth   | principal and session context                              | importing auth services                    |
| system/iam    | page/action permissions and Casbin results                 | implementing role policy inside CMDB       |
| system/org    | department ownership and data scope                        | importing org repositories                 |
| system/config | dictionary, setting, i18n, and encrypted-setting contracts | duplicating system configuration protocols |

Downstream modules consume CMDB through APIs or explicit capabilities, never direct table access. `assigned` means bound to a business scope and ready for deployment; `online` means deployment completed and the host is available for normal operations.

## 3. Core Business Objects

| Object        | Purpose                              | Key attributes                                                                             |
| :------------ | :----------------------------------- | :----------------------------------------------------------------------------------------- |
| `Host`        | physical or virtual host inventory   | hostname, IP, OS, SSH port, capacity, labels, business scope, installed components, status |
| `Group`       | dynamically calculated host view     | name, parent, AND/OR condition expression, description                                     |
| `Label`       | key-value data stored on a host      | key and value                                                                              |
| `LabelSchema` | governance for label keys and values | key, name, value mode, dictionary code, options, required flag, status                     |

Host labels and group conditions are JSON-backed; groups do not persist a physical member list. `LabelSchema` supports `free`, `enum`, and reserved `dict` value modes. Recommended keys include `env`, `biz`, `cluster`, `region`, `db_type`, and `os`, while custom keys remain allowed.

## 4. Business Flows

### 4.1 Host Entry and Configuration Collection

| Mode           | Current status    | Security boundary                                                                              |
| :------------- | :---------------- | :--------------------------------------------------------------------------------------------- |
| manual entry   | implemented       | no credential exposure                                                                         |
| SSH collection | implemented       | credentials exist only for the request and are never persisted                                 |
| Agent report   | implemented (#22) | token-authenticated, one-way read-only reporting; hash-only token storage and host state reuse |

SSH collection calls `POST /api/v1/business/cmdb/hosts/:id/collect`, connects with `ssh.Dial`, runs inspection commands, updates capacity and OS fields, and releases credentials when the request ends. Windows hosts are manual-only for now; WinRM remains future work.

### 4.2 Host Group Calculation

Groups store conditions, not members. Conditions support `AND`/`OR` with `eq`, `neq`, `in`, and `notIn`. Member lists and counts must use the current `DataScopeReq`. Child groups inherit the full parent condition chain with a cross-level `AND`.

Statistics distinguish `memberCount`, deduplicated `aggregateMemberCount`, direct `childCount`, and recursive `descendantGroupCount`.

### 4.3 Host Status Transitions

```text
pending -> assigned -> online
                      \-> offline
                      \-> maintenance
```

| Status        | Display meaning    | Operations meaning                                            |
| :------------ | :----------------- | :------------------------------------------------------------ |
| `pending`     | pending onboarding | inventoried but not yet a formal operations target            |
| `assigned`    | assigned           | bound to a business scope and waiting for deployment          |
| `online`      | operations-ready   | deployment completed and eligible for normal operations tasks |
| `offline`     | offline            | excluded from normal operations targets                       |
| `maintenance` | under maintenance  | excluded from automated batches unless explicitly selected    |

This is an operations lifecycle state, not realtime connectivity. Future monitoring or Agent capabilities should maintain separate connectivity fields.

## 5. Data Model Design

### 5.1 Host Table

Table: `biz_cmdb_host`

| Field                        | Type             | Notes                                    |
| :--------------------------- | :--------------- | :--------------------------------------- |
| `id`                         | bigint           | primary key                              |
| `hostname`                   | varchar(128)     | required                                 |
| `ip`                         | varchar(45)      | required, indexed                        |
| `ssh_port`                   | int              | default `22`                             |
| `os` / `os_version`          | varchar          | OS family and version                    |
| `cpu_cores`                  | int              | collected or manual                      |
| `memory_gb` / `disk_gb`      | decimal          | collected or manual                      |
| `label_values`               | json             | host label instances                     |
| `installed_components`       | json             | downstream component snapshots           |
| `status`                     | varchar(32)      | default `pending`                        |
| `business_scope_id`          | bigint           | business-scope binding snapshot, indexed |
| `business_scope_code`        | varchar(64)      | business-scope code snapshot             |
| `business_scope_name`        | varchar(128)     | business-scope name snapshot             |
| `dept_id`                    | bigint           | data-scope ownership, indexed            |
| `owner` / `remark`           | varchar/text     | optional metadata                        |
| audit and soft-delete fields | datetime/varchar | timestamps and actors                    |

Key indexes include unique `uk_ip_deleted`, `idx_status`, and `idx_os`.

### 5.2 Group Table

`biz_cmdb_group` stores `parent_id`, `name`, JSON `conditions`, description, timestamps, and soft-delete state.

### 5.3 LabelSchema Table

`biz_cmdb_label_schema` stores unique `key`, display `name`, `value_mode`, optional `dict_code`, JSON `options`, `required`, `status`, description, timestamps, and soft-delete state.

### 5.4 Design Constraints

- tables use the `biz_` prefix
- queries use GORM for MySQL/PostgreSQL/SQLite portability
- host and group reads and writes obey `DataScopeReq`
- new hosts default `dept_id` from the current principal
- label-schema deletion checks Host labels and Group conditions

### 5.5 Tenant Readiness

The current runtime is single-tenant and does not add `tenant_id`. Future multitenancy must make host IP uniqueness tenant-scoped and inject a tenant filter into list queries.

## 6. API Design

Prefix: `/api/v1/business/cmdb`

### 6.1 Host API

| Method   | Path                 | Purpose                  | Permission                   |
| :------- | :------------------- | :----------------------- | :--------------------------- |
| `GET`    | `/hosts`             | host list                | `business:cmdb:host:list`    |
| `GET`    | `/hosts/:id`         | host detail              | `business:cmdb:host:detail`  |
| `POST`   | `/hosts`             | create host              | `business:cmdb:host:create`  |
| `PUT`    | `/hosts/:id`         | update host              | `business:cmdb:host:update`  |
| `DELETE` | `/hosts/:id`         | soft-delete host         | `business:cmdb:host:delete`  |
| `POST`   | `/hosts/:id/collect` | one-shot SSH collection  | `business:cmdb:host:collect` |
| `PATCH`  | `/hosts/:id/status`  | downstream status update | `business:cmdb:host:status`  |

SSH collection accepts password or private-key authentication. Credentials must not be persisted, logged, cached, or returned.

### 6.2 Group API

| Method   | Path                  | Purpose                   | Permission                   |
| :------- | :-------------------- | :------------------------ | :--------------------------- |
| `GET`    | `/groups`             | group list                | `business:cmdb:group:list`   |
| `GET`    | `/groups/:id`         | group detail with members | `business:cmdb:group:detail` |
| `GET`    | `/groups/:id/members` | calculated member list    | `business:cmdb:group:detail` |
| `POST`   | `/groups`             | create group              | `business:cmdb:group:create` |
| `PUT`    | `/groups/:id`         | update conditions         | `business:cmdb:group:update` |
| `DELETE` | `/groups/:id`         | delete group              | `business:cmdb:group:delete` |

### 6.3 Label API

| Method   | Path              | Purpose                     | Permission                                                                                                                                                                                                                |
| :------- | :---------------- | :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`    | `/labels`         | label-schema list           | `business:cmdb:label:view`                                                                                                                                                                                                |
| `GET`    | `/labels/options` | label-schema select options | Explicitly bound to `business:cmdb:label:view`, the same permission as `GET /labels`. The current permission contract replaces the historical `label:list` gap; see `backend/modules/business/cmdb/permission_routes.go`. |
| `POST`   | `/labels`         | create schema               | `business:cmdb:label:create`                                                                                                                                                                                              |
| `PUT`    | `/labels/:id`     | update schema               | `business:cmdb:label:update`                                                                                                                                                                                              |
| `DELETE` | `/labels/:id`     | delete schema               | `business:cmdb:label:delete`                                                                                                                                                                                              |

### 6.4 Error Keys

The repository-level canonical list is `BUSINESS_ERROR_SEMANTICS_APPENDIX.md`. CMDB uses `business.cmdb.host.*`, `business.cmdb.collect.*`, `business.cmdb.group.*`, and `business.cmdb.label.*`.

## 7. Permission Model

Page permissions are `business:cmdb:host:view`, `business:cmdb:group:view`, and `business:cmdb:label:view`.

### 7.1 Host Permission Points

Host permissions cover `view`, `list`, `detail`, `create`, `update`, `delete`, `collect`, and `status`.

### 7.2 Group Permission Points

Group permissions cover `view`, `list`, `detail`, `create`, `update`, and `delete`.

### 7.3 Label Permission Points

Label permissions cover `view`, `list`, `create`, `update`, and `delete`.

`view`, `list`, `detail`, and write actions remain independent. A list permission must never backstop create, update, or delete.

## 8. Menu and Route Design

| Menu key                | Path                   | Component key                             | Page permission            |
| :---------------------- | :--------------------- | :---------------------------------------- | :------------------------- |
| `operations.cmdb.host`  | `/business/cmdb/host`  | `business/cmdb/host/CmdbHostList`         | `business:cmdb:host:view`  |
| `operations.cmdb.group` | `/business/cmdb/group` | `business/cmdb/group/CmdbGroupList`       | `business:cmdb:group:view` |
| `operations.cmdb.label` | `/business/cmdb/label` | `business/cmdb/label/CmdbLabelSchemaList` | `business:cmdb:label:view` |

Detail/edit routes are reached from list pages. Menu titles use i18n keys, and component keys must be registered in frontend and backend allowlists.

## 9. Frontend Page Design

### 9.1 `CmdbHostList`

Hero, filters, table, pagination, capacity/label/status columns, and detail/edit/delete/collect actions.

### 9.2 `CmdbHostDetail`

Shows identity, capacity, labels, installed components, status, and request-scoped SSH collection.

### 9.3 `CmdbHostForm`

Supports identity, IP/port, OS, capacity, labels, owner, and remark with validation.

### 9.4 `CmdbGroupList`

Uses a real group tree on the left and the selected group/member view on the right. Parents with children cannot be deleted.

### 9.5 `CmdbGroupForm`

Maintains parent, description, and key-operator-value condition rows with AND/OR selection.

### 9.6 `CmdbLabelSchemaList`

Maintains key, name, value mode, dictionary code, options, required flag, status, and description. Referenced schemas return `business.cmdb.label.inUse` on delete.

### 9.7 Page States

All pages cover loading, initial empty, filtered empty, forbidden, server error, submitting, and delete confirmation.

### 9.8 Theme and Accessibility

Use inherited Base tokens, dark-mode behavior, keyboard navigation, ARIA, and focus rules. CMDB must not introduce a local visual system.

### 9.9 Responsive Behavior

Host tables collapse by column priority and become cards at narrow widths. The group tree/table layout becomes a single column below `md`.

## 10. Internationalization

Use `operations.cmdb.*`, `business.cmdb.host.*`, `business.cmdb.group.*`, `business.cmdb.label.*`, and `business.cmdb.collect.*`. Menus, breadcrumbs, filters, columns, fields, validation, actions, states, errors, empty states, and confirmations must be bilingual.

## 11. Dictionary and Configuration Dependencies

### 11.1 Dictionaries

Expected dictionaries include `cmdb_host_status`, `cmdb_os_type`, `cmdb_label_key`, and `cmdb_env`. CMDB still owns label business rules when a schema references a system dictionary code.

### 11.2 Configuration

| Key                        | Target state                                    | Current truth                                                                                                                                                                                          |
| :------------------------- | :---------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cmdb.ssh.collect_timeout` | read from `system/config`, default `10` seconds | `host/host_config.go` parses the injected reader value with bounded fallback (maximum 10 minutes); `Collect` uses `collectTimeout()`. Bounds are checked before converting seconds to `time.Duration`. |
| `cmdb.ssh.default_port`    | read from `system/config`, default `22`         | The injected reader value has bounded fallback to `22`; an explicit host port takes precedence. `Create` persists the configured default when no port is supplied.                                     |

Business parsing, fallback, and Create/Collect wiring are implemented through an injected `ConfigReader`; the business module does not import the internal settings service. The shared supplier and seed-registration contracts still require Base implementation, formal release and Ops consumption, followed by tenant-context and live SSH validation. Track those open requirements in `2026-07-17-cmdb-ssh-config-externalize`; local parsing tests do not close them.

## 12. Audit and Security Requirements

### 12.1 Audit Points

Audit host create/update/delete/collect and group create/update/delete. Future import, export, and batch operations require dedicated actions.

### 12.2 Security Requirements

SSH credentials are request-scoped and never persisted or logged; private keys are preferred; collection records operator, time, target, and result; forms prevent duplicate submission; hosts and groups use soft delete.

## 13. Seed and Initialization

Seeds cover `operations`, `operations.cmdb`, `operations.cmdb.host`, `operations.cmdb.group`, `operations.cmdb.label`; Host/Group/Label permissions; CMDB i18n; dictionaries; and the target configuration keys.

Registered component keys include:

- `business/cmdb/host/CmdbHostList`
- `business/cmdb/host/CmdbHostDetail`
- `business/cmdb/group/CmdbGroupList`
- `business/cmdb/label/CmdbLabelSchemaList`

## 14. Risks and Out-of-Scope Items

### 14.1 Explicitly Out of Scope

Full ITIL topology, automatic discovery, liveness monitoring, credential-vault integration, and first-version CSV/Excel import/export are excluded.

### 14.2 Risks

SSH failures fall back to manual entry; label drift is mitigated by schema governance; expressions stay limited to AND/OR plus four operators; GORM protects database portability.

## 15. Tests and Acceptance

### 15.1 API Tests

Cover Host CRUD, Group CRUD/member calculation, SSH success/failure, status transitions, and duplicate-IP rejection.

### 15.2 Permission Tests

Cover independent `view`, `list`, `detail`, write, and collection permissions with API-side 403 behavior.

### 15.3 UI State Tests

Cover empty states, validation, confirmation, submit deduplication, and loading skeletons.

### 15.4 i18n Tests

Verify complete Chinese/English menus, pages, forms, states, and errors.

### 15.5 Browser Smoke

Run `cd frontend && npm run test:smoke:business:cmdb` for host list/detail and group routes.

### 15.6 Audit Tests

Verify Host/Group writes and SSH collection audit records.

### 15.7 Host Data Scope and Permission Closure

Verify `DataScopeReq + WithDataScope`, `dept_id` filtering, business menu placement, page-template consistency, audit actions, independent button permissions, and canonical Host/Collect keys.

### 15.8 Group Data Scope and Permission Closure

Verify visible-host-only member calculations, condition validation, tree behavior, audit actions, independent permissions, and canonical Group/Label keys.

# 16. Remote Access, WebShell and Host File Manager (Phase 3 First Batch)

## 16.1 Module Boundaries

- `backend/modules/business/shared/remoteaccess` is an Ops-owned shared technical layer split into call-site-specific `ShellSessionProvider` and `RemoteFileProvider` interfaces; it does not import CMDB/Deploy/FileDist business modules.
- CMDB business entry points live in `cmdb/webshell`, `cmdb/filemanager` and `cmdb/remote` (metadata-only events). They use host resource resolution and the credential resolver only, never Deploy/FileDist business implementations.
- SSH, SFTP, WebShell, host credentials and host fingerprints never enter `pantheon-base`.

## 16.2 Security and Credentials

- Every endpoint runs behind Base authentication, tenant context, RBAC permission and DataScope middleware; business layers re-resolve the host by ID inside that scope.
- Credentials are resolved only through the host's `default_credential_ref_id` and `business/credential`; missing, inactive, unsupported, decrypt/resolve failures fail closed with no request-body or plaintext-host fallback.
- Host keys must exactly match the host's trusted SHA256 fingerprint; missing or changed fingerprints reject the connection and record a `security.host_key` event. There is no `InsecureIgnoreHostKey`, auto-trust or verification-disable path.
- Connect, handshake, file-operation and transfer timeouts are bounded; sessions have attach, idle and maximum-duration limits; sessions and file operations have concurrency and size limits.

## 16.3 API and WebShell Protocol

- `POST /api/v1/business/cmdb/hosts/:id/webshell/sessions` creates a pending session bound to the authenticated user, tenant and host; the SSH PTY is opened before returning so credential/host-key failures surface synchronously.
- `GET /api/v1/business/cmdb/hosts/:id/webshell/sessions/:sessionId/ws` performs a one-time attach. Before upgrade it validates identity, tenant, DataScope, host visibility, permission, Origin (`PANTHEON_ALLOWED_ORIGINS` or same-origin) and session binding.
- Protocol: server-to-client binary frames carry raw PTY output; text frames carry JSON controls `{type:"ready"|"exit"|"error"|"pong", ...}`. Client-to-server messages are text JSON only: `input` (data ≤ 16 KiB), `resize` (cols 20..500, rows 5..200), `ping` and `close`. Unknown fields/types or oversized messages close the connection as a protocol violation and record `webshell.protocol_violation`.
- Browser disconnect, user close, idle/max duration, remote shell exit and server shutdown close WebSocket, SSH session and underlying connection. Recording, replay, multi-user sharing and reconnect resume are intentionally out of scope.
- Authentication, tenant, DataScope, host visibility, RBAC permission and Origin are checked at session creation and WebSocket attach handshake; an attached session is not periodically re-checked for logout or permission revocation. Exposure is bounded by max duration (25 minutes default) and idle timeout (5 minutes default); mid-session forced revocation/admin kick is out of scope for this batch.

## 16.4 File Manager API and Path Policy

- `GET /hosts/:id/files?path=`, `GET /hosts/:id/files/download?path=`, `POST /hosts/:id/files/upload?path=&overwrite=` (raw-body streaming), `POST /hosts/:id/files/directories` `{path}`, `POST /hosts/:id/files/rename` `{from,to}`, `DELETE /hosts/:id/files?path=`.
- The allowed root is the SFTP login home directory (`RealPath(".")`). Virtual paths must be canonical absolute paths; `..`/`.`/empty segments, backslashes, control characters and percent-encoded sequences are rejected. Resolution uses RealPath and path-segment root checks to prevent symlink escape.
- Uploads stream into a random temporary file in the destination directory and commit without replacing an existing target by default: `overwrite=false` uses the standard SFTP `RENAME` operation (the protocol requires failure when the destination exists, without relying on an in-process lock or a pre-check `Lstat` alone), while explicit `overwrite=true` is the only path using the replacing `posix-rename@openssh.com` extension. The rename endpoint always uses standard `RENAME` and returns canonical `business.cmdb.file.alreadyExists` without overwriting when another client/instance creates the destination after the pre-check. Failures/cancellations clean up temporary files; operation deadlines are carried to the SFTP transport, cancellation/disconnect closes the in-flight connection to interrupt blocked SFTP initialization and I/O, and interrupted-upload temporary files are cleaned up over a fresh bounded connection. Root, non-empty directories and symbolic-link mutations/deletions are rejected; no recursive delete.
- Downloads stream `application/octet-stream` with a sanitized `Content-Disposition` and metadata `Content-Length`; files are never fully buffered in memory, and cumulative streamed bytes are capped by the download limit.
- Upload/download routes register exact Base `requestlimits` policies (path, 256 MiB body cap, 15-minute timeout, etc.); unregistered routes keep the 10 MiB / 30-second defaults.

## 16.5 Permissions, Audit and Migration

- Permission keys: `business:cmdb:host:webshell` (session create + WebSocket attach), `business:cmdb:host:file-read` (list/download), `business:cmdb:host:file-write` (upload/mkdir/rename/delete), consistent across backend route bindings, menu seeds, frontend permission declarations and i18n.
- Migration `000055_cmdb_host_remote_event` creates `biz_cmdb_host_remote_event` containing tenant, host, actor, session ID, event kind, operation, truncated virtual/target paths, result, stable error key, bytes, duration and timestamp only.
- Events and logs never include credentials, private keys, terminal input/output, file content or target addresses. WebShell and file-manager routes are registered with Base Audit metadata-only policy so the middleware never reads or persists upload/request bodies; Base Audit records operation summary metadata only. Authorized handler entries set tenant/actor `SafeMetadata` attribution, and streaming download / WebSocket attach success paths explicitly set `OutcomeSuccess` (stream write failures record `OutcomeUpstream`; validation/permission failures record `OutcomeDenied`). Event writes detach request cancellation while preserving tenant context so failure/cancellation outcomes still persist after disconnect or timeout.
- Host detail provides WebShell and file manager modals using Design System components and 5-locale i18n, covering connecting/disconnected/error/reconnect notice, directory loading/empty/error/refresh, upload/download progress and cancellation, overwrite/delete confirmation, and hiding write actions without permission.

# 17. Single-Host Command Execution, Host Inspection and Operation History (Phase 3 Second Batch)

## 17.1 Module Boundaries

- `backend/modules/business/shared/remoteaccess` adds a minimal `CommandProvider` (default `SSHCommandProvider`) on top of the existing strict host-key, fail-closed credential, `dialSSHConn` and metadata event base; it only runs one bounded non-interactive command and introduces no universal SSH SDK or cross-business connection pool.
- CMDB adds `cmdb/command`, `cmdb/inspection` and `cmdb/history`. They depend only on `HostService.ResolveRemoteTarget` and the Ops shared technical layer, never on Deploy/FileDist business implementations.
- No SSH/command/inspection/history logic is added to `pantheon-base`; only existing Base authentication, tenant, DataScope, RBAC, metadata-only Audit, requestlimits and Design System capabilities are reused.

## 17.2 Single-Host Command Execution (CMDB-14)

- API: `POST /api/v1/business/cmdb/hosts/:id/commands` with `{command, timeoutSeconds}`. The trimmed command must be non-empty, contain no NUL and stay within 8 KiB; `timeoutSeconds` defaults to 30 seconds and must be in 1–300 (`remoteaccess.Limits.Command*` is configurable, max 5 minutes).
- `CommandProvider` reuses `resolveCredential` and `dialSSHConn`, enforcing exact SHA256 host-key verification. Connect, handshake and execution are bound by timeouts and context cancellation; cancellation/timeout closes the in-flight connection. Default concurrency limits are 8 global, 2 per user and 2 per host. Combined stdout/stderr capture defaults to 1 MiB; excess output is truncated with `truncated=true` while total observed bytes are reported.
- The response returns `id/hostId/result/exitCode/stdout/stderr/truncated/outputBytes/durationMs/occurredAt`. Stdout/stderr are visible only in this response and are never persisted to history, logs or audit. A non-zero exit returns a successful envelope with `exitCode` and `result=failed`.
- Metadata table `biz_cmdb_host_command_execution` stores only tenant, host, actor, result, exit code, output bytes, truncation flag, duration, stable error key and timestamp; never command text, output, credentials or target addresses. A `running` metadata row is inserted before execution; if metadata persistence fails, the command is not run and `business.cmdb.command.historyFailed` is returned.

## 17.3 Host Inspection (CMDB-15)

- Only the fixed read-only Linux baseline `linux-baseline-v1` is provided; user scripts, script marketplace, inspection DSL and scheduled task centers are out of scope.
- One SSH exec runs a fixed constant read-only script and parses five checks: `system` (kernel/uptime), `load` (1-minute load per core; >1.0 warn, >2.0 fail), `memory` (usage; ≥80% warn, ≥90% fail), `disk` (`df -Pk` max capacity; ≥80% warn, ≥90% fail) and `systemd` (`running` pass; `degraded`/starting warn; `offline`/`stopping`/`maintenance` fail; unavailable unknown). Summaries contain technical values only, sanitized for control characters and length.
- API: `POST /api/v1/business/cmdb/hosts/:id/inspections` runs and returns the snapshot; `GET /api/v1/business/cmdb/hosts/:id/inspections/:runId` reads a stored snapshot within host/tenant scope. Non-Linux hosts return `business.cmdb.inspection.unsupportedOS` without opening SSH.
- Metadata table `biz_cmdb_host_inspection_run` stores result, overall status, error key, check counts, duration, JSON check snapshot and timestamp; never credentials, host addresses or raw command output. It reuses the command provider's strict credential/host-key/timeout/concurrency boundaries.

## 17.4 Unified Operation History and Host Workbench (CMDB-16)

- API: `GET /api/v1/business/cmdb/hosts/:id/operations/history?limit=&category=` aggregates metadata-only command executions, inspection runs, collection runs and WebShell/file/host-key remote events after host authorization, newest first. `category` accepts `command/inspection/collection/remote`; `limit` defaults to 20 and caps at 100. All queries carry tenant and host filters and never return command text, command output, file/terminal content, credentials or target addresses.
- Host detail adds an Operations Workbench card. Permission-gated actions expose WebShell, file manager, single-host command and host inspection; the card embeds recent operation history with loading/empty/error/success states, refresh, result/duration/exit-code/inspection summaries and a historical inspection detail action. Modals reuse Base Design System, AppModal/Status/Alert/AppTable and 5-locale i18n; the command modal states that command text and output are not saved to history.
- The host detail header keeps lifecycle, deploy, collect and back actions; WebShell/file-manager entries move into the workbench card to avoid duplicate actions and permission ambiguity.

## 17.5 Permissions, Audit, Migration and Limits

- New permission keys: `business:cmdb:host:command-exec` (run commands), `business:cmdb:host:inspect` (run inspections) and `business:cmdb:host:history` (view unified history and inspection details). Backend route bindings, menu seeds, frontend permission declarations, 5-locale module/fallback resources and backend zh-CN/en-US i18n seeds stay aligned.
- New routes register Base `requestlimits` (command/inspection POST body ≤64 KiB and timeout covering command max duration + 5 seconds; history GET 60 seconds) and metadata-only Audit policies so the middleware never reads or persists command request bodies. Authorized handlers write tenant/actor `SafeMetadata` attribution and rely on `common.Success/Fail` outcomes. Remote events still flow through `remote.Recorder`; audit/events/logs never contain command text or output.
- Migration `000056_cmdb_host_operations` creates the command execution and inspection run tables; `AutoMigrate` keeps test/startup paths idempotent. `business-overlay.json` and generated migration copies are synchronized.
- Explicitly out of scope for later independent phases: scheduled task center, Agent management, bastion recording/replay and Windows WinRM; batch commands/inspections are delivered in Phase 4 batch 1 (see #19), and the script marketplace and command/inspection DSL in Phase 4 batch 2 (see #20).
- Real Linux acceptance (OpenSSH) on the shared target covers non-destructive UTF-8 command output, non-zero exit recording, 1.1 MB output truncation (1 MiB stdout retained, 1.1 MB total observed), completion and detail read of the five fixed checks, history aggregation without command markers, and credential-inactive fail-closed behavior. A dedicated isolated Docker Linux target additionally covers destructive/fault-injection acceptance (see #18).

# 18. Phase 3 Hardening: Streaming Download, Restricted-Role E2E and Isolated-Target Fault Injection Acceptance

## 18.1 Browser Large-File Streaming Download

- `downloadHostFile` no longer uses `XMLHttpRequest(responseType="blob")`: when the File System Access API is available, a user-gesture `showSaveFilePicker` selects the destination and `fetch` + `ReadableStream` writes chunks to `FileSystemWritableFileStream` with progress, cancellation and backend error-key parsing; picker cancellation or mid-stream abort maps to `business.cmdb.remote.cancelled`.
- When File System Access API is unavailable, it falls back to a same-origin native browser download (hidden anchor click; the browser streams directly to disk), removing whole-file JS Blob buffering. The fallback notice uses the 5-locale key `business.cmdb.file.downloadStarted`. A native anchor cannot attach custom headers, so normal sessions use the native fallback while a pinned super-admin tenant viewpoint keeps a header-preserving compatibility download path to avoid cross-tenant mis-targeting; the native fallback also cannot parse backend JSON error keys (the browser treats it as a normal download response). The backend continues to stream with bounded 32 KiB chunks and retains the existing requestlimits/Audit boundaries.

## 18.2 Restricted-Role Browser E2E

- Playwright CMDB smoke adds detail-only, command-only, inspect-only and history-only restricted roles created through the real `/system/role` and `/system/user` APIs. It verifies: detail-only renders no Operations Workbench and never calls command/inspection/history APIs; command-only shows only single-host command plus the forbidden-history notice; inspect-only shows only inspection plus forbidden-history notice; history-only shows history and inspection detail without any write requests; 1440/390 viewports have no horizontal overflow and no raw i18n keys.

## 18.3 Dedicated Isolated-Target Destructive/Fault-Injection Acceptance

- A local Docker dedicated Linux container (random loopback port, ephemeral key, destroyed after the run) verifies real SSH destructive scenarios: missing Host Key rejection, mismatch after Host Key rotation/clear and recovery after re-trust, SSH stop fail-closed and restart recovery, bounded command timeout under a paused-network container (~2s connection close) and recovery, concurrency limit rejecting a third in-flight command while the first two succeed, and metadata-only history without command content.
- Acceptance never touches the shared target; temporary host/credential/business scope/container are all cleaned up and the sanitized `isolated-acceptance-summary.json` is archived.

## 18.4 Later Independent Phases

- Scheduled task center, Agent management, bastion recording/replay and Windows WinRM remain separate future product phases outside Phase 3 hardening; batch commands/inspections are covered by #19, and the script marketplace/command-inspection DSL by #20.

# 19. Batch Commands and Batch Inspections (Phase 4 Batch 1)

## 19.1 Module Boundaries

- The new `cmdb/batch` package only validates batch input, schedules bounded concurrency and maps per-host results; every host still calls the existing `cmdb/command.Service.Execute` and `cmdb/inspection.Service.Run`, inheriting tenant/DataScope authorization, fail-closed credentials, host-key verification, timeout/concurrency/output bounds and single-host metadata persistence unchanged.
- No new database tables/migrations, permissions, menus or Base changes; `pantheon-base` contains no batch/CMDB logic.

## 19.2 API, Permissions and Limits

- `POST /api/v1/business/cmdb/hosts/batch/commands`: `{hostIds, command, timeoutSeconds}`. `hostIds` must contain 1–20 unique positive integers; `command` is trimmed, non-empty, NUL-free and at most 8 KiB UTF-8; `timeoutSeconds` defaults to 30 and must be 1–60. An empty host list returns `business.cmdb.batch.hostsRequired`, more than 20 returns `business.cmdb.batch.tooManyHosts`, zero/duplicate IDs return `business.cmdb.batch.invalidHost`; command validation reuses `business.cmdb.command.required/invalid/tooLong`.
- `POST /api/v1/business/cmdb/hosts/batch/inspections`: `{hostIds}` with the same 1–20 unique positive host rule; runs the fixed read-only Linux baseline `linux-baseline-v1` per host.
- Permissions reuse existing `business:cmdb:host:command-exec` (including batch commands) and `business:cmdb:host:inspect` (including batch inspections) without widening other actions or methods. Both new routes register `requestlimits` (JSON body ≤64 KiB, timeout 11 minutes covering 20 hosts at worker=2 with the 60-second per-host ceiling) and metadata-only Base Audit; authorized handlers record tenant/actor `SafeMetadata` attribution and the middleware never reads or persists request bodies.

## 19.3 Execution Semantics and Results

- Batch orchestration uses worker=2 (aligned with the command provider's per-user/per-host limit of 2) and preserves `hostIds` order; each host is independently authorized so an invisible/cross-tenant host fails only that host without short-circuiting others.
- Batch command responses contain `requested/succeeded/failed/results[]`; each result includes `hostId/result/exitCode/stdout/stderr/truncated/outputBytes/durationMs/errorKey`. `stdout/stderr` are transient response data only and introduce no new persistence; non-zero exit maps to `result=failed` with exit code; timeout/cancelled/rejected map to `timeout/cancelled/rejected`, unknown errors collapse to `request.failed` without leaking underlying details.
- Batch inspection responses likewise contain `requested/succeeded/failed/results[]`; each result includes `hostId/result/runId/overallStatus/errorKey/checkCount/passCount/warnCount/failCount/unknownCount/durationMs/checks[]`. Single-host metadata and redacted check snapshots remain persisted by the existing inspection service; non-Linux hosts fail individually with `rejected` + `business.cmdb.inspection.unsupportedOS` and never open SSH.
- When the request context is cancelled, unstarted hosts return `cancelled`, while started hosts are closed and persist cancelled/timeout metadata through the single-host services; the batch layer stores no additional command text, output or check content.

## 19.4 Frontend Host List Batch Workbench

- After selecting hosts in the host list, permission-gated “Batch command” and “Batch inspection” actions appear; modals show the selected hosts (up to 20 per batch; selecting more shows an immediate modal error and disables execution, and the server rejects with `tooManyHosts`), safety guidance, command/timeout form or inspection guidance, running state and request-level errors. Both batch frontend APIs set an explicit request timeout of 11 minutes plus a 5-second response buffer (covering the backend ceiling) and `skipErrorMessage`, so the modal inline error is the single error surface.
- The batch command result table shows per-host result/exit code/duration/output bytes/truncation/error and supports toggling transient stdout/stderr; the batch inspection result table shows overall status, counts, duration and error and supports viewing each check snapshot (the hide button uses a dedicated `business.cmdb.batch.hideChecks` label). 1440 and 390 viewports have no horizontal overflow or raw i18n keys; 5-locale module resources/fallback and backend zh-CN/en-US seeds stay synchronized.

## 19.5 Verification and Explicit Scope

- Backend unit/handler/real MySQL route/limits/Audit tests, frontend unit tests and real-backend Playwright smoke (two hosts without credentials fail closed, result/output/check rendering, 390 screenshot); local Docker dedicated isolated two-host Linux acceptance for real batch commands/inspections (both succeed, partial failure isolation, real timeout, metadata-only history, container/temporary resource cleanup).
- The scheduled task center is delivered by Phase 4 batch 3 (see #21), and Agent management by Phase 4 batch 4 (see #22); bastion recording/replay and Windows WinRM remain later independent phases; the script marketplace and command/inspection DSL are covered by #20.

# 20. Script Marketplace and Command/Inspection DSL (Phase 4 Batch 2)

## 20.1 Module Boundaries

- New `cmdb/script` (`model/dto/dsl/service/handler`): tenant script CRUD, read-only built-in seed scripts, parameter-schema validation and safe `{{key}}` template rendering. Command scripts delegate directly to `command.Service.Execute`; inspection scripts delegate directly to `inspection.Service.RunCustom`. Remote access, credential resolution, Host Key verification, concurrency/output caps and operation history are not duplicated.
- `cmdb/inspection` adds `RunCustom`: it validates bounded declarative checks and runs each through the existing `CommandProvider`, reusing target resolution, the `Run` history table and metadata persistence; only check statuses and fixed summaries are stored, never raw output, rendered commands or parameter values.
- Migration `000057_cmdb_script_marketplace` creates `biz_cmdb_script` (`tenant_id`, `key`, `name`, `description`, `kind`, `is_builtin`, `body`, `parameters` JSON, `checks` JSON, `timeout_seconds`, `status`, `version`, audit timestamps/actors, unique `(tenant_id,key)`), with mirrored copies and `business-overlay.json businessMigrations`. The migration stores no command output, runtime parameter values or credentials. `pantheon-base` contains no script marketplace/DSL logic; only the Ops overlay component allowlist key is appended without touching system-domain logic.

## 20.2 API, Permissions and Limits

- `GET/POST /api/v1/business/cmdb/scripts`, `GET/PUT/DELETE /scripts/:id`; new permissions `business:cmdb:script:view/create/update/delete`, with menu `/business/cmdb/script`, component `business/cmdb/script/CmdbScriptList` and action permission seeds synchronized.
- `POST /api/v1/business/cmdb/hosts/:id/scripts/commands/:scriptId` and `.../inspections/:scriptId` reuse `business:cmdb:host:command-exec` and `business:cmdb:host:inspect`; script CRUD and execution routes register metadata-only Base Audit and tenant/actor `SafeMetadata`; request bodies never reach Audit. Handlers additionally require `business:cmdb:script:view` and the matching execution permission to align with frontend gating; tenant-authored inspection scripts can declare arbitrary check commands and therefore also require `host:command-exec` beyond `host:inspect` (built-in read-only inspection scripts require only `script:view + host:inspect`).
- `requestlimits`: script CRUD body ≤64 KiB and 10-second timeout; command script run body ≤64 KiB and `CommandMaxDuration + 5s`; inspection DSL body ≤64 KiB and 3-minute timeout (covering 5 checks × 30-second ceiling plus persistence headroom).
- `is_builtin=true` (`tenant_id=0`) holds globally visible read-only built-ins (`uptime`, `disk-usage`, `service-status`, `linux-readiness`) that cannot be edited/deleted (`business.cmdb.script.builtinReadonly`). Regular tenant scripts are isolated by `tenant_id`; cross-tenant list/detail/update/delete are invisible or return `business.cmdb.script.notFound`. In single-tenant/compat mode (request tenant context 0), platform administrator custom scripts are stored with `tenant_id=0,is_builtin=false`, remain editable/deletable, and are not exposed to `tenant_id>0` tenants. `key` must match `^[a-z][a-z0-9_-]{0,47}$` and be unique in the visible scope (built-ins + current tenant).

## 20.3 DSL, Execution Semantics and Data Boundaries

- Up to 20 parameter definitions with types `string/number/boolean/enum`, `required/default/pattern/min/max/options/maxLength(≤500)/description`; enums have 1–50 unique options that also respect the parameter `maxLength`; patterns must compile and not match the empty string; placeholders are restricted to declared `{{key}}` and every template-referenced parameter must be `required` or declare a non-empty `default`; stray `{{`/`}}`, NUL and control characters are rejected (body allows newline/tab). The normalized definition (parameters/checks JSON plus body) is ≤48 KiB so canonical requests stay within the 64 KiB route cap; update rejects changing an existing script's `key` or `kind`.
- Command body is trimmed non-empty and ≤8 KiB, default timeout 30s (range 1–60). Inspection checks are 1–5 items with unique IDs `^[a-z][a-z0-9_-]{0,31}$`, command ≤2 KiB, `expectExitCode` default 0 (0–255), `expectContains` ≤256 bytes, optional `warnOnly`, default timeout 15s (range 1–30).
- Only declared runtime parameter keys are accepted; missing required/type/range/enum/pattern failures return stable error keys. String/enum values are validated then POSIX single-quoted (`'` → `'\''`); numbers/booleans are substituted canonically; rendered command ≤8 KiB. Command execution delegates to `command.Service.Execute` and returns stdout/stderr only in the transient response, never persisting them. Each inspection check runs through `CommandProvider`; any execution failure/truncation fails closed, and history stores only check statuses and fixed summaries (`exit N`, `exit N (expected M)`, `exit N, expected output matched/not found`) with `profile=dsl:<key>`; non-Linux hosts keep `unsupportedOS`.

## 20.4 Frontend Script Marketplace and Workbench Run Modal

- New `/business/cmdb/script` `CmdbScriptList`: summary metrics/governance drawer, keyword+kind+status search, standard action bar and table for key/name/kind/source/status/timeout/version/description/updatedAt; built-ins are marked read-only with edit/delete hidden, while tenant scripts show actions by permission.
- `CmdbScriptFormModal` supports create/edit (key and kind locked on edit), body/status/timeout fields, parameter editor (type/required/default/pattern/length/enum/min/max) and check editor (ID/label/command/expected exit code/expected output/warn-only), with client-side validation and an inline error Alert; 5-locale module resources, fallback and backend seeds stay synchronized; 1440/390 viewports avoid overflow and raw i18n keys.
- The host detail workbench adds a “Run script” entry shown only with `business:cmdb:script:view` plus `command-exec` or `inspect`; `CmdbScriptRunModal` loads active scripts grouped by permitted kind (without `command-exec`, only built-in inspection scripts are listed), renders required/type/enum/boolean/number parameter fields with field-level validation, and shows request errors inline. While running, script selection and parameter controls are disabled and in-flight requests are aborted so results cannot be misattributed; Command script results render transient stdout/stderr; inspection results reuse the existing check result table/summary. API requests set explicit 70s (60s command ceiling + headroom) and 160s (5×30s + headroom) timeouts with global error toasts disabled; closing refreshes operation history.

## 20.5 Verification and Explicit Scope

- Backend DSL/service/handler/real-MySQL tests and CGO `-race`; frontend type-check/lint/unit/build including `scriptDsl`/`scriptApi` unit tests; real-backend Playwright CMDB smoke (marketplace CRUD/search/read-only built-ins/restricted read-only role, parameter/check editors, workbench script failure loop and history refresh, 1440/390 screenshots); local Docker isolated Linux acceptance for real script commands, inspection DSL, shell-injection protection and metadata-only history.
- The scheduled task center is delivered by Phase 4 batch 3 (see #21), and Agent management by Phase 4 batch 4 (see #22); bastion recording/replay and Windows WinRM remain later independent phases; bastion replay requires an explicit terminal-content persistence/encryption/retention policy first.

# 21. Scheduled Task Center (Phase 4 Batch 3)

## 21.1 Module Boundaries

- New `cmdb/schedule` (`model/dto/cron/service/worker/handler`): tenant scheduled task CRUD, minimal five-field cron parsing with explicit IANA timezones, next-five preview, cross-instance MySQL lease single-flight, background tick loop and manual run-now; per-host execution delegates to `script.Service.RunCommand` / `RunInspection` (and thus to the existing single-host command/inspection safe base and history) without duplicating remote access, credential, Host Key, concurrency/output cap or inspection history logic.
- Platform `SCHEDULER_CENTER_DESIGN.md` belongs to the Base `platform` layer and is unimplemented; this batch implements CMDB business scheduling only inside Ops `business/cmdb`, without modifying `pantheon-base` or adding a third-party cron dependency (Go standard `time` + `time/tzdata`).
- Migration `000058_cmdb_schedule_center` creates `biz_cmdb_schedule_job` (tenant task configuration and scheduling state), `biz_cmdb_schedule_run` (metadata-only run history and fixed per-host summaries) and `biz_cmdb_schedule_lease` (cross-instance lease and fencing token), mirrored with `business-overlay.json businessMigrations`; it stores no command text/output, runtime parameter values, credentials or host addresses.

## 21.2 API, Permissions and Limits

- `GET/POST /api/v1/business/cmdb/schedules`; `POST /schedules/preview`; `GET/PUT/DELETE /schedules/:id`; `PATCH /schedules/:id/state`; `POST /schedules/:id/run`; `GET /schedules/:id/runs` (`limit` default 20, max 100).
- New permissions `business:cmdb:schedule:view/create/update/delete/run`, with menu `/business/cmdb/schedule`, component `business/cmdb/schedule/CmdbScheduleList` and action/permission seeds synchronized; the Ops overlay allowlist only appends this component key without touching system-domain logic.
- Create/update/enable/run-now handlers additionally require `business:cmdb:script:view` and the matching script execution permission (command scripts `business:cmdb:host:command-exec`; inspection scripts `business:cmdb:host:inspect`, with tenant-authored inspection DSL also requiring `host:command-exec`; built-in read-only inspection requires only `script:view + host:inspect`); disabling requires only the `schedule:update` route permission.
- `requestlimits`: schedule CRUD/preview/state body ≤64 KiB and 10-second timeout; `GET` list/detail/history 10 seconds; run-now body ≤64 KiB and 11-minute timeout (covering the 10-minute job ceiling plus persistence headroom). All schedule routes register metadata-only Base Audit + `SafeMetadata`; request bodies never reach Audit.

## 21.3 Scheduling, Leases and Data Boundaries

- Cron supports only the minimal five-field grammar (`*`, `*/n`, `a`, `a-b`, `a,b,c`, `a-b/n` for minute/hour/day-of-month/month/day-of-week), rejecting seconds, macros, `L/W/#`, month aliases, `a/n` and signed numbers, with normalized expressions limited to 128 bytes; timezones are explicit IANA names (empty defaults to `UTC`, `Local` rejected); both restricted DOM/DOW use OR semantics while either `*`-prefixed field (including `*/1`) uses standard cron AND semantics, nonexistent DST wall-clock times are skipped and repeated times fire once. Preview returns the normalized expression, timezone and the next five RFC3339 fire times computed by the server.
- Task names are unique per tenant (≤100 runes, control characters rejected), descriptions ≤500 runes; scripts must be visible to the tenant and active; 1–20 unique positive host IDs are verified for existence under the caller's tenant/DataScope on create/update; parameters are validated against the script schema before saving and capped at 16 KiB JSON, then revalidated against the reloaded script at execution. `next_fire_at` is stored as UTC DATETIME(3), preserved when cron/timezone/enabled state do not change, and automatic triggers coalesce missed points with `skip` semantics from the current time.
- The background tick (every 60 seconds) claims up to 50 due jobs via conditional updates on `biz_cmdb_schedule_lease`; monotonically increasing `lease_version` is the fencing token. Holders renew every `lease_seconds/3`; renewal failure/loss cancels the execution context and never overwrites a new holder; claiming a new lease reconciles leftover `running` rows to `failed/leaseLost`. Automatic triggers use `cron:<scheduled_for UTC>` as idempotency key with the unique `(job_id, fire_instance)` constraint; run-now returns `business.cmdb.schedule.busy` when the lease is held.
- One run is capped at 10 minutes with worker=2 across hosts; each host executes through the script service (command scripts via `command.Service.Execute`, inspection scripts via `inspection.Service.RunCustom`). Every trigger (including failure/cancellation/timeout/config errors) writes a run record; history stores only status/counts/duration/error key/fixed summaries/host IDs/inspection counts, never raw stdout/stderr, rendered commands, parameter values, credentials or addresses; each job retains its latest 50 runs and deleting a job cleans its lease and run history.

## 21.4 Frontend Scheduled Task Page

- New `/business/cmdb/schedule` `CmdbScheduleList`: governance metrics and rail drawer, keyword+enabled-state+script-kind filters, standard create action bar and table for task/script/host count/cron+timezone/enabled state/next fire/last run and error key; run-now, enable/disable, history, edit and delete are permission-gated, with duplicate run-now submission disabled and last-run state refreshed.
- `CmdbScheduleFormModal` loads active scripts the user may execute and hosts (first 100 candidates, selection capped at 20), reuses `CmdbScriptParamFields` with field-level validation, clears stale preview on cron/timezone edits and supports server-side preview of the next five triggers; `CmdbScheduleRunsModal` shows metadata-only run history and per-host results (reusing inspection status tones and fixed summaries) with loading/empty/error/retry states.
- 5-locale module resources, fallback and backend zh-CN/en-US seeds stay synchronized; 1440/390 viewports avoid horizontal overflow and raw i18n keys; smoke tests assert zero console errors.

## 21.5 Verification and Explicit Scope

- Backend tests for cron/timezone/preview/CRUD/tenant isolation/lease concurrency/expiry takeover/fencing/lease-loss cancellation/ProcessDue misfire+idempotency/RunLoop/run-now/history retention/handler permission matrix/limits/Audit and CGO `-race`; frontend type-check/lint/unit/build (`scheduleDsl`/`scheduleApi`); real-backend Playwright smoke (scheduled task CRUD/preview/enable-disable/run-now failure loop/history/restricted read-only role/1440/390 screenshots and console error assertions); local Docker isolated Linux acceptance for real run-now execution and metadata-only history.
- Agent management is delivered by Phase 4 batch 4 (see #22); bastion recording/replay and Windows WinRM remain later independent phases; bastion replay requires an explicit terminal-content persistence/encryption/retention policy first, and Windows WinRM requires confirming a Windows target and dependency.

# 22. Agent Management (Phase 4 Batch 4)

## 22.1 Module Boundaries

- New `cmdb/agent` (`model/token/dto/service/handler`): tenant-level agent registration, host binding, one-time token issue/rotation/toggle/delete and a token-authenticated one-way read-only report endpoint. The `host` package adds the minimal transactional method `ApplyAgentReportTx`, reusing existing host field validation, `hostStatusFromState` derivation and tenant isolation without duplicating remote access, credentials, Host Key checks, concurrency/output caps or operation history.
- Migration `000059_cmdb_agent_management` creates `biz_cmdb_agent` (`tenant_id`, `name`, `host_id`, `token_hash`, `token_hint`, `status`, `last_report_at`, `last_agent_version`, `report_count`, audit fields) with unique keys `(tenant_id,name)`, `(tenant_id,host_id)` and `token_hash`, mirrored with `business-overlay.json businessMigrations`; it stores only the SHA-256 token digest and a short hint, never plaintext tokens, credentials, commands, output or terminal content.

## 22.2 API, Permissions and Limits

- Management routes: `GET/POST /api/v1/business/cmdb/agents`, `GET/PUT/DELETE /agents/:id`, `PATCH /agents/:id/state`, `POST /agents/:id/rotate`; new permissions `business:cmdb:agent:view/create/update/delete`, with menu `/business/cmdb/agent`, component `business/cmdb/agent/CmdbAgentList` and action/permission seeds synchronized; the Ops overlay allowlist only appends this component key without touching system-domain logic.
- Create/update handlers additionally require `business:cmdb:host:view` to bind a host; toggle and token rotation require only `agent:update`, delete requires `agent:delete`, list/detail require `agent:view`. All management and report routes register metadata-only Base Audit and requestlimits; management routes write caller tenant/actor into `SafeMetadata`, while the report route writes the tenant resolved from the token (actor=0); request bodies and tokens never reach Audit/logs.
- The report endpoint `POST /api/v1/business/cmdb/agent/report` is mounted on the `/api/v1` root group rather than the user-session/RBAC group and authenticates with `Authorization: Bearer <agent-token>`; because the global Base CSRF middleware covers non-safe methods, machine clients also send matching `X-CSRF-Token` and `pantheon_csrf_token` cookie headers (no user session needed). Disabled tokens return `business.cmdb.agent.disabled`; missing, unknown, rotated or deleted tokens return `business.cmdb.agent.unauthorized`.
- `requestlimits`: agent management CRUD/state/rotate and report bodies ≤64 KiB with 10-second timeout; `GET`/`DELETE` 10-second timeout.

## 22.3 Tokens, Reporting and Data Boundaries

- Tokens are `pantheon_ca_` + base64url of 32 `crypto/rand` bytes; only the SHA-256 hex digest and a short hint are stored; the plaintext token appears once in create/rotate responses and never in list/detail/errors/Audit. Rotation invalidates the old token immediately; delete removes the credential and invalidates the token immediately.
- Agent names are unique per tenant (≤100 runes, control characters rejected) and each tenant/host pair allows one agent; the bound host must belong to the current tenant, be non-deleted and non-retired, and pass the caller's DataScope check; cross-tenant and missing resources are invisible.
- The report payload accepts only `agentVersion` (optional), `hostname` (optional), `os`, `osVersion`, `cpuCores`, `memoryGb`, `diskGb` and `installedComponents` (optional, ≤100 items with unique names carrying only name/version); control characters, negative resources, non-finite numbers and oversized structures are rejected (`business.cmdb.agent.reportInvalid`) and request bodies are capped at 64 KiB.
- The server generates the UTC observation timestamp, locks the `id + token_hash + status=active` agent row `FOR UPDATE` inside a transaction, reuses `host.ApplyAgentReportTx` to lock the bound host and update allowed fields plus `connectivity_state=reachable`, `connectivity_observed_at`, `state_version+1`, `updated_by=agent:<id>` and lifecycle-derived `status`, then atomically updates `last_report_at/last_agent_version/report_count`; labels, business scope/department, credentials, lifecycle, IP/SSH port and provenance stay untouched. Old tokens after rotation/disable/delete are rejected immediately without updating the host.

## 22.4 Frontend Agent Management Page

- New `/business/cmdb/agent` `CmdbAgentList`: governance metrics and rail drawer, keyword+status filters, standard action bar (add/integration guide) and table for name/bound host/enabled state/report health/last report/report count/agent version/token hint/last management update; rotate token, enable/disable, edit and delete are permission-gated, with create/edit requiring `agent:create/update` plus `host:view`, duplicate submission prevented while toggling, and health derived from the 10-minute freshness window (healthy/stale/never reported/disabled).
- `CmdbAgentFormModal` loads host candidates (first 100; larger inventories documented as host page or API binding), validates name and host selection; `CmdbAgentTokenModal` shows the plaintext token once after create/rotate (warning, copy button, gone after closing) together with the report endpoint, Bearer token and CSRF double-submit headers, sample payload and read-only boundary notes; the integration guide entry reuses the same modal without a plaintext token.
- 5-locale module resources, fallback and backend zh-CN/en-US seeds stay synchronized; 1440/390 viewports avoid horizontal overflow and raw i18n keys; smoke tests assert zero console errors.

## 22.5 Verification and Explicit Scope

- Backend `cmdb/agent` and `host` tests cover token generation/hash/one-time return/rotation/toggle/delete, CRUD/name and host uniqueness/cross-tenant/retired hosts, report validation/transaction atomicity/field allowlist/connectivity and state version, old-token invalidation, handler permission matrix and Audit/SafeMetadata; CGO `-race`, frontend type-check/lint/unit/build (`agentDsl`/`agentApi`), real-backend Playwright smoke (agent CRUD/token modal/real report/rotate/toggle/edit/delete/restricted read-only role/1440/390 screenshots) and local isolated real-report acceptance.
- Bastion recording/replay and Windows WinRM are delivered by Phase 4 batch 5 (see #23) and batch 6 (see #24); recording is disabled by default and enabled per tenant from the host workbench with a configurable retention window.

# 23. Bastion Session Recording and Replay (Phase 4 Batch 5)

## 23.1 Module Boundaries

- New `cmdb/recording` (`model/dto/service/handler`): tenant-level WebShell recording switch and retention policy, asciicast v2 recording handle (`OnInput/OnOutput/OnResize/Close`), AES-256-GCM encrypted storage, metadata list/detail, authorized replay and retention cleanup; the `webshell` package adds the `RecordingHandle/Recorder/RecordingPolicy` hook, and `ws_bridge` forwards terminal events and closes the recording when the session ends.
- Migration `000060_cmdb_webshell_recording` creates `biz_cmdb_webshell_recording` (tenant/host/unique session/actor/status/format/cols+rows/event count/bytes/`content_cipher`/start-end/expires) and `biz_cmdb_webshell_recording_setting` (one row per tenant with switch and retention days), mirrored with `business-overlay.json businessMigrations`; it never stores plaintext terminal content, credentials or raw commands.

## 23.2 API, Permissions and Limits

- Routes: `GET /api/v1/business/cmdb/hosts/:id/recordings`, `GET /hosts/:id/recordings/:recordingId`, `GET /hosts/:id/recordings/:recordingId/replay` and `GET/PUT /api/v1/business/cmdb/recording/policy`; new permissions `business:cmdb:host:recording` and `business:cmdb:host:recording-config`, with menu actions and zh-CN/en-US seeds synchronized.
- Host-scoped routes must authorize through `host.HostService.ResolveRemoteTarget(ctx, hostID, common.GetDataScope(c))` (tenant + DataScope), fail closed with 403 `permission.denied` when no resolver is installed, and map invisible/cross-tenant hosts to 404 `business.cmdb.host.notFound`. Policy routes are tenant-scoped.
- All routes use metadata-only Base Audit and requestlimits (GET 10s; PUT 64 KiB/10s); request bodies and terminal content never enter Audit/logs.

## 23.3 Recording, Encryption and Cleanup

- Recording is disabled by default (`Enabled=false`, retention 30 days by default, bounded 1–365, out-of-range falls back); WebShell `CreateSession` only creates a recording handle when the tenant policy is enabled.
- Input/output/resize events are appended as asciicast v2 (header JSON line plus `[time,"i"|"o"|"r",data]` lines); one session is capped at 2 MiB and marked `truncated` when exceeded; out-of-range `cols/rows` fall back to 80×24; invalid UTF-8 events are dropped.
- On session/bridge close the full content is encrypted with `secrets.Encrypt` (AES-256-GCM, `v1:` envelope) into `content_cipher`; list/detail return metadata only (never ciphertext or plaintext); replay decrypts only inside an authorized request and is not cached.
- `PurgeExpired` deletes rows past `expires_at`; `RunRetention` runs hourly, started/canceled by the composition-root `LifecycleManager` task `cmdb-recording-retention` with a Base shutdown hook fallback.

## 23.4 Frontend Recording Modal

- The host workbench adds a "Session recordings" entry (visible with `business:cmdb:host:recording`); `CmdbRecordingModal` shows the history table (session ID/actor/status/event count/bytes/started/expires), a read-only xterm replay driven by event timestamps, and the policy switch/retention days (editable only with `recording-config`, otherwise disabled with save hidden), covering loading/empty/error/replay loading/replay error/policy saving states.
- 5-locale module resources, fallback and backend zh-CN/en-US seeds stay synchronized; 1440/390 viewports avoid horizontal overflow and raw i18n keys.

## 23.5 Verification and Explicit Scope

- Backend `recording` tests cover policy bounds/tenant isolation, asciicast v2 encrypted storage and replay, retention purge, oversize truncation and host authorization fail-closed/DataScope propagation/malformed-ID early rejection; frontend type-check/build/unit tests and `verify:slice --scope cmdb`.
- Recording export/download/search/sharing and replay timeline scrubbing are out of scope for this batch.

# 24. Windows WinRM Inventory Collection (Phase 4 Batch 6)

## 24.1 Module Boundaries

- New `host_winrm.go` in the `host` package: `collectWindowsHost` runs a fixed read-only PowerShell inventory through `masterzen/winrm`, parses OS version/CPU cores/memory/disk, then reuses `applyCollectedInfo` and `recordCollectionRun` to update host fields, connectivity and collection history; no new routes, permissions or migrations.
- `github.com/masterzen/winrm` is registered in `business-overlay.json goDependencies` and `backend/go.mod/go.sum`.

## 24.2 Endpoint, Credential and Security Boundaries

- Port/scheme: unset or default SSH port 22 maps to WinRM 5985 HTTP; explicit 5986 uses HTTPS; other explicit ports use HTTP; HTTPS endpoints use `Insecure=false` and always verify the server certificate with no bypass switch.
- Credentials are ephemeral: managed credential first (resolved with the host business scope and request DataScope), otherwise request `SSHUser/SSHPassword`; `private_key` returns `business.cmdb.collect.winrmAuthUnsupported`; empty user/password returns `common.param_invalid`; passwords are never persisted, logged or returned in failure messages.
- The fixed read-only PowerShell command only runs `Get-CimInstance` against `Win32_OperatingSystem`/`Win32_Processor`/`Win32_ComputerSystem`/`Win32_LogicalDisk` with no user input concatenation; key=value output is parsed and OS=windows, non-empty version and positive resources are enforced.
- Timeouts follow `collectTimeout`/`collectCommandTimeout`; canceled contexts fail before sending; timeout errors map to `business.cmdb.collect.winrmTimeout`.

## 24.3 Verification and Explicit Scope

- `host_winrm_test.go` covers endpoint selection, inventory parsing, cancellation/incomplete rejection, credential validation, client construction and HTTPS verification; targeted `go test`, `go build` and frontend checks.
- Windows command execution/inspection/WebShell/file management, certificate/Kerberos auth and custom CA are out of scope; live WinRM verification depends on a host WinRM service and account, with results or an explicit gap recorded in task evidence.
