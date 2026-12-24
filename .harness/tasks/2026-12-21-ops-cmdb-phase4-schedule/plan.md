# 2026-12-21-ops-cmdb-phase4-schedule 执行计划

## 目标

交付 CMDB Phase 4 第三批：定时任务中心。允许租户按 cron 表达式在显式主机集合上定时执行脚本市场中的命令/巡检脚本，并提供手动立即执行、启停、跨实例 single-flight、运行历史与逐主机固定摘要。

## 阶段 0 审查结论

- 现有 `cmdb/script.Service` 已封装脚本可见性/状态检查、DSL 参数校验与安全渲染、命令脚本 `command.Service.Execute` 与巡检脚本 `inspection.Service.RunCustom`；定时任务仅保存配置元数据并委托执行，不复制远程访问或渲染逻辑。
- 现有 `batch` 提供 1–20 台唯一主机、worker=2、逐主机错误隔离的编排形状；定时任务复用相同边界但通过脚本服务执行，单次运行有总时长上限（10 分钟）并在关机/取消时终止。
- 平台 `SCHEDULER_CENTER_DESIGN.md` 属 `platform` 域且未实现（Base 所有）；本任务只在 Ops `business/cmdb/schedule` 实现 CMDB 业务定时任务，不修改 Base，不引入 cron 依赖（5 段最小 cron 子集 + Go 标准库 `time/tzdata`）。
- 新表需迁移 000058（双副本 + overlay manifest）；新增权限/菜单/组件白名单/i18n/requestlimits/metadata-only Audit；`InitCmdbRemoteAccess` 启动后台 tick 循环并通过 Base shutdown hook 优雅停止。

## 垂直切片

1. **后端 `cmdb/schedule`**：`model.go`（Job/Run/Lease 三表）、`cron.go`（5 段解析/时区/Next/5 次预览）、`dto.go`、`service.go`（租户 CRUD、脚本/主机/参数校验、启停与 next_fire_at、租约 claim/renew/release/fencing、run-now、ProcessDue、逐主机执行与运行历史/保留 50 条）、`worker.go`（tick 循环）、`handler.go`（REST 路由、额外脚本执行权限校验、错误映射）及单测。
2. **跨包辅助**：`script/dsl.go` 导出无渲染参数校验 helper 供定时任务保存前校验；`script` 包执行接口复用。
3. **接线**：迁移 `000058_cmdb_schedule_center` 双副本 + `business-overlay.json`；`permission_routes.go` 新权限绑定、`request_limits.go` 64KiB/10s 与 run-now 超时、`remote_audit.go` metadata-only Audit、`module.go` 菜单/权限/seed/五语言、`business_overlay_component_registry.go` 与 `businessOverlayComponentRegistry.ts` 组件键。
4. **前端**：`cmdb/schedule/{api.ts,scheduleDsl.ts,CmdbScheduleList.tsx,CmdbScheduleFormModal.tsx,CmdbScheduleRunsModal.tsx,index.ts}` + 可能提取共享参数控件；路由/菜单/权限与五语言 locale/fallback；cron 预览、运行历史/逐主机结果、权限隐藏、1440/390。
5. **测试/验收**：cron/服务/租约/并发/处理器/路由/limits/Audit/seed 后端测试；前端 `scheduleDsl`/`scheduleApi` 单测；真实后端 smoke 扩展（定时任务 CRUD/预览/启停/立即执行失败闭环/历史/受限角色只读/390/console error）；本地 Docker 隔离 Linux 定时任务真实执行验收；文档/证据/独立只读评审/PR/CI 收口。

## 安全与边界

- 任务配置（名称、描述、脚本 ID/key/kind/builtin 快照、主机 ID、参数值、cron/时区）为租户功能必要配置；参数值仅在任务配置与执行内存使用，不写入运行历史/日志/Audit；运行历史仅元数据与固定状态。
- 所有执行经 `script.Service.RunCommand/RunInspection` → 既有单机命令/巡检服务（租户/Host Key/凭据/并发/超时/输出上限 fail-closed）；跨租户任务/主机/脚本 fail-closed；后台执行使用任务所属租户上下文。
- 5 段 cron 最小子集与显式 IANA 时区，服务端计算/预览；无新依赖。
- MySQL 租约采用条件更新原子领取 + 单调递增 `lease_version` fencing + 后台续租；失租取消执行且不覆盖新持有者；单任务禁止并发；自动触发按 `(job_id, fire_instance)` 唯一去重；错过触发按 skip 合并推进；每次触发（含失败/取消）都落运行记录。
- metadata-only Audit 覆盖所有 schedule 路由，处理器不读取/写入 body 到 Audit；不修改 pantheon-base；不提交未跟踪用户任务书。

## 验证命令

- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd backend && go build ./... && golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npm run lint && npx vitest run tests/unit/business/cmdb && npm run build`
- `$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-schedule.json`
- 本地 Docker 隔离 Linux 定时任务真实验收（复用隔离 SSH 容器，run-now 成功/失败、历史无原始输出、清理）
- Harness intake/task-packet/evidence/review/task-index/docs-frontmatter/overlay/shared-drift/inheritance/method/boundaries/permission/UI/structure/ui-quality/gorm/encoding/menu-contract
