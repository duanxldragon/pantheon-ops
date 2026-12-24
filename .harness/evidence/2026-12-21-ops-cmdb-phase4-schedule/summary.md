# 2026-12-21-ops-cmdb-phase4-schedule 收口总结

## 范围与边界

交付 CMDB Phase 4 第三批：定时任务中心。新增租户级定时任务（Job/Run/Lease 三表）与 `cmdb/schedule` 包：5 段最小 cron + 显式 IANA 时区校验与未来 5 次预览、租户任务 CRUD（1–20 台显式主机、脚本/参数快照、启停、`next_fire_at` 游标）、MySQL 租约跨实例 single-flight（条件领取、续租、fencing、失租取消、遗留 running 收敛）、后台 tick 循环与手动 run-now；逐主机复用既有脚本市场服务（命令脚本委托 `command.Service.Execute`、巡检脚本委托 `inspection.Service.RunCustom`）并仅保存元数据与固定摘要。未修改 `pantheon-base`、`foundation-release.lock.json` 或共享系统域逻辑；未提交两份未跟踪用户任务书。

说明：为满足菜单契约，追加了 Ops business overlay 白名单文件 `backend/modules/system/iam/menu/business_overlay_component_registry.go` 的一个业务组件键（`business/cmdb/schedule/CmdbScheduleList`）；该文件是 Ops overlay 扩展点，不属于共享系统域逻辑，亦未修改 `pantheon-base`。

## 实现摘要

- **后端 `cmdb/schedule`**：
  - `cron.go`：5 段最小语法（`*`、`*/n`、`a`、`a-b`、`a,b,c`、`a-b/n`；拒绝秒段、宏、`L/W/#`、别名月份、`a/n`、带符号数字，规范化表达式 ≤128 字节）；显式 IANA 时区（空值默认 UTC、拒绝 `Local`）；DOM/DOW 同时受限按 OR，任一字段以 `*` 开头（含 `*/1`）按标准 cron AND；DST 不存在时间跳过、重复时间只触发一次；`Next`/未来 5 次预览服务端计算。
  - `service.go`：租户 CRUD、名称租户内唯一/描述/主机/参数（前置 16 KiB 上限 + 脚本 schema 校验）/脚本/启用状态验证、脚本快照（id/key/name/kind/builtin）、未变更 cron/时区/启停时保留 `next_fire_at` 游标、启用重算、`script.ValidateParameterValues` 导出 helper 保存前校验（执行时仍重新校验）；`Delete` 清理租约与运行历史；`ListRuns` 元数据历史（默认 20、最大 100）。
  - `worker.go`：MySQL 租约条件更新原子领取 + `lease_version` 单调 fencing + 周期续租 + 失租取消执行 ctx + 遗留 `running` 收敛为 `failed/leaseLost`（同步耗时与 Job last_run 摘要）；`ProcessDue` 每任务重读时钟、批次 50、`skip` 合并错过点、`(job_id, fire_instance)` 唯一键幂等；`RunNow` 同租约路径、租约占用返回 `business.cmdb.schedule.busy`；单次运行 10 分钟上限、worker=2 逐主机执行；`finalizeRun` 以 `FOR UPDATE` 锁租约行原子校验 holder+version 后写 Run/Job 摘要，过期租约陈旧执行者不可覆盖接管结果；每任务保留最近 50 条运行。
  - `handler.go`：`/schedules` GET/POST、`/schedules/preview` POST、`/schedules/:id` GET/PUT/DELETE、`/schedules/:id/state` PATCH、`/schedules/:id/run` POST、`/schedules/:id/runs` GET；Create/Update 先检查 `script:view` 后查询脚本，并按脚本类型额外校验执行权限（命令脚本 `host:command-exec`；巡检脚本 `host:inspect`，租户自定义巡检 DSL 额外要求 `host:command-exec`）；停用仅需 `schedule:update`；错误 key 稳定映射；metadata-only Audit + SafeMetadata。
  - 测试：`cron_test.go`、`service_test.go`、`handler_test.go` 覆盖语法/时区/DST/预览、校验与租户隔离、租约 claim/renew/expire/fencing/失租取消、并发 ProcessDue single-flight、跳过错过点与幂等、run-now 成功/部分/失败/配置失败/busy/超时/取消、陈旧 finalize fencing、历史无原始输出、孤儿收敛、保留 50 条、删除清理、处理器权限矩阵与 Audit 归因。
