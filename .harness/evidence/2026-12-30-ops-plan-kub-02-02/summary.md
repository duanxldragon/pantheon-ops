# KUB-02-02 停用与重启保护收口总结

## 交付内容

- **启停计划明细（后端只读、零每请求 DB 开销）**：新增 `backend/modules/business/modulegovernance/plan_entries.go` 与纯函数 `BuildModulePlanEntries(modules, rawRuntime)` + `Service.BuildPlanEntries`，并在 `/diagnostics`（`DiagnosticsResponse`）新增 `planEntries` 字段（原 `Plan`/`Modules`/`BackgroundTasks` 字段与权限码 `permDiagnose` 不变，向后兼容）。每行给出：
  - `dependents`：当前期望启用且引用本模块的模块（含必需与可选引用方，去重排序）。
  - `runningTasks` 与 `inFlightTaskCount`：来自 Lifecycle 快照的真实在途运行后台任务名与计数。
  - `entryMounted`：基于 `s.runtime.States` **原始进程运行时状态**判断入口是否已在本进程挂载，不受展示用 `restart_required` 覆盖影响（详见评审闭环）。
  - `blockReasons`：结构化阻断/待处理原因码（`required_by:{mod}`、`restart_required_to_unmount`、`in_flight_tasks:{n}`、`non_disableable_internal`、`restart_required_to_mount`；已安全卸载且无在途作业时为空数组 `[]`）。
  - `safeStopReady`：当前无在途后台作业、可由安全停止流程停止。
- **服务端写保护纵深防御**：新增 `modulegovernance/write_guard.go` 的 `DisabledModuleWriteGuard` Gin 中间件，组合根（`opsinit`）在 `initGovernancePlan` 之后挂载，对 `plan.DisabledModules` 对应 API 前缀（含 K8s `/api/v1/install` 与 Applications 的 `/business/service`、`/business/applications` 兼容别名）拒绝非安全方法写入，返回业务码 **403** `business.module_governance.module_disabled` 并 `c.Abort()` 阻止 handler 执行；只读 GET/HEAD/OPTIONS 放行，且内置豁免 `/api/v1/business/module-governance` 管理前缀（管理员随时可重新启用），不写库、无每请求 DB 查询。
- **保留既有启停合同**：维持“保存期望状态后 runtime 为 `restart_required`、重启后安全卸载入口与后台任务”的既有产品语义与页面 `restartNotice` 提示不变；`lifecycle.Stop` 超时停止/回滚机制未改动。
- **前端启停计划页签**：模块治理页在 `canDiagnose`（`business:module-governance:diagnose:view`）下新增 `启停计划` TabPane（与 `模块诊断` 一样使用独立三元表达式，避开 Arco Tabs 不支持 Fragment 子节点包裹的坑），复用 `TablePanel` 六态与独立 `planError`（诊断计划拉取失败只在计划表内显示重试，不影响模块管理/集成列表）；展示模块、入口状态（已挂载/已卸载）、引用方模块、在途作业（数量及名称摘要）、阻断原因和安全停止就绪标记。补齐五语言 JSON（13 个新 key）→ 确定性 `business/*.ts` → 官方快照导出器 `--check` 通过。

## 验证结果

- 后端单元与集成测试：`modulegovernance` 与 `opsinit` 两个包全量 `go test -race` 通过（分别 6.93s / 7.32s），覆盖计划项依赖引用/在途计数/阻断原因、空切片 JSON 非 null、写守卫对 POST/PUT/DELETE 拦截与 GET/治理路由/相似前缀放行、前缀别名/去重/排序，以及评审指出的 P1 场景回归测试（启动禁用后未重启重新启用时 `entryMounted=false` 且含 `restart_required_to_mount`）。`golangci-lint --new-from-rev=origin/main` 0 issues。
- `npm run verify:slice -- --infra local`（独立临时库 `pantheon_ops_kub0202_slice` + 本机 Redis，`GOFLAGS=-p=1`）：修复 Tab 渲染后 **18/18 步全部通过**（含全部静态门禁、前端 type-check/lint/audit:i18n/unit/build、Go `-race` 与隔离真实后端 `test:smoke:business:module-governance` 2/2 用例）。随后仅改后端 `plan_entries` 原始运行时状态读取逻辑，已由上述包级 `-race`、E2E 重启实测与 lint 覆盖复测。
- `test:scripts` 322/322 PASS；`check:shared-drift` OK（0 非法漂移）；快照 `--check` 通过；`check:task-packet` 0 error。
- 端到端真实后端**两轮重启**与浏览器验证（`ui-evidence.json`，`ok=true`，全部 11 项检查 true）：
  - 运行 1：`/diagnostics` 返回非空 `planEntries`（`cmdb` 行显示 `business.deploy` 依赖引用与 `required_by:business.deploy`）；受限角色访问 `/diagnostics` 与启停 `PUT` 均返回 403。
  - 管理员停用 `business.filedist`（返回 `desiredState=disabled`、`runtimeState=restart_required`、`restartRequired=true`，符合重启生效合同）后终止进程并重启同一后端二进制到运行 2。
  - 运行 2 中：`planEntries` 对 `filedist` 给出 `entryMounted=false`、`blockReasons=[]`、`safeStopReady=true`；`backgroundTasks` 中 **无 `filedist` 运行中任务**（重启未重新调度其后台循环）；对 `POST /business/filedist/files` 的写入请求返回 **HTTP 404**（入口未挂载，新写入被拒，无新增数据）。
  - **权限缺失仍拒绝**：无权限受限角色在重启后尝试 `PUT` 重新启用 `filedist` 仍返回 403，DB `biz_ops_module_state` 中该模块仍为 `disabled`；受限访问 K8s 集群接口仍 403。
  - 浏览器打开新 `启停计划` 页签（1440 Light、390 Dark、390 Light 共 3 张截图）：表格清晰显示 `business.filedist` 行为 `入口已卸载` 且其它启用模块展示真实后台运行任务，全部 `overflow=0`、无原始 i18n key 外露。
