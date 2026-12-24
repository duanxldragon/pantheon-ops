---
title: CMDB Phase 4 第二批（脚本市场与命令/巡检 DSL）设计与验收记录
doc_type: Assessment
layer: business/*
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
updated_at: 2026-12-21
---

# CMDB Phase 4 第二批：脚本市场与命令/巡检 DSL

## 1. 目标与边界

在既有 CMDB 单机命令、巡检、运维历史与安全底座上交付 Phase 4 第二批：租户级脚本市场（只读内置 + 租户自定义 CRUD）、声明式 `{{key}}` 参数校验与 POSIX 单引号安全渲染、命令脚本复用 `command.Service.Execute`、巡检 DSL 复用 `inspection.Service.RunCustom`（1–5 个有界检查经既有 `CommandProvider` 执行，只保存状态/固定摘要与既有巡检运行元数据）。不修改 `pantheon-base`，不改变系统域逻辑；仅同步 Ops overlay 白名单（菜单组件键）、迁移 manifest 与业务前端注册表。

后续定时任务中心、Agent 管理、堡垒机录屏回放与 Windows WinRM 仍为独立阶段；其中堡垒机回放需先明确终端内容持久化/加密/保留策略。

## 2. 阶段 0 审查与设计决策

- `command.Service.Execute` 已封装租户/DataScope 主机授权、凭据与 Host Key fail-closed、并发/超时/输出上限及 metadata-only 命令历史；`inspection.Service` 已有目标解析、`CommandProvider`、`Run` 历史表与计数/状态助手。脚本层仅做定义校验、模板渲染和执行委托，不复制远程访问/授权/历史逻辑。
- 模板占位符采用 `{{key}}`（避免与 shell `${VAR}` 冲突）；保存时校验所有占位符已声明、无孤立大括号/控制字符；运行时逐个参数按声明 type/required/default/pattern/min/max/options/maxLength 校验后统一 POSIX 单引号转义（`'` → `'\''`），渲染后命令 ≤8 KiB。
- 内置脚本 `tenant_id=0` 全局可见且不可变（`uptime`、`disk-usage`、`service-status`、`linux-readiness`）；租户脚本按 `tenant_id` 隔离，key 在可见范围内唯一；CRUD 返回稳定业务错误 key。
- 巡检 DSL 不新增表：新增 `inspection.Service.RunCustom` 复用 `biz_cmdb_host_inspection_run`，每项检查经 `CommandProvider.Run` 执行，仅保存 `status` 与固定摘要（`exit N` / `exit N (expected M)` / `exit N, expected output not found` 等），profile 为 `dsl:<key>`；原始输出/渲染命令/参数值不落库，非 Linux 主机沿用 `unsupportedOS` 拒绝。
- 权限新增 `business:cmdb:script:view/create/update/delete`；执行路由复用 `business:cmdb:host:command-exec` / `business:cmdb:host:inspect`，处理器同时强制 `script:view` 与对应执行权限；租户自定义巡检 DSL 可声明任意检查命令，因此额外要求 `host:command-exec`（内置只读巡检仅需 `script:view + host:inspect`）；CRUD 路由 requestlimits 64 KiB/10 秒，命令脚本 64 KiB/`CommandMaxDuration+5s`，巡检脚本 64 KiB/3 分钟；所有脚本路由注册 metadata-only Audit 并写 SafeMetadata 归因。
- 迁移 `000057_cmdb_script_marketplace` 双副本与 overlay `businessMigrations` 同步；`is_builtin` 显式区分只读内置脚本与 compat 平台管理员自定义脚本（`tenant_id=0,is_builtin=false`）；不保存原始命令输出/参数运行值/凭据。

## 3. 实现摘要

- **后端 `cmdb/script`**：`model.go`/`dto.go`/`dsl.go`/`service.go`/`handler.go` 及单测；解析与校验参数/检查 schema（模板引用参数需 required 或默认值、枚举选项受 maxLength 约束、规范化定义 ≤48 KiB、更新禁止修改 key/kind、重复键 MySQL 1062 映射 keyExists）、渲染模板、内置脚本幂等 seed、租户 CRUD/隔离、命令脚本委托 `command.Service.Execute`、巡检脚本渲染检查并委托 `inspection.Service.RunCustom`；脚本执行处理器在路由权限之外显式要求 `script:view` 与执行权限，租户自定义巡检 DSL 额外要求 `host:command-exec`（内置只读巡检仅需 `inspect`）。
- **后端 `cmdb/inspection`**：`dto.go` 新增 `CustomCheckSpec`/`CustomInspectionRequest`，`custom.go` 实现 `RunCustom`（有界校验、逐项 provider 执行、固定摘要映射、截断/失败/超时 fail-closed、复用既有 run 持久化；检查事件操作使用 `inspection.execute` 保持审计分类）与单测。
- **接线**：`remote_access.go` 构造/迁移并注册 script handler；`permission_routes.go` 增加脚本权限及执行复用；`request_limits.go`、`remote_audit.go` 补齐限流/Audit；`module.go` 新增菜单/权限/页/五语言种子及内置脚本 seed；`business-overlay.json` 同步迁移与 Ops overlay 组件白名单。
- **前端脚本市场**：`cmdb/script/{scriptDsl.ts,api.ts,CmdbScriptList.tsx,CmdbScriptFormModal.tsx,index.ts}`；治理汇总/抽屉、搜索与类型/状态筛选、内置只读（隐藏编辑/删除）、租户 CRUD、参数与检查项声明编辑器、客户端校验、API 显式超时（命令 70 秒、巡检 160 秒）与稳定错误展示；五语言模块 locale/fallback 与后端 i18n seed 同步。
- **主机工作台**：`CmdbHostWorkbench` 新增按 `script:view` + `command-exec`/`inspect` 显示的“执行脚本”入口；`CmdbScriptRunModal` 分组加载启用脚本（无 `command-exec` 时仅展示内置巡检脚本）、按参数定义渲染控件并做字段校验、运行期间禁用脚本选择与参数控件并中止在途请求防止结果错配、内联展示运行态/请求错误、命令临时 stdout/stderr（复用共享 `CmdbCommandOutput`）与巡检结果表（复用 `CmdbInspectionRunDetails`），`skipErrorMessage` 由弹窗内联错误承载，关闭后刷新历史；列表搜索使用请求序号避免旧响应覆盖。
- **测试**：后端 DSL/服务/处理器/巡检 custom/远程权限核验/脚本路由 Audit 回归测试、权限路由/动作/limits/Audit/seed 测试；前端 `scriptDsl`/`scriptApi` 单测；真实后端 Playwright smoke 扩展（脚本市场只读/受限角色只读/CRUD/搜索/参数与检查编辑器/工作台脚本失败闭环与历史刷新/1440 与 390 截图/控制台无错误断言）。
- **文档**：中英文 CMDB 设计新增 #20 并更新延期列表；中英文错误语义附录新增全部脚本与巡检 custom key；本设计/验收记录。

## 4. 验收结果

- **后端**：`go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...` PASS（含 `script`/`inspection` 新增测试与真实 MySQL）；`go build ./...` PASS；`golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...` 0 issues（补齐参数类型常量与 `script.Request`/`Response` 命名）。
- **切片验证**：`$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb` **17/17 steps PASS**：静态/边界/overlay/UI contract/GORM、前端 type-check/lint/i18n audit（5 语言 6290 keys，0 missing/extra）/unit **88 文件 580 用例**/build、后端 `cmdb/...` CGO `-race`、真实后端 Playwright CMDB smoke **22/22 passed (2.4m)**（含脚本市场页只读/390、CRUD/搜索/参数与检查编辑器、受限角色只读、工作台脚本运行失败闭环与历史刷新，均断言控制台无错误；截图归档 `ui/` 6 张）。
- **本地 Docker 隔离 Linux 脚本/巡检 DSL 验收**：`node .tmp/isolated-script-acceptance.mjs` **36/36 checks PASS**（`ISOLATED_SCRIPT_ACCEPTANCE_OK`）：内置脚本 seed/只读、参数/模板/检查/超时校验、租户命令脚本 CRUD/版本、POSIX 单引号防注入（分号/引号/`$(...)` 字面输出且容器无副作用文件）、禁用/类型不匹配/缺参/未知参数/类型/范围拒绝、内置命令 `uptime` 真机执行、巡检 DSL 2 项检查（固定摘要、无原始输出/命令）、内置巡检 4 项、巡检详情与历史仅固定摘要、命令历史仅元数据、脚本列表过滤与资源/容器清理；脱敏摘要见 `isolated-script-summary.json`。
- **独立只读评审**：见 `review.md`（结论与 machine-readable block）。