- **迁移与接线**：`000058_cmdb_schedule_center` 双副本创建 `biz_cmdb_schedule_job/run/lease`，同步 `business-overlay.json businessMigrations`；`remote_access.go` 构造/Migrate/注册 schedule handler 并启动 60 秒 tick 循环与 shutdown hook；`permission_routes.go` 新增 `schedule:view/create/update/delete/run` 及路由绑定；`request_limits.go` 注册 CRUD/preview/state 64 KiB/10s、GET 10s、run-now 64 KiB/11 分钟；`remote_audit.go` 全部 schedule 路由 metadata-only Audit；`module.go` 新增菜单 `/business/cmdb/schedule`（`clock` 图标）/动作权限/中英文 seed；Ops overlay 组件键与前端注册表同步。
- **前端**：
  - `schedule/{scheduleDsl.ts,api.ts,index.ts}`：类型/规范化/草稿校验/状态 tone/脚本可执行权限判定/过期参数键过滤；API 显式超时（preview 10s、run-now 11 分钟+5 秒缓冲）。
  - `CmdbScheduleList.tsx`：治理汇总/指标/侧栏、关键词+启用状态+脚本类型筛选、标准操作条、表格（任务/脚本/主机数/cron+时区/状态/下次触发/最近执行/错误 key）、立即执行/启停/历史/编辑/删除按权限显隐并防止重复提交与结果错配。
  - `CmdbScheduleFormModal.tsx`：加载可执行脚本与主机候选（前 100 台，选择上限 20）、表单校验、cron/时区变更中止并使旧预览失效、关闭/重开重置预览加载态、参数编辑器复用共享 `CmdbScriptParamFields`（由运行弹窗提取共用）、服务端预览未来 5 次触发、过期参数快照过滤。
  - `CmdbScheduleRunsModal.tsx`：元数据-only 运行历史与逐主机结果（复用巡检状态 tone/固定摘要展示，不展示原始输出）、加载/空/错误/重试状态。
  - 五语言模块 locale（+100 keys）与 `frontend/src/i18n/resources/business/*.ts` fallback 同步；`cmdb/index.ts` 路由/菜单/权限；1440/390 无横向溢出、无原始 i18n key。
- **文档**：`BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` 新增 #21 并更新延期列表；`BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md` 新增定时任务错误 key；新增 `docs/reviews/cmdb/CMDB-PHASE4-SCHEDULE-CENTER-DESIGN.md`。

## 验证证据

- **完整切片**：`$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-schedule.json` **17/17 steps PASS**（`ok:true`）：静态/边界/overlay/UI contract/GORM；前端 type-check/lint/i18n audit（5 语言 **6388 keys，0 missing/extra**）/unit **90 文件 587 用例**/build；后端 `cmdb/...` CGO `-race`；后端 build-server；真实后端 Playwright CMDB smoke **24/24 passed (3.9m)**（新增定时任务中心 CRUD/服务端预览/立即执行失败闭环与历史/启停/390 截图，以及受限角色只读隐藏写操作，均断言控制台无错误；归档 5 张截图）。报告归档 `verify-slice-report.json`，`commands.json` 记录完整。
- **后端定向与构建**：`go test -race -count=1 -p 1 -timeout 600s ./modules/business/cmdb/...`（含 schedule/租约/并发/超时取消/fencing 测试）PASS；`go build ./...` PASS；`golangci-lint run --new-from-rev=origin/main ./modules/business/cmdb/...` 0 issues。
- **本地 Docker 隔离 Linux 真实验收**：`node .tmp/isolated-schedule-acceptance.mjs` **41/41 checks PASS**（`ISOLATED_SCHEDULE_ACCEPTANCE_OK`）：cron 预览/非法 cron/时区、任务创建校验/重复名/多主机上限、脚本快照与 next_fire_at、更新 cron/时区、停用/启用游标、真实容器 run-now 成功仅元数据历史/无原始输出/无主机地址、主机运维历史无输出、参数模板 POSIX 单引号注入防护且容器无副作用、参数类型/超长拒绝、巡检 DSL 元数据（4 项检查/overall warn）无 checks 原始摘要、列表租户过滤、删除清理租约/历史/不存在返回 404、资源与容器清理；脱敏摘要归档 `isolated-schedule-summary.json`，脚本归档 `isolated-schedule-acceptance.mjs`。
- **独立只读评审**：两轮独立只读评审（首轮 `changes requested`：无 P0/P1，4 个 P2（cron 128 字节长度未强制、finalizeRun 租约 fencing 非原子、预览弹窗关闭/字段变更竞态、证据/verify 待刷新）与 6 个 P3；实现者修复全部 P2 与可处理 P3 后复审 `approved with documented P2 follow-up`，仅保留 P2-4 收口记录项与已记录 P3 限制，收口后见 `review.md`）。
- **静态/收口门禁**：harness intake/task packet/evidence/review/task index、docs-frontmatter、business-overlay、shared-drift、inheritance-contract、method-consumption、boundaries、business-boundaries、harness-permission-contract、business-ui-contract、structure、ui-quality-gate、gorm-sql-literal、encoding、generated-modules 与 menu-contract 全部通过；overlay 报告刷新后 ownedFiles 哈希核对 0 missing/mismatch。详见 `commands.json`。

## 已知缺口与后续

- 定时任务表单主机候选加载首批 100 台（选择上限 20 台），超过 100 台的环境需通过 API 或后续服务端分页/搜索优化（显式记录 P3 限制）。
- RunNow 在极端“租约失效但守卫尚未观察到失租”竞态下，数据库/历史保持接管后的失败事实，内存返回体仅保留 `failed/leaseLost` 状态而可能带有本地计算的计数/逐主机结果（不影响持久化事实，记录为 P3 可接受后续优化）。
- Agent 管理（Stage 4）、堡垒机录屏回放（Stage 5，需先明确终端内容持久化/加密/保留策略）与 Windows WinRM（Stage 6，需 Windows 靶机与依赖确认）为后续独立阶段。
- 本地 Docker 隔离 Linux 验收使用专用容器镜像，不替代后续阶段生产网络或 Windows 真机验收。
