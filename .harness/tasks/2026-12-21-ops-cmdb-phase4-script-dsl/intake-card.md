# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/** (例外：Ops business overlay 白名单 backend/modules/system/iam/menu/business_overlay_component_registry.go 仅追加 business/cmdb/script/CmdbScriptList 键以满足菜单契约，不改共享系统域逻辑); foundation-release.lock.json; 历史归档 evidence; 未跟踪的 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: CMDB Phase 4 第二批——脚本市场与命令/巡检 DSL：新增租户级脚本定义（只读内置脚本 + 租户自定义脚本、key/name/kind/body/parameters/checks/timeout/status、版本与审计归因），命令 DSL 模板 `${}`/`{{param}}` 参数校验与 shell 安全转义渲染后复用既有 `command.Service.Execute` 执行；巡检 DSL 声明 1–5 个有界检查（命令模板/期望退出码/可选期望输出子串/warn 级别），复用目标解析与 CommandProvider、只保存检查状态/固定摘要（不保存原始输出）并写入既有 inspection run 历史；前端脚本市场页面（列表/搜索/详情/内置只读/租户 CRUD 编辑器）与主机详情工作台脚本执行弹窗（参数表单、临时命令输出/巡检检查项展示），五语言 locale/fallback 与后端 seed；迁移、权限/菜单、路由/limits/metadata-only Audit；后端/前端/真实隔离 Linux 验收/文档与独立评审。
- Out of Scope: 定时任务中心、Agent 管理、堡垒机录屏回放、Windows WinRM（后续阶段）；不修改 pantheon-base；不新增 Base 逻辑；不操作共享靶机；不提交未跟踪用户任务书。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `cmdb/command.Service.Execute`、`cmdb/inspection.Service`（目标解析/provider/历史模型与内部分析助手）、`cmdb/remote.AuthorizeRequest/AuthorizeHost`、`remoteaccess.CommandProvider`；Base tenant/DataScope/RBAC/auditpolicy/requestlimits/permissionroutes/i18n；前端 `PageContainer`/`AppTable`/`AppModal`/`SearchToolbar`/`Status`/`Alert`/`Input`/`InputNumber`/`Select`/`Space`/`Typography`/`FormSection`、`usePermission`、`hostWorkbench` 状态 tone 与五语言模块 locale + fallback。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 新增 `business:cmdb:script:view`（脚本市场页/列表/详情）、`business:cmdb:script:create`、`business:cmdb:script:update`、`business:cmdb:script:delete`；脚本执行复用 `business:cmdb:host:command-exec`（命令脚本）与 `business:cmdb:host:inspect`（巡检脚本），不新增执行权限；admin seed 自动绑定并同步菜单动作。
- Negative / Boundary Cases: 未登录/缺权限 403 且不调用执行器；脚本 CRUD 列表/详情/更新/删除跨租户不可见（404/403）；内置脚本（tenant_id=0）不可修改/删除；key 冲突/空名/非法 kind/超长 body/非法 parameters/checks 返回稳定 400 错误 key；参数缺失/类型错误/枚举越界/pattern 不匹配/未知参数/渲染后超 8KiB 拒绝；参数值始终 POSIX 单引号转义，禁止注入；巡检检查数量/ID/长度有界；执行 host 跨租户/DataScope 外/无凭据/Host Key 未信任/超时/并发/输出超限沿用单机服务 fail-closed；命令与巡检结果原始 stdout/stderr 仅本次响应返回，不写入脚本、Audit、历史或日志；脚本 body/参数值请求体不进入 metadata-only Audit；脚本运行请求体 ≤64KiB，超时覆盖命令/巡检 DSL 最长执行。

## 5. UI 六态与交互锚点

- UI States & Prototype: 脚本市场页 loading/empty/error/forbidden/正常/搜索过滤/内置只读/租户可编辑；创建/编辑弹窗字段校验与错误提示（builtin 隐藏编辑/删除）；主机详情工作台新增“执行脚本”入口（按命令/巡检权限分组展示可见脚本），运行弹窗参数表单、运行态、请求级错误、命令临时 stdout/stderr 与巡检检查项结果、超时提示；1440 与 390 视口无横向溢出、无原始 i18n key、五语言模块 locale/fallback 同步。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增脚本市场与 DSL 错误 key（zh-CN/en-US 后端 seed + 五语言模块 locale + `src/i18n/resources/business/*.ts` fallback）并同步 `BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md`；`BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` 新增第 20 节并更新延期列表；迁移 000057 同步 `backend/pkg/database/migrations` 与 `backend/modules/business/cmdb/migrations` 及 `business-overlay.json businessMigrations`。
- Verification Command: `npm run check:intake -- --card pantheon-ops/.harness/tasks/2026-12-21-ops-cmdb-phase4-script-dsl/intake-card.md --profile pantheon`；`$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb`；CGO `-race` 后端 `shared/remoteaccess` + `cmdb/...`；真实 Docker 隔离 Linux 脚本/巡检 DSL 验收；harness/overlay/drift/boundary/encoding 门禁与独立只读评审。
- Open Questions: none
