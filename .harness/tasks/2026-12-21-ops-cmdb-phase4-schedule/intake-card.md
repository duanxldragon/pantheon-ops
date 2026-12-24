# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/** (例外：Ops business overlay 白名单 backend/modules/system/iam/menu/business_overlay_component_registry.go 仅追加 business/cmdb/schedule/CmdbScheduleList 键以满足菜单契约，不改共享系统域逻辑); foundation-release.lock.json; 历史归档 evidence; 未跟踪的 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 pantheon-ops-cmdb-phase1-taskbook.md 以及 pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: CMDB Phase 4 第三批——定时任务中心：租户级定时任务 CRUD（名称/描述、引用脚本、显式主机 1–20 台、参数快照、5 段 cron 表达式 + IANA 时区、启用/停用）、服务端 cron 校验与未来 5 次触发预览、自动触发循环与手动 run-now、跨实例 MySQL 租约 single-flight（续租/fencing/过期接管）、最多 2 并发逐主机复用既有脚本执行服务（命令脚本 `command.Service.Execute`、巡检 DSL `inspection.Service.RunCustom`），仅保存运行元数据与逐主机状态/固定摘要（不保存原始输出/渲染命令/参数运行值/凭据）；新增迁移 000058（job/run/lease 三表双副本 + overlay manifest）、权限 `business:cmdb:schedule:view/create/update/delete/run`、菜单/组件注册/五语言 locale+fallback 与后端 seed、requestlimits、metadata-only Audit + SafeMetadata；前端定时任务页面（治理汇总/搜索/筛选/CRUD/启停/立即执行/运行历史与逐主机结果/参数表单复用脚本 DSL 组件）及 1440/390、五语言、真实后端 smoke、后端/前端测试、本地 Docker 隔离 Linux 真实验收、文档/证据与独立只读评审。
- Out of Scope: Agent 管理、堡垒机录屏回放、Windows WinRM（后续独立阶段）；平台级通用调度中心（属 pantheon-base `platform` 域，不在 Ops 实现）；不修改 pantheon-base；不新增第三方依赖；不操作共享靶机；不提交未跟踪用户任务书。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `cmdb/script.Service`（Get/RunCommand/RunInspection 与 DSL 参数校验/渲染）、`cmdb/command.Service.Execute`、`cmdb/inspection.Service.RunCustom`、`cmdb/remote`（AuthorizeRequest/AuthorizeHost/AllowsPermission/ErrorKey/SetSafeAuditIdentity）、`cmdb/host.HostService.ResolveRemoteTarget`、`tenantcontext`/tenant 作用域；Base `requestlimits`/`auditpolicy`/`permissionroutes`/`common`；前端 `PageContainer`/`AppTable`/`AppModal`/`SearchToolbar`/`Status`/`Alert`/`Input`/`Select`/`Switch`/`Typography`、`script/scriptDsl.ts` 参数校验与 `requestErrorKey`、五语言模块 locale + fallback。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 新增 `business:cmdb:schedule:view/create/update/delete/run`；CRUD 与执行处理器额外校验 `business:cmdb:script:view` 与脚本类型执行权限（命令脚本 `business:cmdb:host:command-exec`；巡检脚本 `business:cmdb:host:inspect`，租户自定义巡检 DSL 额外要求 `host:command-exec`），与既有脚本市场权限一致；admin seed 自动绑定并同步菜单动作。
- Negative / Boundary Cases: 未登录/缺权限 403 且不调用执行器或写库；跨租户任务列表/详情/更新/删除/启停/立即执行/历史不可见（notFound）；创建/更新引用跨租户或不存在脚本拒绝；主机 0/重复/>20/跨租户/DataScope 外拒绝；cron 非法/字段越界/不支持宏或秒段/无有效触发返回稳定 400 错误 key；时区非法拒绝；参数缺失/类型错误/跨脚本 schema 校验失败拒绝；同租户重名拒绝；禁用任务不自动触发；手动立即执行在租约占用时返回 busy 且不重复执行；跨实例/并发 tick 仅一个执行者；运行历史只含状态/计数/耗时/错误 key/固定摘要与主机 ID，禁止 stdout/stderr/渲染命令/参数值/凭据/地址进入 job/run 表、Audit、日志或响应错误；任务脚本/参数/请求体不进入 metadata-only Audit；运行/请求超时取消/关机取消记录稳定结局；删除任务清理租约与运行历史。

## 5. UI 六态与交互锚点

- UI States & Prototype: `/business/cmdb/schedule` 列表页 loading/empty/error/forbidden/正常/搜索与筛选/启用停用/运行历史抽屉；创建编辑弹窗字段校验（名称/脚本/主机多选≤20/参数/cron/时区/启用）与服务端未来 5 次触发预览；行内操作（立即执行/启停/历史/编辑/删除）按权限显隐，立即执行中禁用重复提交并展示最终状态；历史弹窗展示运行状态/触发来源/耗时/计数/错误 key 与逐主机结果（不含原始输出）；1440 与 390 视口无横向溢出、无原始 i18n key、五语言模块 locale/fallback 同步。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增定时任务页/字段/状态/错误 key（zh-CN/en-US 后端 seed + 五语言模块 locale + `src/i18n/resources/business/*.ts` fallback）并同步 `BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md`；`BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` 新增第 21 节并更新延期列表；迁移 000058 同步 `backend/pkg/database/migrations` 与 `backend/modules/business/cmdb/migrations` 及 `business-overlay.json businessMigrations`。
- Verification Command: `npm run check:intake -- --card .harness/tasks/2026-12-21-ops-cmdb-phase4-schedule/intake-card.md --profile pantheon`；`$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-schedule.json`；CGO `-race` 后端 `shared/remoteaccess` + `cmdb/...`；真实 Docker 隔离 Linux 定时任务验收；harness/overlay/drift/boundary/encoding 门禁与独立只读评审。
- Open Questions: none
