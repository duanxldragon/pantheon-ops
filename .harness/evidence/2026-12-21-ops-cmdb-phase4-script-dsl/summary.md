# 2026-12-21-ops-cmdb-phase4-script-dsl 收口总结

## 范围与边界

交付 CMDB Phase 4 第二批：脚本市场与命令/巡检 DSL。新增租户/内置脚本 CRUD、`{{key}}` 参数校验与 POSIX 单引号安全渲染、命令脚本复用既有 `command.Service.Execute`、巡检 DSL 复用 `inspection.Service.RunCustom`（1–5 个有界检查经既有 `CommandProvider` 执行，只保存状态/固定摘要与既有巡检运行元数据）。未修改 `pantheon-base`、`foundation-release.lock.json` 或系统域实现；未提交两份未跟踪用户任务书。后续定时任务中心、Agent 管理、堡垒机录屏回放（需先明确终端内容持久化/加密/保留策略）与 Windows WinRM 仍为独立阶段，不在本切片范围。

说明：为满足菜单契约，追加了 Ops business overlay 白名单文件 `backend/modules/system/iam/menu/business_overlay_component_registry.go` 的一个业务组件键（`business/cmdb/script/CmdbScriptList`）；该文件是 Ops overlay 扩展点，不属于共享系统域逻辑，亦未修改 `pantheon-base`。

## 实现摘要

- **后端 `cmdb/script`**：新增 `model.go`/`dto.go`/`dsl.go`/`service.go`/`handler.go` 与单测。`ValidateDefinition` 校验 key/name/description/kind/status/timeout、参数最多 20 个（string/number/boolean/enum、required/default/pattern/min/max/options/maxLength）、命令模板 ≤8 KiB/占位符仅允许已声明且被引用参数需 `required` 或有非空 `default` 的 `{{key}}`、巡检 1–5 个检查（唯一 ID、命令 ≤2 KiB、expectExitCode 0–255、expectContains ≤256、warnOnly）；规范化定义（含参数/检查 JSON 与 body）≤48 KiB 以匹配 64 KiB 请求预算；枚举选项受参数 `maxLength` 约束；更新拒绝修改既有脚本 key/kind；重复键 MySQL 1062 映射 `keyExists`。`RenderTemplate` 校验运行参数（未声明/缺失必填/类型/范围/枚举/正则）并按 POSIX 单引号转义后替换，渲染命令 ≤8 KiB；命令脚本委托 `command.Service.Execute`，巡检脚本渲染检查命令并委托 `inspection.Service.RunCustom`。`Script` 表通过 `is_builtin` 显式区分只读内置脚本（`tenant_id=0,is_builtin=true`）与 compat 单租户平台自定义脚本（`tenant_id=0,is_builtin=false`），避免兼容模式管理员无法 CRUD 或误改内置脚本；多租户普通租户仍按 `tenant_id` 隔离。
- **执行权限与审计修正**：脚本执行处理器额外要求 `script:view` 与对应执行权限（`remote.AllowsPermission` 通过已注册权限路由 + Casbin 策略核验，匹配路由中间件与 UI）；租户自定义巡检脚本可声明任意命令，额外要求 `host:command-exec`（内置只读巡检仅需 `script:view + host:inspect`），前端运行弹窗同步隐藏无权限的租户巡检脚本；`RunCustom` 检查事件使用 `inspection.execute`，避免被归一化为 `command.execute`。
- **后端 `cmdb/inspection`**：`dto.go` 新增 `CustomCheckSpec`/`CustomInspectionRequest`，`custom.go` 实现 `RunCustom`（profile ≤64 / 1–5 检查 / timeout 1–60 / 非 Linux 拒绝 / 逐项 provider 超时与截断 fail-closed / 固定摘要映射 `exit N`、`exit N (expected M)`、`exit N, expected output matched/not found`），复用既有 `Run` 历史与计数/状态助手；原始输出、渲染命令与参数值不落库。单测覆盖摘要/计数/无原始输出持久化/异常请求/provider 超时与截断/Windows 拒绝。
- **迁移与接线**：迁移 `000057_cmdb_script_marketplace` 创建 `biz_cmdb_script`（含 `is_builtin` 列）并同步 `backend/pkg/database/migrations` 与 `business-overlay.json businessMigrations`；`remote_access.go` 构造/Migrate/注册 script handler；`permission_routes.go` 新增 `script:view/create/update/delete` 并将脚本执行路由绑定到既有 `host:command-exec`/`host:inspect`；`request_limits.go` 注册 CRUD 64 KiB/10s、命令 64 KiB/`CommandMaxDuration+5s`、巡检 64 KiB/3min；`remote_audit.go` 注册 metadata-only Audit，处理器写 SafeMetadata；`module.go` 新增脚本菜单/权限/页/i18n zh-CN/en-US seed 与 `SeedBuiltins`（含旧行 `is_builtin` 回填与缺列保护），菜单 seed 先于脚本 seed 执行以防局部失败阻断菜单。
- **前端脚本市场**：新增 `cmdb/script/{scriptDsl.ts,api.ts,index.ts,CmdbScriptList.tsx,CmdbScriptFormModal.tsx}`；`scriptDsl.ts` 提供类型/归一化/占位符/载荷与运行参数校验/默认值与运行参数收集；列表页支持治理汇总/抽屉、关键词+类型+状态搜索、标准新增操作条、表格内置只读隐藏写操作、租户按权限 CRUD；表单弹窗支持新增/编辑（编辑锁定 key/kind）、命令模板/状态/超时、参数定义与检查项编辑器及客户端校验；API 显式设置命令 70s/巡检 160s 超时与 `skipErrorMessage`。
- **前端主机工作台**：`CmdbHostWorkbench` 仅在拥有 `script:view` 且具备 `command-exec`/`inspect` 时显示“执行脚本”；`CmdbScriptRunModal` 按权限分组加载启用脚本（无 `command-exec` 时仅展示内置巡检脚本）、按参数 schema 生成控件并做字段级校验、运行期间禁用脚本选择与参数控件并中止在途请求防止结果错配、内联展示错误与运行态；命令结果复用共享 `CmdbCommandOutput`、巡检结果复用共享 `CmdbInspectionRunDetails`（同时重构既有命令/巡检弹窗复用之）；关闭后刷新运维历史。列表搜索使用请求序号防止旧响应覆盖新结果。
- **i18n/文档**：五语言模块 locale JSON 与 `frontend/src/i18n/resources/business/*.ts` fallback 同步新增脚本/错误/权限/检查项 key；后端 zh-CN/en-US seed 同步；中英文 CMDB 设计新增 #20 并更新延期列表（含 `is_builtin`/compat 语义）；中英文错误语义附录新增脚本与 `inspection.invalidCustom` key；新增 `docs/reviews/cmdb/CMDB-PHASE4-SCRIPT-DSL-DESIGN.md`。

