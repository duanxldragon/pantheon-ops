# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、共享契约语义改动（需 Base-first）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S5 SEC-008 审计完整性验收：实跑 14 个业务包审计元数据归属/请求体不落敏/执行与下载审计定向 Go 测试，并在 workspace 根目录运行 check-audit-coverage --strict 扫描双仓写路由，形成矩阵、warning 登记与显式 gap。
- Out of Scope: 修改审计/OperationLog 共享契约、中间件、权限码或产品代码；Base/系统域（Base warning 按 Base-first 回 Base 仓）；SEC-009/010 其余条目。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: Base OperationLog/审计上下文与 scripts/harness/check-audit-coverage.mjs；业务各 handler 审计测试；.tmp/run-with-env.mjs 按变量名注入凭据。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 复用既有业务读/写/执行/管理权限与 DataScope；不新增权限码。
- Negative / Boundary Cases: 脚本/命令/批量/Agent 请求审计不读取或持久化请求体/令牌；下载与执行仅持久化元数据归属与结果；Bearer 鉴权与租户归属；操作日志写路由扫描；写路由必须有审计中间件或默认覆盖。

## 5. UI 六态与交互锚点

- UI States & Prototype: 后端审计完整性验收，不改前端组件/视觉；不新增截图证据。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n key；审计事件标题/动作沿用既有 canonical key。
- Verification Command: node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(RemoteAudit|DownloadHandlerPersists|ScriptRoutesAudit|CommandRequestAudit|BatchCommandRequestAudit|AgentReportAudit|AgentHandlerAuth|AgentReportHandlerBearer|ScheduleHandlerAuth|ScheduleRunNowMetadata|ScriptHandlerAuth|FileManagerHandlersRecord|WebshellHandlersRecord|BatchHandlerIdentity|BatchHandlerAuthorized|CommandHandlerIdentity|ExecutePersistsMetadata|ExecuteValidates|Partner|CredentialExecutionMetadata|FixedTemplateAllowsSemverBuildMetadata|DownloadRedaction|RetireMetadata|PreviewPlanRedaction|ExecutionWorkbenchMetadata|StorageSecrets|NotificationSecrets|CoalescedHistory|WorkspaceLifecycleCurrentSource|OIDCIdentity|GovernanceRoutesBind|ProcessArgoCDEventRefusesForeign)' ./modules/business/cmdb ./modules/business/cmdb/agent ./modules/business/cmdb/schedule ./modules/business/cmdb/script ./modules/business/cmdb/filemanager ./modules/business/cmdb/webshell ./modules/business/cmdb/batch ./modules/business/cmdb/command ./modules/business/deploy ./modules/business/filedist ./modules/business/observability ./modules/business/k8s/rbac ./modules/business/modulegovernance ./modules/business/cicd/argocd ；并在含 pantheon-base 与 pantheon-ops 的 workspace 目录运行 node scripts/harness/check-audit-coverage.mjs --root .. --strict
- Open Questions: none
