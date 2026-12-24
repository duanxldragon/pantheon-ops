# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/** (例外：Ops business overlay 白名单 backend/modules/system/iam/menu/business_overlay_component_registry.go 仅追加 business/cmdb/agent/CmdbAgentList 键以满足菜单契约，不改共享系统域逻辑); foundation-release.lock.json; 历史归档 evidence; 未跟踪的 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: CMDB Phase 4 第四批——Agent 管理：租户级 Agent 注册/绑定主机/一次性令牌签发与轮换/启停/删除、只存 SHA-256 哈希与短提示；Token 认证的单向只读上报端点（独立于用户会话组，校验 Bearer Token、启用状态与平台 CSRF 双提交），上报只更新绑定主机的配置字段（OS/版本/CPU/内存/磁盘/已装组件/可选主机名）与 `reachable` 连通性观测、递增状态版本，不修改标签/归属/生命周期/凭据/地址；Agent 列表/治理汇总/创建编辑/令牌只显示一次弹窗/轮换/启停/删除/接入说明、五语言示例与响应式；新增迁移 000059（双副本 + overlay manifest）、权限 `business:cmdb:agent:view/create/update/delete`、菜单/组件白名单/五语言 locale+fallback 与 seed、requestlimits、metadata-only Audit + SafeMetadata；后端/前端单测、真实后端 Playwright smoke 与本地隔离真实上报验收、文档/证据与独立只读评审。
- Out of Scope: 堡垒机录屏回放、Windows WinRM（后续独立阶段）；平台级通用 Agent 或部署执行协议；不修改 pantheon-base；不新增第三方依赖；不操作共享靶机；不提交未跟踪用户任务书。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `cmdb/host.HostService`/`host.Host`（主机配置响应、状态机、租户作用域与连通性语义，新增最小 `ApplyAgentReportTx` 在同一事务内更新主机并复用 `hostStatusFromState`/校验）、`cmdb/remote`（AuthorizeRequest/ErrorKey/SetSafeAuditIdentity/AllowsPermission）、`tenantcontext`/tenant 作用域；Base `requestlimits`/`auditpolicy`/`permissionroutes`/`common`；前端 `PageContainer`/`AppTable`/`AppModal`/`SearchToolbar`/`Status`/`Alert`/`Input`/`Select`/`Button`/`Tag`/`Typography`/`Message`、`requestErrorKey`、`usePermission`、`formatDateTime`、五语言模块 locale + fallback、`getHostList`。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 新增 `business:cmdb:agent:view/create/update/delete`；列表/详情/上报说明只读仅需 view；创建与编辑绑定主机额外要求 `business:cmdb:host:view`；状态启停与令牌轮换需 update；删除需 delete；admin seed 自动绑定并同步菜单动作。上报端点使用每个 Agent 独立高熵 Bearer Token（库中仅存 SHA-256 哈希与提示），不依赖用户会话或 RBAC；禁用/删除/轮换后旧令牌立即失效；全部管理路由 metadata-only Audit + SafeMetadata，上报路由 metadata-only Audit（租户归因来自令牌）且审计不读取请求体。
- Negative / Boundary Cases: 未登录/缺权限 403 且不写库；跨租户列表/详情/更新/状态/轮换/删除不可见（notFound）；跨租户/不存在/已退役主机绑定拒绝；租户内重名或一主机重复绑定拒绝；创建返回一次性 token 且列表/详情/后续接口永不回显明文或哈希；上报缺少/错误/已删除/已轮换令牌 401，禁用令牌 403，跨租户 token 只能更新自身绑定主机；非法 JSON/超长 payload/负资源/重复或超量组件/控制字符拒绝；上报不修改标签、归属、生命周期、凭据、IP、状态来源；上报只经绑定更新该主机并落 `reachable`/观测时间/状态版本；请求体/令牌不进入 Audit、日志、列表或响应记录；删除 Agent 后令牌失效且仅清理自身记录。

## 5. UI 六态与交互锚点

- UI States & Prototype: `/business/cmdb/agent` 治理汇总/侧栏、关键词+状态筛选、表格（名称/绑定主机/启用状态/上报健康度/最近上报/上报次数/Agent 版本/令牌提示/操作）；loading/empty/error/forbidden/正常/搜索筛选/启停/删除；创建编辑弹窗含名称与主机选择（主机候选首 100 台并支持关键词过滤/或说明）、字段校验与权限隐藏；创建/轮换成功后一次性令牌弹窗（告警仅显示一次、复制按钮、上报端点/头部与 CSRF 双提交与 payload 说明，不留存 localStorage）；1440 与 390 视口无横向溢出、无原始 i18n key、控制台零错误。
- 交互锚点：无用户会话的机器端上报需按 Base 全局 CSRF 中间件同时发送匹配的 `X-CSRF-Token` 与 `pantheon_csrf_token` cookie（非浏览器凭证，仅双提交校验）；文档与弹窗接入说明明确。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增 Agent 页面/字段/状态/错误 key/令牌弹窗/接入说明（zh-CN/en-US 后端 seed + 五语言模块 locale + `src/i18n/resources/business/*.ts` fallback）并同步 `BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md`；`BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` 新增第 22 节并更新延期列表；迁移 000059 同步 `backend/pkg/database/migrations` 与 `backend/modules/business/cmdb/migrations` 及 `business-overlay.json businessMigrations`。
- Verification Command: `npm run check:intake -- --card .harness/tasks/2026-12-21-ops-cmdb-phase4-agent/intake-card.md --profile pantheon`；`$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-agent.json`；CGO `-race` 后端 `shared/remoteaccess` + `cmdb/...`；本地真实后端隔离 Agent 令牌/上报/租户/轮换/禁用/CSRF/Audit 验收；harness/overlay/drift/boundary/encoding 门禁与独立只读评审。
- Open Questions: none
