# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、共享契约语义改动（需 Base-first）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S5 SEC-007 输入与外部调用安全验收：实跑 CMDB/主机/批量/脚本/定时、Deploy 模板与来源、Observability 数据源/查询/告警/Webhook/邮箱、ArgoCD、FileDist、K8s/Service/Module Governance 输入校验与拒绝路径定向 Go 测试，形成矩阵与显式 gap。
- Out of Scope: 修改输入校验/外部调用共享框架、SSRF/HTTP 客户端策略、权限码或产品代码；Base/系统域改动；SEC-008～SEC-010 其余安全条目。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 既有各模块 validator/parser/URL scheme 校验/来源获取防注入/邮箱 SMTP 私网与 CRLF 校验/ArgoCD Webhook 解码与事件拒绝/FileDist 与 K8s/Service 校验及测试；.tmp/run-with-env.mjs 按变量名注入凭据。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 复用既有业务读/写/执行/管理权限与 DataScope；不新增权限码。
- Negative / Boundary Cases: 非法/越界/注入式输入拒绝；歧义 IP 与目标选择拒绝；cron 语法/时区/DST 处理；模板循环/错误配置/不安全版本与卸载根；来源 URL scheme/注入拒绝；私网 SMTP/CRLF 拒绝；Webhook 体大小/事件拒绝；路径穿越与错误消息脱敏；非法状态转换拒绝。

## 5. UI 六态与交互锚点

- UI States & Prototype: 后端输入与外部调用安全验收，不改前端组件/视觉；不新增截图证据。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n key；错误语义沿用既有 canonical key。
- Verification Command: node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(Validate|Validation|Invalid|Reject|TargetSelection|ParseCron|Cron|Preview|CSVImport|BuildTemplate|BuildExecution|ResolveTemplateStep|FixedTemplate|SourceFetch|PreviewTicket|PreviewRejects|AlertRuleRejects|Datasource|LogQuery|QueryRecipe|QueryPermit|QueryPrivacy|QueryWorkspace|QueryResponse|EmailRejects|SMTP|Webhook|ServerTLS|DecryptInvalid|WebhookHandlersReject|ReadWebhookBodyLimit|ArgoCDEncryption|SyncRejection|ProcessArgoCDEventRejects|NormalizeLocalStoragePath|SanitizeUploadFileName|UploadPathStaysIns|AuthorizedDistributionRejects|AuthorizedDistributionRejectsUnsafe|SanitizeErrorMessage|ServiceInstanceUpdateRejects|StateTransactionRejects|HostCreateUpdateValidation|HostImportPreviewAndValidation|ParseHostImportRows|ParseSystemInfoOutputRejects|ResolveWinRMCredentialRejects|Recollect|ImportRejects|BatchHandlerInputErrors|RunInspectionsValidatesInput|HostKeyCallbackRejects|HostKeyCallbackAccept|CollectHostKeyCallback|RemoteRequestLimitsMatch|HostServiceImportRejects)' ./modules/business/cmdb ./modules/business/cmdb/host ./modules/business/cmdb/batch ./modules/business/cmdb/command ./modules/business/cmdb/script ./modules/business/cmdb/schedule ./modules/business/deploy ./modules/business/observability ./modules/business/cicd/argocd ./modules/business/filedist ./modules/business/modulegovernance ./modules/business/service ./modules/business/bizscope ./modules/business/k8s/cluster ./modules/business/k8s/rbac
- Open Questions: none