## 验证证据

- **完整切片**：`$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb` **17/17 steps PASS**：静态/边界/overlay/UI contract/GORM、前端 type-check/lint/i18n audit（5 语言 6290 keys，0 missing/extra）/unit **88 文件 580 用例**/build、后端 `cmdb/...` CGO `-race`、真实后端 Playwright CMDB smoke **22/22 passed (2.4m)**。新增 smoke 覆盖脚本市场页只读与 390 视口、脚本 CRUD/搜索/参数与检查项编辑器、受限角色只读页面与工作台按钮隐藏、工作台执行脚本失败闭环与历史刷新，均断言控制台无错误，归档 6 张截图至 `ui/`（`cmdb-script-marketplace*.png`、`cmdb-host-script-run*.png`）。报告归档 `verify-slice-report.json`。
- **后端定向与构建**：`go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...` PASS；`go build ./...` PASS；`golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...` 0 issues。
- **本地 Docker 隔离 Linux 真实验收**：`node .tmp/isolated-script-acceptance.mjs` **36/36 checks PASS**（`ISOLATED_SCRIPT_ACCEPTANCE_OK`）：内置脚本 seed/只读、模板/参数/检查/超时校验、命令脚本 CRUD/版本、真实 `uptime` 执行、POSIX 单引号防注入（分号/引号/`$(...)` 字面输出且容器无 `/tmp/cmdb-script-pwn*` 副作用）、缺失/未知/错类型/超范围参数、禁用与类型不匹配拒绝、巡检 DSL 2 项检查固定摘要且无原始输出/命令落库、内置巡检 4 项、详情与历史仅元数据、脚本列表过滤、资源与容器清理。脱敏摘要归档 `isolated-script-summary.json`，脚本与 Dockerfile 归档。
- **静态/收口门禁**：harness task packet / evidence / review / render-task-index --check、docs-frontmatter、business-overlay、shared-drift、inheritance-contract、method-consumption、boundaries、business-boundaries、harness-permission-contract、business-ui-contract、structure、ui-quality-gate、gorm-sql-literal、encoding 及 overlay 报告哈希核对见 `commands.json`。
- **独立只读评审**：两轮独立只读评审（首轮 4 个 P2 + 9 个 P3、无 P0/P1：权限/审计分类/结果归属/证据真实性/校验边角/重复键/搜索竞态/key-kind 不可变等；修复后复审 `approved with documented P2 follow-up`，收口补齐 F-04/F-12 后最终 `approved`，F-13 为已记录 P3），见 `review.md`。
- **CI 稳定性修复**：PR CI 暴露 `modules/business/shared/remoteaccess` 既有超时分类竞态（连接 deadline 与 context timer 同一时刻触发时 `EOF`/`ssh.ExitMissingError` 可能早于 `ctx.Err()` 更新而误判为 `connectionFailed`）；修复 `classifyContextError` 检查已过期 deadline，并让 command/sftp 错误路径分类 cause 后 `go test -race -count=10 ./modules/business/shared/remoteaccess` 10/10 全绿、golangci-lint 0 issues。
- **已知缺口与后续**：F-13（P3，前端 `Number()` 对十六进制/二进制数字默认值的宽松解析与后端一致后的后续优化）；定时任务中心（Stage 3）、Agent 管理（Stage 4）、堡垒机录屏回放（Stage 5，需先明确终端内容持久化/加密/保留策略）与 Windows WinRM（Stage 6，需 Windows 靶机与依赖确认）为后续独立阶段；本地 Docker 隔离 Linux 验收使用专用容器镜像，不替代后续阶段生产网络或 Windows 真机验收；初始本地开发库已应用旧版 `000057` 而无 `is_builtin` 列时，启动 seed 通过缺列保护/回填修复（干净环境迁移 SQL 自带该列），旧版本地库已有同名非内置脚本冲突的窄边缘邻域已记录。

## 已知缺口与后续

- 定时任务中心（Stage 3）、Agent 管理（Stage 4）、堡垒机录屏回放（Stage 5，需先明确终端内容持久化/加密/保留策略）与 Windows WinRM（Stage 6，需 Windows 靶机与依赖确认）为后续独立阶段。
- 本地 Docker 隔离 Linux 验收使用专用容器镜像，不替代后续阶段生产网络或 Windows 真机验收。
- 初始本地开发库已应用旧版 `000057` 而无 `is_builtin` 列时，启动 seed 通过缺列保护/回填修复；干净环境迁移 SQL 自带该列。该兼容说明已记录于设计与本文。
