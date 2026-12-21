---
title: CMDB Phase 4 第二批（脚本市场与命令/巡检 DSL）任务包
doc_type: Remediation
layer: business/*
status: Active
updated_at: 2026-12-21
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
  - .harness/tasks/2026-12-21-ops-cmdb-phase4-script-dsl/intake-card.md
---

# Task Packet: 2026-12-21-ops-cmdb-phase4-script-dsl

## Goal

交付 CMDB Phase 4 第二批：脚本市场与命令/巡检 DSL。允许租户管理可复用脚本（只读内置 + 租户自定义），参数校验和安全模板渲染后复用既有单机命令/巡检执行底座；原始命令/输出仍不落库。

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

- `platform`: Base 认证、tenant/DataScope、RBAC、metadata-only Audit、requestlimits、permissionroutes、Design System/i18n；不在 Base 增加脚本/DSL 逻辑。
- `business/*`: CMDB `script` 包与 Processor/Service/DSL 渲染、`inspection.RunCustom`、路由/权限/limits/Audit 接线、迁移 000057、前端脚本市场页与工作台脚本执行弹窗、五语言 i18n、文档和验收。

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
- `.harness/tasks/2026-12-21-ops-cmdb-phase4-script-dsl/intake-card.md`

## Baseline

- Ops main: `0b6f0f4b26d2533e5699363c495d63285a6641bc`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- 后端 `cmdb/script`：只读内置脚本（tenant_id=0）+ 租户自定义脚本 CRUD；脚本 key/name/kind/body/parameters/checks/timeout/status/version；参数 schema 校验与 `{{key}}` POSIX 单引号安全渲染；命令脚本复用 `command.Service.Execute`；巡检 DSL 1–5 个声明式检查复用 CommandProvider 并仅保存状态/固定摘要与既有 inspection run 历史。
- 迁移 000057（双副本 + overlay `businessMigrations`）；权限 `business:cmdb:script:view/create/update/delete`，执行复用 `business:cmdb:host:command-exec` / `inspect`；菜单/组件注册表/后端 seed 与五语言 locale/fallback。
- 新路由注册 64KiB body / 覆盖最长执行 requestlimits、metadata-only Base Audit、SafeMetadata 归因；无 Base/system 改动；不持久化原始命令/输出/参数值。
- 前端脚本市场页面（搜索/六态/内置只读/租户 CRUD 编辑器/参数与检查声明编辑）与主机详情工作台脚本运行弹窗（参数表单、临时命令输出/巡检检查项、超时/错误）；1440/390 无横向溢出、无原始 i18n key。
- 后端/前端单测、真实后端 Playwright smoke 扩展与 1440/390 截图、本地 Docker 隔离 Linux 真实脚本/巡检 DSL/注入防护验收、文档/证据与独立只读评审、PR/CI 收口。

### Out

- 定时任务中心、Agent 管理、堡垒机录屏回放、Windows WinRM（后续阶段）。
- 不修改 `pantheon-base`；不操作共享靶机；不提交未跟踪用户任务书。

## Expected Files

### Create

- `backend/modules/business/cmdb/script/{model.go,dto.go,dsl.go,service.go,handler.go,dsl_test.go,service_test.go,handler_test.go}`
- `backend/modules/business/cmdb/migrations/000057_cmdb_script_marketplace.{up,down}.sql`
- `backend/pkg/database/migrations/000057_cmdb_script_marketplace.{up,down}.sql`
- `frontend/src/modules/business/cmdb/script/{index.ts,api.ts,CmdbScriptList.tsx,CmdbScriptFormModal.tsx,scriptDsl.ts}`
- `frontend/src/modules/business/cmdb/host/CmdbScriptRunModal.tsx`
- `frontend/tests/unit/business/cmdb/{scriptDsl.test.ts,scriptApi.test.ts}`
- `docs/reviews/cmdb/CMDB-PHASE4-SCRIPT-DSL-DESIGN.md`
- `.harness/evidence/2026-12-21-ops-cmdb-phase4-script-dsl/{commands.json,summary.md,review.md,isolated-script-summary.json,isolated-script-acceptance.mjs,isolated-ssh.Dockerfile,verify-slice-report.json,ui/*.png}`

### Modify

- `backend/modules/business/cmdb/{remote_access.go,permission_routes.go,request_limits.go,remote_audit.go,module.go,permission_routes_test.go,permission_route_actions_test.go,request_limits_test.go,remote_audit_test.go}`
- `backend/modules/business/cmdb/inspection/{dto.go,service.go,custom.go,service_test.go}`
- `business-overlay.json`
- `frontend/src/modules/business/cmdb/{index.ts,host/CmdbHostWorkbench.tsx,host/api.ts,cmdb.css}`
- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `frontend/src/modules/business/cmdb/locales/*.json`
- `frontend/src/i18n/resources/business/*.ts`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN*.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX*.md`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`（例外：Ops business overlay 组件白名单 `backend/modules/system/iam/menu/business_overlay_component_registry.go` 仅追加 `business/cmdb/script/CmdbScriptList` 键，以满足菜单契约；不得修改共享系统域逻辑）
- `foundation-release.lock.json`
- 历史归档 evidence
- 未跟踪的 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 模板参数使用 `{{key}}`（避免与 shell `${VAR}` 冲突），保存时校验所有占位符已声明；渲染时严格按 schema 校验并 POSIX 单引号转义，输出 ≤8KiB。
- 内置脚本 tenant_id=0 只读且所有租户可见；租户脚本按 tenant 隔离；脚本 CRUD 与执行路由 metadata-only Audit 不读取/落盘 body。
- 巡检 DSL 仅保存每个检查的状态与固定摘要（不含原始输出）；执行写入既有 `biz_cmdb_host_inspection_run` 快照，profile `dsl:<key>`，复用 GetRun/history。
- 复用 `command.Service.Execute` 与 inspection 目标授权/CommandProvider/limits；不复制 remoteaccess 逻辑。

## Verification Plan

- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd backend && go build ./... && golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npm run lint && npx vitest run tests/unit/business/cmdb && npm run build`
- `$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-script-dsl.json`
- `node .tmp/isolated-script-acceptance.mjs`（本地 Docker 隔离 Linux 真实脚本/巡检 DSL 验收）
- Harness `check-intake-card` / `check-task-packet` / `check-evidence` / `check-review` / `render-task-index --check`、docs-frontmatter、business-overlay、shared-drift、inheritance-contract、method-consumption、boundaries、business-boundaries、permission-contract、business-ui-contract、structure、ui-quality-gate、gorm-sql-literal、encoding。

## Acceptance Criteria

- [x] A1 后端脚本 CRUD/内置只读/租户隔离与 DSL 参数 schema/安全渲染完成，错误 key 稳定；命令/巡检脚本复用既有 command/inspection 执行与历史边界。
- [x] A2 迁移 000057、权限/菜单/五语言 i18n/后端 seed、requestlimits、metadata-only Audit 与 SafeMetadata 归因完整；无 Base/system 改动。
- [x] A3 前端脚本市场页面与工作台运行脚本弹窗完整，权限隐藏、参数/检查编辑、结果临时展示、1440/390 无溢出与无原始 i18n key。
- [x] A4 后端 CGO -race、前端 type-check/lint/unit/build、verify:slice 17/17、本地 Docker 隔离 Linux 脚本/巡检验收与 harness/overlay/drift/boundary/encoding 门禁全绿。
- [x] A5 独立只读评审无未解决 P0/P1；残留 gap 显式记录。

## Linkage

- Task ID: `2026-12-21-ops-cmdb-phase4-script-dsl`
- Task Manifest: `.harness/tasks/2026-12-21-ops-cmdb-phase4-script-dsl/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-21-ops-cmdb-phase4-script-dsl/`
- Review File: `.harness/evidence/2026-12-21-ops-cmdb-phase4-script-dsl/review.md`
- Plan References: `.harness/tasks/2026-12-21-ops-cmdb-phase4-script-dsl/plan.md`, `.harness/tasks/2026-12-21-ops-cmdb-phase4-script-dsl/EXECUTION_QUEUE.md`

## Human Gates

- 维护者已同意按顺序交付 Phase 4 各阶段，本任务为第 2 阶段（脚本市场与命令/巡检 DSL）；准入卡 `Open Questions: none` 经 `check:intake` 通过，范围内实现/测试/证据可自主推进；不操作共享靶机或生产系统。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/STATUS/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`: 后端/前端/隔离栈/真实隔离 Linux 脚本与巡检 DSL 验收/harness 命令与结果。
- `summary.md`: 实现摘要、边界、测试/验收证据、残留风险。
- `review.md`: 独立只读评审结论与 machine-readable JSON。
- `isolated-script-summary.json`: 脱敏真实脚本/巡检 DSL 验收结果与清理状态。
- `ui/*.png`: 真实后端 smoke 脚本市场/运行弹窗与 390 视口截图。
- `verify-slice-report.json`: 完整切片验证报告。
