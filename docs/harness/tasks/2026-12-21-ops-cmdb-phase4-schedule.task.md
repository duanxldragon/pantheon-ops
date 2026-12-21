---
title: CMDB Phase 4 第三批（定时任务中心）任务包
doc_type: Remediation
layer: business/*
status: Active
updated_at: 2026-12-21
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
  - .harness/tasks/2026-12-21-ops-cmdb-phase4-schedule/intake-card.md
---

# Task Packet: 2026-12-21-ops-cmdb-phase4-schedule

## Goal

交付 CMDB Phase 4 第三批：定时任务中心。租户级定时任务按 5 段 cron + IANA 时区在 1–20 台显式主机上执行脚本市场中的命令/巡检脚本，提供手动立即执行、启停、跨实例 MySQL 租约 single-flight、运行历史与逐主机固定摘要，复用既有脚本/命令/巡检安全执行底座。

## Primary Layer

business/cmdb

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base-v0.26.5`（锁定 commit `767ec3eb13ce33baafb31a30213b16977308039a`）
- Downstream Consumers: none
- Sync Expectation: `required`
- Release Requirement: `none`

## Dependency Layers

- `platform`: Base 认证、tenant/DataScope、RBAC、metadata-only Audit、requestlimits、permissionroutes、Design System/i18n；不在 Base 增加定时任务逻辑。
- `business/*`: CMDB `schedule` 包（cron/租约/worker/服务/处理器）、`script` 参数校验 helper、路由/权限/limits/Audit 接线、迁移 000058、前端定时任务页面与运行历史、五语言 i18n、文档和验收。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
- Delivery Tier: L2
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - maintainability
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md` / `.en.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md` / `.en.md`
- `.harness/tasks/2026-12-21-ops-cmdb-phase4-schedule/intake-card.md`

## Baseline

- Ops main: `d7c55b34e38d5af7e428e14626a8d419200a08a7`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- 后端 `cmdb/schedule`：租户 Job/Run/Lease 三表与 CRUD；5 段最小 cron 解析 + IANA 时区 + 未来 5 次预览；脚本/主机/参数校验；启停与 `next_fire_at`；MySQL 租约跨实例 single-flight（续租/fencing/失租取消）；tick 循环与手动 run-now；最多 2 并发逐主机复用 `script.Service.RunCommand/RunInspection`；运行历史仅元数据/逐主机结果/固定摘要、保留最近 50 条；删除清理租约与历史。
- 迁移 000058（双副本 + overlay `businessMigrations`）；权限 `business:cmdb:schedule:view/create/update/delete/run`；菜单/组件注册/后端 seed 与五语言 locale/fallback；新路由 requestlimits、metadata-only Base Audit、SafeMetadata 归因。
- `script/dsl.go` 导出参数校验 helper；`InitCmdbRemoteAccess` 启动/停止后台 tick 循环。
- 前端定时任务页面（治理汇总/搜索/筛选/CRUD/启停/立即执行/运行历史与逐主机结果/参数表单/服务端预览）；1440/390 无横向溢出、无原始 i18n key。
- 后端/前端单测、真实后端 Playwright smoke 扩展、本地 Docker 隔离 Linux 定时任务验收、文档/证据与独立只读评审、PR/CI 收口。

### Out

- Agent 管理、堡垒机录屏回放、Windows WinRM（后续阶段）；平台级通用调度中心（属 Base `platform` 域）；不修改 `pantheon-base`；不引入新依赖；不操作共享靶机；不提交未跟踪用户任务书。

## Expected Files

### Create

- `backend/modules/business/cmdb/schedule/{model.go,dto.go,cron.go,service.go,worker.go,handler.go,cron_test.go,service_test.go,handler_test.go}`
- `backend/modules/business/cmdb/migrations/000058_cmdb_schedule_center.{up,down}.sql`
- `backend/pkg/database/migrations/000058_cmdb_schedule_center.{up,down}.sql`
- `frontend/src/modules/business/cmdb/schedule/{index.ts,api.ts,scheduleDsl.ts,CmdbScheduleList.tsx,CmdbScheduleFormModal.tsx,CmdbScheduleRunsModal.tsx}`
- `frontend/tests/unit/business/cmdb/{scheduleDsl.test.ts,scheduleApi.test.ts}`
- `docs/reviews/cmdb/CMDB-PHASE4-SCHEDULE-CENTER-DESIGN.md`
- `.harness/evidence/2026-12-21-ops-cmdb-phase4-schedule/{commands.json,summary.md,review.md,isolated-schedule-summary.json,verify-slice-report.json,ui/*.png}`

### Modify

- `backend/modules/business/cmdb/{remote_access.go,permission_routes.go,request_limits.go,remote_audit.go,module.go,permission_routes_test.go,permission_route_actions_test.go,request_limits_test.go,remote_audit_test.go,seeds_test.go}`
- `backend/modules/business/cmdb/script/{dsl.go,dsl_test.go}`
- `business-overlay.json`
- `backend/modules/system/iam/menu/business_overlay_component_registry.go`（仅组件白名单）
- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `frontend/src/modules/business/cmdb/{index.ts,cmdb.css}`
- `frontend/src/modules/business/cmdb/locales/*.json`
- `frontend/src/i18n/resources/business/*.ts`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN*.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX*.md`
- `.harness/STATUS.md`, `.harness/TASK_INDEX.md`, `.business-overlay-report.json`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`（例外：Ops business overlay 组件白名单 `backend/modules/system/iam/menu/business_overlay_component_registry.go` 仅追加 `business/cmdb/schedule/CmdbScheduleList` 键，不得修改共享系统域逻辑）
- `foundation-release.lock.json`
- 历史归档 evidence
- 未跟踪的 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 后台执行构造任务所属租户上下文（兼容 tenant_id=0 compat 作用域）调用 `script.Service.RunCommand/RunInspection`，不复制远程访问/凭据/Host Key/输出上限逻辑。
- 自动触发租约：`UPDATE ... WHERE holder='' OR lease_expire_at < now` 原子领取、`lease_version` 递增为 fencing token、周期续租、失租取消任务 ctx 且不覆盖新持有者；`(job_id, fire_instance)` 唯一键幂等；每次触发均落 run。
- 运行历史只保存状态/计数/耗时/错误 key/固定摘要/主机 ID；不保存 stdout/stderr/渲染命令/参数值/凭据/地址；任务参数仅在配置与执行内存使用。
- cron 仅为 5 段最小子集（无秒段/宏/秒级依赖），时区明确 IANA（标准库 tzdata）；服务端校验与预览共用解析器；next_fire_at 统一 UTC 落库、按 skip 合并推进。
- 路由权限新 5 键 + 处理器额外校验 `script:view` 与脚本类型执行权限；全部 schedule 路由 metadata-only Audit 且处理器不读取 body 到 Audit；requestlimits 覆盖 64KiB 与 run-now 最长 10 分钟执行。

## Verification Plan

- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd backend && go build ./... && golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npm run lint && npx vitest run tests/unit/business/cmdb && npm run build`
- `$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-schedule.json`
- `node .tmp/isolated-schedule-acceptance.mjs`（本地 Docker 隔离 Linux 定时任务真实 run-now/历史/清理验收）
- Harness `check-intake-card` / `check-task-packet` / `check-evidence` / `check-review` / `render-task-index --check`、docs-frontmatter、business-overlay、shared-drift、inheritance-contract、method-consumption、boundaries、business-boundaries、permission-contract、business-ui-contract、structure、ui-quality-gate、gorm-sql-literal、encoding、menu-contract。

## Acceptance Criteria

- [x] A1 后端定时任务 CRUD/cron/时区/预览/租约 single-flight/worker/run-now/逐主机执行/历史元数据/保留清理完成，复用脚本/命令/巡检服务。
- [x] A2 迁移 000058 双副本+overlay、权限/菜单/组件白名单/五语言 i18n+seed、requestlimits、metadata-only Audit 与 SafeMetadata 完整；无 Base/系统域逻辑改动。
- [x] A3 前端定时任务页面/表单/预览/历史/逐主机结果/权限隐藏完整，1440/390 无溢出且无原始 i18n key。
- [x] A4 后端 CGO `-race`、前端 type-check/lint/unit/build、`verify:slice` 全绿、本地 Docker 隔离 Linux 定时任务真实验收与 harness/overlay/drift/boundary/encoding 门禁全绿。
- [x] A5 独立只读评审无未解决 P0/P1/P2；残留 gap 显式记录。

## Linkage

- Task ID: `2026-12-21-ops-cmdb-phase4-schedule`
- Task Manifest: `.harness/tasks/2026-12-21-ops-cmdb-phase4-schedule/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-21-ops-cmdb-phase4-schedule/`
- Review File: `.harness/evidence/2026-12-21-ops-cmdb-phase4-schedule/review.md`
- Plan References: `.harness/tasks/2026-12-21-ops-cmdb-phase4-schedule/plan.md`, `.harness/tasks/2026-12-21-ops-cmdb-phase4-schedule/EXECUTION_QUEUE.md`

## Human Gates

- 维护者已同意按顺序交付 Phase 4 各阶段，本任务为第 3 阶段（定时任务中心）；准入卡 `Open Questions: none` 经 `check:intake` 通过，范围内实现/测试/证据可自主推进；不操作共享靶机或生产系统；Agent 管理/堡垒机回放/WinRM 留后续阶段。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/STATUS/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`: 后端/前端/隔离栈/真实隔离 Linux 定时任务验收/harness 命令与结果。
- `summary.md`: 实现摘要、边界、测试/验收证据、残留风险。
- `review.md`: 独立只读评审结论与 machine-readable JSON。
- `isolated-schedule-summary.json`: 脱敏真实定时任务验收结果与清理状态。
- `ui/*.png`: 真实后端 smoke 定时任务页面/表单/历史与 390 视口截图。
- `verify-slice-report.json`: 完整切片验证报告。
