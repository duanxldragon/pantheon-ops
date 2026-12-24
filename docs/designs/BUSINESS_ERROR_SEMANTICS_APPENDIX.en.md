---
title: Ops Business Error Semantics Appendix
doc_type: Design
layer: business/*
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
updated_at: 2026-12-21
---

# Ops Business Error Semantics Appendix

Chinese version: [BUSINESS_ERROR_SEMANTICS_APPENDIX.md](./BUSINESS_ERROR_SEMANTICS_APPENDIX.md)

This appendix is the repository-level canonical business error-key reference for `pantheon-ops`. Backend responses, frontend i18n, API integration, acceptance, and audit detail must use the same semantic vocabulary.

---

## 1. Rules

### 1.1 Canonical Naming

Business error keys use:

```text
business.<module>.<resource>.<reason>
```

`module` and `resource` identify the business domain; `reason` uses lowerCamelCase. Do not add legacy short namespaces such as `cmdbhost.*`, `cmdbgroup.*`, or `cmdblabel.*`.

### 1.2 Responsibility Split

- backend returns stable error keys
- frontend translates keys to localized text
- audit detail, import/export results, banners, and toasts resolve by key instead of hardcoded natural language

### 1.3 HTTP Guidance

| Scenario                        | Suggested HTTP | Example semantics                      |
| :------------------------------ | :------------- | :------------------------------------- |
| missing or malformed input      | `400`          | `*.nameRequired`, `*.invalidValue`     |
| forbidden                       | `403`          | `permission.denied` or `*.forbidden`   |
| missing resource                | `404`          | `*.notFound`                           |
| uniqueness or state conflict    | `409`          | `*.ipExists`, `*.invalidStartState`    |
| dependency or execution failure | `422` or `500` | `*.sshAuthFailed`, `*.executionFailed` |

Generic Base keys such as `param.invalid`, `permission.denied`, and `request.failed` remain valid when no business-specific meaning is required.

---

## 2. CMDB Canonical List

Source: `BUSINESS_CMDB_MODULE_DESIGN.md`.

### 2.1 Host

| Key                           | Meaning           |
| :---------------------------- | :---------------- |
| `business.cmdb.host.notFound` | host not found    |
| `business.cmdb.host.ipExists` | IP already exists |

### 2.2 Collect

| Key                                      | Meaning                   |
| :--------------------------------------- | :------------------------ |
| `business.cmdb.collect.sshConnectFailed` | SSH connection failed     |
| `business.cmdb.collect.sshAuthFailed`    | SSH authentication failed |
| `business.cmdb.collect.executionFailed`  | collection command failed |

### 2.3 Group

| Key                                     | Meaning                   |
| :-------------------------------------- | :------------------------ |
| `business.cmdb.group.notFound`          | group not found           |
| `business.cmdb.group.invalidConditions` | invalid filter expression |

### 2.4 Label

| Key                             | Meaning                                |
| :------------------------------ | :------------------------------------- |
| `business.cmdb.label.keyExists` | label key already exists               |
| `business.cmdb.label.invalid`   | invalid label schema                   |
| `business.cmdb.label.inUse`     | label is referenced by a host or group |
| `business.cmdb.label.notFound`  | label schema not found                 |

### 2.5 CMDB Phase 2 Canonical List (D-13 closure)

| Key                                                     | Meaning                                                     |
| :------------------------------------------------------ | :---------------------------------------------------------- |
| `business.cmdb.host.hostnameRequired`                   | hostname is required                                        |
| `business.cmdb.host.ipRequired`                         | IP address is required                                      |
| `business.cmdb.host.osRequired`                         | operating system is required                                |
| `business.cmdb.host.statusInvalid`                      | invalid host status value                                   |
| `business.cmdb.host.stateInvalid`                       | invalid lifecycle/connectivity state transition             |
| `business.cmdb.host.stateStale`                         | manual transition expected state version is stale           |
| `business.cmdb.host.activeServiceReference`             | host is referenced by active service instances              |
| `business.cmdb.host.ownershipCommandRequired`           | business-scope ownership changes require a BizScope command |
| `business.cmdb.host.ownershipConflict`                  | business-scope ownership conflict                           |
| `business.cmdb.host.ownershipLockTimeout`               | business-scope ownership lock timed out                     |
| `business.cmdb.collect.sshHostKeyRequired`              | SSH host fingerprint is required                            |
| `business.cmdb.collect.sshHostKeyMismatch`              | SSH host fingerprint does not match                         |
| `business.cmdb.collect.sshConnectFailed`                | SSH connection failed                                       |
| `business.cmdb.collect.sshAuthFailed`                   | SSH authentication failed                                   |
| `business.cmdb.collect.executionFailed`                 | collection command failed                                   |
| `business.cmdb.collect.credentialResolverNotConfigured` | credential resolver is not configured                       |
| `business.cmdb.collect.trustHostKeyPermissionRequired`  | trusting a new host key requires the `trust-key` permission |
| `business.cmdb.group.parentNotFound`                    | parent group not found                                      |
| `business.cmdb.group.nameRequired`                      | group name is required                                      |
| `business.cmdb.label.keyRequired`                       | label key is required                                       |
| `business.cmdb.label.nameRequired`                      | label name is required                                      |
| `business.cmdb.label.categoryRequired`                  | label category is required                                  |
| `business.cmdb.label.categoryInvalid`                   | label category is invalid                                   |
| `business.cmdb.label.valueModeRequired`                 | label value mode is required                                |
| `business.cmdb.label.valueModeInvalid`                  | label value mode is invalid                                 |
| `business.cmdb.label.dictCodeRequiredForDict`           | dict mode requires a dict code                              |
| `business.cmdb.label.optionsRequiredForEnum`            | enum mode requires options                                  |
| `business.cmdb.label.statusInvalid`                     | invalid label status                                        |

CMDB handlers fall back to `request.failed` for unexpected failures and explicitly pass camelCase canonical keys through `failHostError` / `failGroupError` / `failLabelError`. Legacy `cmdbhost.*` / `cmdbgroup.*` / `cmdblabel.*` namespaces are retired and must not be returned or added; frontend locale and static fallback resources are kept in sync.

---

## 3. Deploy Canonical List

Source: `BUSINESS_DEPLOY_MODULE_DESIGN.md`.

### 3.1 Package

| Key                                           | Meaning                        |
| :-------------------------------------------- | :----------------------------- |
| `business.deploy.package.nameRequired`        | package name is required       |
| `business.deploy.package.versionRequired`     | package version is required    |
| `business.deploy.package.nameVersionConflict` | package name/version conflicts |
| `business.deploy.package.commandTooLong`      | command template is too long   |

### 3.2 Task

| Key                                             | Meaning                                        |
| :---------------------------------------------- | :--------------------------------------------- |
| `business.deploy.task.notFound`                 | task not found                                 |
| `business.deploy.task.forbidden`                | current user cannot view or operate the task   |
| `business.deploy.task.nameRequired`             | task name is required                          |
| `business.deploy.task.packageRequired`          | package is required                            |
| `business.deploy.task.packageDisabled`          | package is disabled                            |
| `business.deploy.task.scopeRequired`            | host deployment requires a business scope      |
| `business.deploy.task.scopeInvalid`             | business scope is invalid                      |
| `business.deploy.task.targetRequired`           | target host or group is required               |
| `business.deploy.task.invalidTargetType`        | target type is invalid                         |
| `business.deploy.task.targetOutOfScope`         | target is outside the current data scope       |
| `business.deploy.task.invalidExecutorType`      | executor type is invalid                       |
| `business.deploy.task.invalidAction`            | task action is invalid                         |
| `business.deploy.task.targetStatusMismatch`     | target status does not allow the action        |
| `business.deploy.task.templateNotFound`         | referenced template not found                  |
| `business.deploy.task.templateDisabled`         | referenced template is disabled                |
| `business.deploy.task.packageNotFound`          | referenced package not found                   |
| `business.deploy.task.invalidStartState`        | current state cannot start                     |
| `business.deploy.task.invalidUpdateState`       | current state cannot be updated                |
| `business.deploy.task.invalidDeleteState`       | current state cannot be deleted                |
| `business.deploy.task.emptyResolvedTargets`     | target resolution returned no executable hosts |
| `business.deploy.task.invalidCancelState`       | current state cannot be canceled               |
| `business.deploy.task.templateParamsInvalid`    | template parameters or variables are invalid   |
| `business.deploy.task.templateInvalid`          | fixed template definition is invalid           |
| `business.deploy.task.installCommandRequired`   | install action has no install command          |
| `business.deploy.task.uninstallCommandRequired` | uninstall action has no uninstall command      |
| `business.deploy.task.packageSourceMissing`     | fixed-template package source is missing       |
| `business.deploy.task.sshHostKeyRequired`       | SSH host fingerprint is required               |
| `business.deploy.task.sshHostKeyMismatch`       | SSH host fingerprint mismatch                  |
| `business.deploy.task.sshUserRequired`          | SSH user is required                           |
| `business.deploy.task.sshPasswordRequired`      | password authentication requires a password    |
| `business.deploy.task.sshPrivateKeyRequired`    | private-key authentication requires a key      |
| `business.deploy.task.sshAuthFailed`            | SSH authentication failed                      |
| `business.deploy.task.sshConnectFailed`         | SSH connection failed                          |

### 3.3 TaskHost

| Key                                                  | Meaning                           |
| :--------------------------------------------------- | :-------------------------------- |
| `business.deploy.taskHost.notFound`                  | host execution detail not found   |
| `business.deploy.taskHost.invalidResultState`        | current state cannot be marked    |
| `business.deploy.taskHost.markFailed.reasonRequired` | failure marking requires a reason |

### 3.4 Template

Deploy Template CRUD is implemented, but a canonical error-key list for the Template resource has not yet been defined. This is an explicit placeholder, not permission to invent keys in this task. Define keys here first when template-specific business errors are introduced, then synchronize the module design and i18n resources.

---

## 4. BizScope Migrated State

Source: `BUSINESS_BIZSCOPE_MODULE_DESIGN.md`.

### 4.1 Canonical List

| Key                            | Meaning                                                        | Source                                           |
| :----------------------------- | :------------------------------------------------------------- | :----------------------------------------------- |
| `business.bizscope.codeExists` | duplicate business-scope code                                  | Create / Update uniqueness validation            |
| `business.bizscope.inUse`      | scope still has bound hosts                                    | Delete reference protection                      |
| `business.bizscope.notFound`   | scope, binding target, or in-scope host not found              | Detail / Hosts / Bind / Unbind / Update / Delete |
| `param.invalid`                | invalid request                                                | generic Base parameter key                       |
| `request.failed`               | query, database, or framework failure without business meaning | generic Base request-failure key                 |

`backend/modules/business/bizscope` no longer returns `bizscope.code_exists`, `bizscope.in_use`, or `bizscope.not_found`.

### 4.2 Handler Pipeline-Key Migration

| Retired handler key             | Migrated handling                                                                                                                                            |
| :------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bizscope.list.error`           | no distinct business meaning; falls back to `request.failed`                                                                                                 |
| `bizscope.options.error`        | no distinct business meaning; falls back to `request.failed`                                                                                                 |
| `bizscope.detail.error`         | returns `business.bizscope.notFound` for a missing resource; otherwise falls back to `request.failed`                                                        |
| `bizscope.hosts.error`          | returns `business.bizscope.notFound` for a missing scope; otherwise falls back to `request.failed`                                                           |
| `bizscope.availableHosts.error` | returns `business.bizscope.notFound` for a missing scope; otherwise falls back to `request.failed`                                                           |
| `bizscope.bindHosts.error`      | returns `business.bizscope.notFound` for a missing scope or in-scope host and `param.invalid` for empty hostIds; otherwise falls back to `request.failed`    |
| `bizscope.unbindHost.error`     | returns `business.bizscope.notFound` for a missing scope, host, or binding; otherwise falls back to `request.failed`                                         |
| `bizscope.create.error`         | returns `business.bizscope.codeExists` for a code conflict; otherwise falls back to `request.failed`                                                         |
| `bizscope.update.error`         | returns `business.bizscope.notFound` for a missing resource and `business.bizscope.codeExists` for a code conflict; otherwise falls back to `request.failed` |
| `bizscope.delete.error`         | returns `business.bizscope.inUse` while hosts are bound and `business.bizscope.notFound` for a missing resource; otherwise falls back to `request.failed`    |

### 4.3 Legacy-Key Fallback Decision

Decision: **remove the legacy keys directly; do not retain a one-version fallback mapping**.

The frontend request layer only validates that backend `message` looks like an i18n key and then performs an exact translation lookup. It has no business branch for the old BizScope short keys. A missing translation displays `request.failed` plus the raw key in development and only `request.failed` in production. Retaining aliases would therefore extend a dual-key lifecycle without required compatibility. The zh-CN / en-US module locales and backend seed now use canonical keys, and the seed removes the three legacy runtime rows owned by `business.bizscope`.

---

## 5. Requirements for New Modules

Every new `business/*` design must define its namespace, resource-level canonical list, validation errors, state-transition errors, permission/data-scope errors, and external-dependency failures before implementation.

---

### 5.1 E01/E02 Lifecycle and Sync Observation Canonical Errors

| Key                                                | Meaning                                                                           |
| :------------------------------------------------- | :-------------------------------------------------------------------------------- |
| `business.filedist.task.executionInterrupted`      | Execution was interrupted. Review the results before retrying.                    |
| `business.filedist.task.transferFailed`            | Transfer failed. Review target results before retrying.                           |
| `business.filedist.task.executionBusy`             | Another process owns file distribution. Try again later.                          |
| `business.filedist.task.notDue`                    | The task is not due yet.                                                          |
| `business.filedist.task.notCancellable`            | The task cannot be cancelled in its current state.                                |
| `business.filedist.task.invalidContext`            | The execution context is invalid. The task has not started.                       |
| `business.cicd.application.syncInProgress`         | The application is syncing. Wait for the current operation to finish.             |
| `business.cicd.application.syncObservationTimeout` | Sync observation timed out. The result is unknown; check the actual ArgoCD state. |
| `business.cicd.application.sourceChanged`          | The application source changed. Refresh before submitting another sync.           |

The new keys do not retain the six temporary FileDist short-key aliases. Handlers explicitly preserve these declared keys because the locked generic resolver accepts lower-case segments only. Cancellation does not roll back remote bytes; observation timeout means Unknown, never successful deployment. The production job/source authorization provider and process-level shutdown join remain separate acceptance gaps.

### 5.2 CMDB Phase 3 Remote Access, WebShell and File Manager Keys

| Key                                            | Meaning                                                       |
| :--------------------------------------------- | :------------------------------------------------------------ |
| `business.cmdb.remote.credentialRequired`      | Host has no default remote credential reference               |
| `business.cmdb.remote.credentialNotFound`      | Credential is missing/deleted or outside tenant/DataScope     |
| `business.cmdb.remote.credentialInactive`      | Credential is disabled                                        |
| `business.cmdb.remote.credentialUnsupported`   | Credential auth mode or key format is not supported           |
| `business.cmdb.remote.credentialInvalid`       | Credential material is empty or unparsable                    |
| `business.cmdb.remote.credentialResolveFailed` | Credential resolution failed closed                           |
| `business.cmdb.remote.hostKeyRequired`         | Host has no trusted SSH host-key fingerprint                  |
| `business.cmdb.remote.hostKeyMismatch`         | Observed host key differs from the trusted fingerprint        |
| `business.cmdb.remote.authFailed`              | SSH authentication was rejected                               |
| `business.cmdb.remote.networkFailed`           | Target network is unreachable                                 |
| `business.cmdb.remote.timeout`                 | Connect/handshake/operation/idle timeout                      |
| `business.cmdb.remote.cancelled`               | Request cancelled or client disconnected                      |
| `business.cmdb.remote.connectionFailed`        | SSH handshake/channel/PTY setup failed                        |
| `business.cmdb.webshell.sessionNotFound`       | Session is missing or binding does not match                  |
| `business.cmdb.webshell.sessionExpired`        | Session closed, expired or attach window elapsed              |
| `business.cmdb.webshell.sessionUsed`           | One-time WebSocket attach was already consumed                |
| `business.cmdb.webshell.originDenied`          | WebSocket Origin is neither same-origin nor allowlisted       |
| `business.cmdb.webshell.protocolInvalid`       | Unknown, oversized or invalid WebShell control message        |
| `business.cmdb.webshell.tooManySessions`       | Per-user/per-host/global session concurrency limit reached    |
| `business.cmdb.file.invalidPath`               | Invalid virtual path (relative, encoded, control chars, etc.) |
| `business.cmdb.file.pathEscape`                | Canonical/symlink resolution escapes the allowed root         |
| `business.cmdb.file.symlinkNotAllowed`         | Mutating or deleting a symbolic link is rejected              |
| `business.cmdb.file.notFound`                  | Remote file or directory not found                            |
| `business.cmdb.file.alreadyExists`             | Destination exists without overwrite or creation conflict     |
| `business.cmdb.file.directoryNotEmpty`         | Non-empty directory deletion is rejected                      |
| `business.cmdb.file.notDirectory`              | Target is not a directory                                     |
| `business.cmdb.file.isDirectory`               | File operation targeted a directory                           |
| `business.cmdb.file.tooLarge`                  | Upload/download size limit exceeded                           |
| `business.cmdb.file.busy`                      | File operation concurrency limit reached                      |
| `business.cmdb.file.permissionDenied`          | Remote SFTP permission denied                                 |
| `business.cmdb.file.operationFailed`           | Remote file operation failed                                  |
| `business.cmdb.file.unsupported`               | Unsupported remote file type or operation                     |

### 5.3 CMDB Phase 3 Second Batch Command, Inspection and History Keys

| Key                                        | Meaning                                                                                       |
| :----------------------------------------- | :-------------------------------------------------------------------------------------------- |
| `business.cmdb.command.required`           | Command text is empty                                                                         |
| `business.cmdb.command.invalid`            | Command parameters or timeout range are invalid                                               |
| `business.cmdb.command.tooLong`            | Command text exceeds the 8 KiB limit                                                          |
| `business.cmdb.command.tooMany`            | Command concurrency limit reached                                                             |
| `business.cmdb.command.nonZeroExit`        | Remote command exited non-zero (history failure classification)                               |
| `business.cmdb.command.historyFailed`      | Metadata could not be saved; command was not executed                                         |
| `business.cmdb.batch.hostsRequired`        | Batch request selected no hosts                                                               |
| `business.cmdb.batch.tooManyHosts`         | Batch request exceeds the 20-host limit                                                       |
| `business.cmdb.batch.invalidHost`          | Batch host list contains a zero or duplicate host ID                                          |
| `business.cmdb.script.notFound`            | Script was not found or is not visible to the current tenant                                  |
| `business.cmdb.script.keyRequired`         | Script key is empty                                                                           |
| `business.cmdb.script.keyInvalid`          | Script key format is invalid                                                                  |
| `business.cmdb.script.keyImmutable`        | Update attempted to change an existing script key                                             |
| `business.cmdb.script.kindImmutable`       | Update attempted to change an existing script kind                                            |
| `business.cmdb.script.definitionTooLong`   | Normalized script definition exceeds the 48 KiB budget (keeps requests within the 64 KiB cap) |
| `business.cmdb.script.keyExists`           | Script key already exists in the tenant/built-in scope                                        |
| `business.cmdb.script.nameRequired`        | Script name is empty                                                                          |
| `business.cmdb.script.nameTooLong`         | Script name exceeds length or contains control characters                                     |
| `business.cmdb.script.descriptionTooLong`  | Script description exceeds length or contains control characters                              |
| `business.cmdb.script.kindInvalid`         | Script kind is not command or inspection                                                      |
| `business.cmdb.script.bodyRequired`        | Command script template is empty                                                              |
| `business.cmdb.script.bodyTooLong`         | Command script template exceeds 8 KiB                                                         |
| `business.cmdb.script.bodyInvalid`         | Command template has forbidden content or undeclared placeholders                             |
| `business.cmdb.script.parametersInvalid`   | Parameter definitions violate key/type/pattern/range rules                                    |
| `business.cmdb.script.checksInvalid`       | Inspection check definitions violate count/ID/command rules                                   |
| `business.cmdb.script.timeoutInvalid`      | Timeout is outside command 1–60 / inspection 1–30 second bounds                               |
| `business.cmdb.script.statusInvalid`       | Script status is not active or disabled                                                       |
| `business.cmdb.script.builtinReadonly`     | Attempt to mutate or delete a read-only built-in script                                       |
| `business.cmdb.script.disabled`            | Script is disabled and cannot run                                                             |
| `business.cmdb.script.kindMismatch`        | Script kind does not match the execution endpoint                                             |
| `business.cmdb.script.paramRequired`       | Required runtime parameter is missing                                                         |
| `business.cmdb.script.paramInvalid`        | Runtime parameter is undeclared or has an invalid value                                       |
| `business.cmdb.script.paramType`           | Runtime parameter type does not match                                                         |
| `business.cmdb.script.paramRange`          | Runtime parameter exceeds length/enum/numeric range                                           |
| `business.cmdb.script.renderedTooLong`     | Rendered command exceeds 8 KiB                                                                |
| `business.cmdb.inspection.invalidCustom`   | Inspection DSL request is invalid or exceeds check/timeout caps                               |
| `business.cmdb.inspection.unsupportedOS`   | Fixed baseline inspection only supports Linux hosts                                           |
| `business.cmdb.inspection.notFound`        | Inspection run was not found inside host/tenant scope                                         |
| `business.cmdb.inspection.executionFailed` | Fixed inspection command exited non-zero or failed                                            |
| `business.cmdb.inspection.outputTruncated` | Inspection output exceeded the command output cap                                             |
| `business.cmdb.inspection.historyFailed`   | Metadata could not be saved; inspection was not executed                                      |
| `business.cmdb.history.invalidCategory`    | Category is not command/inspection/collection/remote                                          |
| `business.cmdb.history.unavailable`        | Operation history service is not initialized or unavailable                                   |

### 5.4 CMDB Phase 4 Batch 3 Schedule Center Keys

| Key                                         | Meaning                                                                                    |
| :------------------------------------------ | :----------------------------------------------------------------------------------------- |
| `business.cmdb.schedule.notFound`           | Scheduled task was not found or is outside the current tenant scope                        |
| `business.cmdb.schedule.nameRequired`       | Task name is empty                                                                         |
| `business.cmdb.schedule.nameInvalid`        | Task name contains invalid control characters                                              |
| `business.cmdb.schedule.nameTooLong`        | Task name exceeds 100 characters                                                           |
| `business.cmdb.schedule.nameExists`         | A task with this name already exists in the tenant                                         |
| `business.cmdb.schedule.descriptionTooLong` | Description exceeds 500 characters or contains control characters                          |
| `business.cmdb.schedule.scriptRequired`     | No script was selected                                                                     |
| `business.cmdb.schedule.hostsRequired`      | No target host was selected                                                                |
| `business.cmdb.schedule.tooManyHosts`       | Target host count exceeds the 20-host limit                                                |
| `business.cmdb.schedule.invalidHost`        | Host list contains zero or duplicate host IDs                                              |
| `business.cmdb.schedule.cronInvalid`        | Cron expression is invalid (minimal five-field grammar and must have a valid next trigger) |
| `business.cmdb.schedule.timezoneInvalid`    | IANA timezone is invalid                                                                   |
| `business.cmdb.schedule.paramsTooLong`      | Script parameters exceed the 16 KiB limit                                                  |
| `business.cmdb.schedule.busy`               | The task lease is held, so run-now is rejected                                             |
| `business.cmdb.schedule.leaseLost`          | Lease loss during execution or reconciled orphan-run failure classification                |

These keys carry only stable classifications and never return underlying SSH errors, command text, output, runtime parameter values, credentials or target addresses; run history stores only status/counts/duration/fixed summaries, and 5-locale frontend resources/fallback and backend zh-CN/en-US seeds stay synchronized.

These keys carry only stable classifications and never return underlying SSH errors, command text, command/inspection output, credentials, host-key fingerprints or target addresses; runtime script parameter values, rendered commands and raw inspection DSL output are likewise never persisted to history/logs/Audit, and 5-locale frontend resources/fallback and backend zh-CN/en-US seeds stay synchronized.

### 5.5 CMDB Phase 4 Batch 4 Agent Management Keys

| Key                                 | Meaning                                                                            |
| :---------------------------------- | :--------------------------------------------------------------------------------- |
| `business.cmdb.agent.notFound`      | Agent was not found or is outside the current tenant scope                         |
| `business.cmdb.agent.nameRequired`  | Agent name is empty                                                                |
| `business.cmdb.agent.nameInvalid`   | Agent name contains invalid control characters                                     |
| `business.cmdb.agent.nameTooLong`   | Agent name exceeds 100 characters                                                  |
| `business.cmdb.agent.nameExists`    | An agent with this name already exists in the tenant                               |
| `business.cmdb.agent.hostRequired`  | No bound host was selected                                                         |
| `business.cmdb.agent.hostNotFound`  | Bound host does not exist, was deleted, or is outside the current tenant/DataScope |
| `business.cmdb.agent.hostRetired`   | Retired hosts cannot bind an agent or receive agent reports                        |
| `business.cmdb.agent.hostBound`     | This host is already bound to another agent                                        |
| `business.cmdb.agent.statusInvalid` | Agent status is not active or disabled                                             |
| `business.cmdb.agent.unauthorized`  | Agent token is missing, malformed, unknown, or invalidated by rotation/deletion    |
| `business.cmdb.agent.disabled`      | Agent is disabled and cannot report                                                |
| `business.cmdb.agent.reportInvalid` | Report payload is invalid (fields, lengths, components or resources out of bounds) |

These keys carry only stable classifications and never return plaintext tokens, token hashes, credentials, host addresses or underlying errors; report bodies and tokens never enter Audit/logs, and 5-locale frontend resources/fallback and backend zh-CN/en-US seeds stay synchronized.

### 5.6 CMDB Phase 4 Batch 5/6 Recording Replay and WinRM Keys

| Key                                          | Meaning                                                                      |
| :------------------------------------------- | :--------------------------------------------------------------------------- |
| `business.cmdb.recording.notFound`           | Session recording does not exist or is outside the current tenant/host scope |
| `business.cmdb.recording.replayFailed`       | Failed to decrypt the session recording content                              |
| `business.cmdb.recording.disabled`           | Session recording is disabled (reserved classification)                      |
| `business.cmdb.collect.winrmTimeout`         | Windows host WinRM inventory collection timed out                            |
| `business.cmdb.collect.winrmAuthUnsupported` | Windows host WinRM collection supports username/password authentication only |

Recording keys carry only stable classifications and never return ciphertext, plaintext terminal content, credentials or underlying errors; terminal content is encrypted on close, and list/detail/replay/Audit/logs never expose unauthorized content. WinRM collection keys never return passwords, credentials, host addresses or underlying transport errors; credentials are ephemeral. 5-locale frontend resources/fallback stay synchronized.

## 6. Change Rules

- update this appendix first when adding, renaming, or retiring a business error key
- module error sections are local summaries; this appendix is the ops repository canonical list
- `pantheon-base/docs/designs/ERROR_CODE_AND_I18N.md` remains the higher-level rule source for generic error handling
