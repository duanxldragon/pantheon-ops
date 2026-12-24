---
title: CMDB Phase 4 第三批（定时任务中心）设计与验收记录
doc_type: Assessment
layer: business/*
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
updated_at: 2026-12-21
---

# CMDB Phase 4 第三批：定时任务中心

## 1. 目标与边界

在既有脚本市场、单机命令/巡检安全底座与批量编排之上交付 CMDB Phase 4 第三批：租户级定时任务中心。任务引用脚本市场中的命令/巡检脚本，按 5 段最小 cron 表达式与显式 IANA 时区在 1–20 台显式主机上执行，支持启停、手动立即执行、跨实例 MySQL 租约 single-flight、元数据-only 运行历史与逐主机固定摘要。仅沉淀 `business/cmdb/schedule`，不修改 `pantheon-base`、不实现平台级通用调度中心、不引入 cron 第三方依赖；Agent 管理、堡垒机录屏回放与 Windows WinRM 仍为后续独立阶段。

## 2. 阶段 0 审查与设计决策

- `script.Service` 已封装脚本可见性/状态校验、DSL 参数校验与安全渲染、`command.Service.Execute` 与 `inspection.Service.RunCustom`；任务执行仅加载当前租户可见脚本并把执行委托给脚本服务，不复制远程访问、凭据、Host Key、并发/输出上限或巡检历史逻辑。
- 平台 `SCHEDULER_CENTER_DESIGN.md` 属 `platform` 域且尚未在 Base 实现；本任务仅在 `business/cmdb/schedule` 实现 CMDB 业务定时任务，不新增 Base 代码。
- cron 采用既有设计文档锁定的 5 段最小子集（`*`、`*/n`、`a`、`a-b`、`a,b,c`、`a-b/n`；拒绝秒段、宏、`L/W/#`、别名月份与 `a/n`），使用 Go 标准库 `time` + `time/tzdata`，无新增依赖；时区必须为显式 IANA 名（空值默认 `UTC`，拒绝进程本地 `Local`）。DOM+DOW 同时受限时按标准 cron OR 语义；DST 不存在时间点跳过，重复时间点只触发一次。
- `next_fire_at` 以 UTC DATETIME(3) 落库；服务端统一计算/返回 RFC3339 时间与未来 5 次预览。自动触发的错过点按 `skip` 合并推进（以当前时间为基准推进，不补跑全部错过点）；`(job_id, fire_instance)` 唯一键保证重复投递不重复执行。
- 跨实例互斥采用 MySQL `biz_cmdb_schedule_lease` 行条件更新 + `lease_version` fencing token；无 `GET_LOCK`/Redis 主存储。持有者在执行期间周期续租（`lease_seconds/3`），续租失败或版本失效即取消任务 ctx 且不覆盖新持有者；领取新租约时把遗留 `running` 运行事实收敛为 `failed/leaseLost`。
- 任务配置保存脚本快照（id/key/name/kind/builtin）、显式主机 ID 1–20 台、参数值（≤16 KiB，保存前按脚本参数 schema 校验）与 cron/时区；执行时重新加载脚本并再次校验状态/类型/参数，脚本被停用或参数 schema 变化时记录失败运行而不执行主机命令。
- 每次触发（自动或手动）都写 `biz_cmdb_schedule_run`：状态、触发来源、计划时间、主机数/成功数/失败数、错误 key、耗时、操作者与逐主机元数据结果；不保存 stdout/stderr、渲染命令、参数值、凭据或主机地址。运行历史保留每任务最近 50 条，删除任务时清理租约与历史。
- 单个任务一次运行最多 10 分钟、worker=2 并发执行主机；run-now 复用同一租约与执行路径，在租约占用时返回稳定 `business.cmdb.schedule.busy`；自动触发以任务创建者作为操作者归因，手动触发使用当前操作者，并在租户上下文中复用脚本执行/历史链路。
- 新增权限 `business:cmdb:schedule:view/create/update/delete/run`；创建/更新/启用/立即执行额外校验 `business:cmdb:script:view` 与脚本类型执行权限（命令脚本 `host:command-exec`；巡检脚本 `host:inspect`，租户自定义巡检 DSL 额外要求 `host:command-exec`）；停用仅需 `schedule:update` 路由权限。
- 迁移 `000058_cmdb_schedule_center` 创建 job/run/lease 三表，双副本与 overlay `businessMigrations` 同步；`InitCmdbRemoteAccess` 启动后台 tick 循环（默认 60 秒）并通过 Base shutdown hook 优雅停止。

## 3. 实现摘要

- **后端 `cmdb/schedule`**：
  - `cron.go`：5 段解析、规范化、最小语法校验、IANA 时区校验、`Next`（DOM/DOW OR、DST 跳过/去重）与 5 次预览。
  - `service.go`：租户 CRUD、名称/描述/主机/参数/脚本/cron/时区校验、`next_fire_at` 维护（未变更 cron/时区/启用状态时保留游标）、启停、运行历史查询与去重；`script/dsl.go` 导出 `ValidateParameterValues` 供保存前校验（执行时仍重新校验）。
  - `worker.go`：MySQL 租约 claim/renew/release/ownsLease（过期接管、fencing、遗留 running 收敛）、续租协程与失租取消、`ProcessDue` 批次 50/跳过错过点/幂等投递、`RunNow`、`RunLoop`、worker=2 逐主机调用 `script.Service.RunCommand/RunInspection`、最长时间 10 分钟、汇总逐主机固定摘要与最近 50 条运行保留。
  - `handler.go`：`/schedules` CRUD、`/schedules/preview`、`/schedules/:id/state`、`/schedules/:id/run`、`/schedules/:id/runs`；额外脚本执行权限校验、稳定错误 key 映射与 metadata-only Audit/SafeMetadata。
  - 测试：cron/时区/DST/预览、创建/更新/启停校验与租户隔离、租约并发/过期接管/fencing/失租取消、ProcessDue 跳过错过点/幂等、RunLoop、run-now 成功/部分/失败/配置失败/busy、历史无原始输出、保留清理与删除清理、处理器权限矩阵与 Audit 归因。
- **接线**：迁移 `000058` 双副本与 `business-overlay.json`；`permission_routes.go` 新 5 权限与路由绑定；`request_limits.go`（CRUD 64 KiB/10s、preview 64 KiB/10s、run-now 64 KiB/11 分钟）；`remote_audit.go` metadata-only 路由；`module.go` 菜单（`/business/cmdb/schedule`、`clock` 图标）、权限/动作与中英文 seed；Ops overlay 组件白名单 `business/cmdb/schedule/CmdbScheduleList` 与前端注册表。
- **前端**：
  - `schedule/scheduleDsl.ts`：类型/规范化/客户端草稿校验/状态 tone 与脚本可执行权限判定；`api.ts` 显式超时（run-now 11 分钟+5 秒缓冲）。
  - `CmdbScheduleList.tsx`：治理汇总/指标/侧栏、关键词+启用状态+脚本类型筛选、标准操作条、列表（脚本/主机数/cron+时区/状态/下次触发/最近执行/错误 key）、立即执行/启停/编辑/删除/历史入口按权限显隐与并发保护。
  - `CmdbScheduleFormModal.tsx`：加载可执行脚本与主机、表单校验、主机多选≤20、参数表单复用 `CmdbScriptParamFields`（由运行弹窗提取共用）、cron 服务端预览 5 次触发、错误内联展示。
  - `CmdbScheduleRunsModal.tsx`：运行历史与逐主机元数据结果（复用巡检状态 tone/固定摘要展示，不展示原始输出）、加载/空/错误/重试状态。
  - 五语言模块 locale 与 fallback 同步；`cmdb/index.ts` 路由/菜单/权限；1440/390 无横向溢出与无原始 i18n key。
- **文档**：`BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` 新增 #21；`BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md` 新增定时任务错误 key；本设计/验收记录。

## 4. 验收结果

- **后端**：`go test -race -count=1 -p 1 -timeout 600s ./modules/business/cmdb/...` PASS（含 `schedule` cron/时区/DST/fencing/失租取消/并发 ProcessDue/超时取消/权限矩阵与真实 MySQL 测试）；`go build ./...` PASS；`golangci-lint run --new-from-rev=origin/main ./modules/business/cmdb/...` 0 issues。
- **完整切片**：`$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb` **17/17 steps PASS**（`ok:true`）：前端 type-check/lint/i18n audit（5 语言 6388 keys，0 missing/extra）/unit 90 文件 587 用例/build、后端 CGO `-race`、真实后端 Playwright CMDB smoke **24/24 passed (3.9m)**，新增定时任务中心 CRUD/预览/立即执行失败闭环与历史/启停/受限角色只读与 390 视口测试，归档 5 张截图；报告 `verify-slice-report.json`。
- **本地 Docker 隔离 Linux 验收**：`node .tmp/isolated-schedule-acceptance.mjs` **41/41 checks PASS**（`ISOLATED_SCHEDULE_ACCEPTANCE_OK`）：预览/校验、任务创建/更新/启停/列表/删除、真实容器 run-now 成功仅元数据历史（无 stdout/参数/主机地址）、参数模板 POSIX 单引号注入防护且无容器副作用、巡检 DSL 固定摘要、清理；脱敏摘要 `isolated-schedule-summary.json`。
- **独立只读评审**：首轮 `changes requested`（4 个 P2 + 6 个 P3，无 P0/P1）；修复 P2-1..P2-3 与 P3-1/P3-3/P3-4/P3-5/P3-6 后复审 `approved with documented P2 follow-up`（仅 P2-4 证据/verify 收口项待完成），最终绿色完整 verify 报告与证据已归档，见 `review.md`。
- **显式范围缺口**：定时任务表单主机候选加载首批 100 台（选择上限 20 台），超过 100 台的环境需通过 API 或后续分页搜索优化；Agent 管理、堡垒机录屏回放与 Windows WinRM 仍为后续独立阶段。
