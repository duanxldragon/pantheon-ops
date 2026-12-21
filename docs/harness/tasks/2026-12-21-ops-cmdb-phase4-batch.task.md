---
title: CMDB Phase 4 第一批（批量命令与批量巡检）任务包
doc_type: Remediation
layer: business/*
status: Active
updated_at: 2026-12-21
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
  - .harness/tasks/2026-12-21-ops-cmdb-phase4-batch/intake-card.md
---

# Task Packet: 2026-12-21-ops-cmdb-phase4-batch

## Goal

交付 CMDB Phase 4 第一批：批量命令与批量巡检，复用既有单机命令/固定 Linux 巡检服务与权限/租户/审计安全边界，提供有界并发批量 API 与主机列表批量工作台 UI。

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

- `platform`: Base 认证、tenant/DataScope、RBAC、metadata-only Audit、requestlimits、permissionroutes、Design System/i18n；不在 Base 增加批量/CMDB 逻辑。
- `business/*`: CMDB `batch` 服务/处理器、路由/权限/limits/Audit 接线、前端主机列表批量弹窗与五语言 i18n、文档和验收。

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
- `.harness/tasks/2026-12-21-ops-cmdb-phase4-batch/intake-card.md`

## Baseline

- Ops main: `57db880d4671a9bd4fa3150d5f2317fa4e89a41e`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- 后端 `cmdb/batch`：`POST /hosts/batch/commands`、`POST /hosts/batch/inspections`；最多 20 台、worker=2、命令 timeout 1–60 秒；复用单机 command/inspection 服务逐主机授权、凭据/Host Key fail-closed、并发/输出边界与元数据落库；输入/逐主机错误映射；批量响应临时 stdout/stderr 与巡检检查项。
- 复用 `business:cmdb:host:command-exec` / `inspect` 权限路由绑定；新路由注册 64KiB body 上限与覆盖最长批量执行的 requestlimits、metadata-only Audit；授权处理器写租户/操作者 SafeMetadata；无新迁移/权限/菜单。
- 前端主机列表多选批量命令/巡检动作、弹窗表单/运行态/逐主机结果表、临时 stdout/stderr 切换与巡检检查项查看；五语言 locale/fallback 与 batch 错误 key。
- 测试与验收：后端 CGO `-race`、前端 type-check/lint/unit/build、真实后端 Playwright smoke 批量场景与 1440/390 截图、本地 Docker 隔离 Linux 双主机批量验收、文档、独立评审与 PR/CI 收口。

### Out

- 脚本市场、命令/巡检 DSL、定时任务中心、Agent 管理、堡垒机录屏回放、Windows WinRM（后续阶段）。
- 不修改 `pantheon-base`；不新增权限键/菜单/数据库迁移；不操作共享靶机；不提交未跟踪用户任务书。

## Expected Files

### Create

- `backend/modules/business/cmdb/batch/{dto.go,service.go,handler.go,service_test.go,handler_test.go}`
- `frontend/src/modules/business/cmdb/host/{CmdbBatchCommandModal.tsx,CmdbBatchInspectionModal.tsx,hostBatch.ts,hostBatchController.ts,CmdbBatchModalParts.tsx}`
- `frontend/tests/unit/business/cmdb/hostBatch.test.ts`
- `frontend/tests/unit/business/cmdb/hostBatchApi.test.ts`
- `docs/reviews/cmdb/CMDB-PHASE4-BATCH-DESIGN.md`
- `.harness/evidence/2026-12-21-ops-cmdb-phase4-batch/{commands.json,summary.md,review.md,isolated-batch-summary.json,isolated-batch-acceptance.mjs,isolated-ssh.Dockerfile,verify-slice-report.json,ui/*.png}`

### Modify

- `backend/modules/business/cmdb/{remote_access.go,remote/handler_helpers.go,permission_routes.go,request_limits.go,remote_audit.go,module.go,permission_routes_test.go,permission_route_actions_test.go,request_limits_test.go,remote_audit_test.go}`
- `frontend/src/modules/business/cmdb/{cmdb.css,host/api.ts,host/CmdbHostList.tsx}`
- `frontend/src/modules/business/cmdb/locales/*.json`
- `frontend/src/i18n/resources/business/*.ts`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN*.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX*.md`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 历史归档 evidence
- 未跟踪的 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 批量编排不复制远程访问/授权/持久化实现：每个主机调用既有 `command.Service.Execute` / `inspection.Service.Run`，传入同一租户、操作者、DataScope 与请求 context。
- 批量命令 stdout/stderr 仅当前响应返回；不新增命令文本/输出/检查项内容持久化；per-host metadata 仍由既有表记录。
- 有界并发 worker=2 与现有命令 Provider 单用户/单主机上限 2 对齐；保持结果顺序，取消时未开始任务返回 cancelled，进行中由单机服务关闭在途连接。
- 批量路由复用既有 command-exec/inspect 权限；注册 metadata-only Audit 与 requestlimits；无迁移/权限/菜单变化。

## Verification Plan

- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd backend && go build ./... && golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- `node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-batch.json`
- `node .tmp/isolated-batch-acceptance.mjs`（本地 Docker 隔离 Linux 双主机真实批量验收）
- Harness `check-intake-card` / `check-task-packet` / `check-evidence` / `check-review` / `render-task-index --check`、docs-frontmatter、business-overlay、shared-drift、inheritance-contract、method-consumption、boundaries、business-boundaries、permission-contract、business-ui-contract、structure、ui-quality-gate、gorm-sql-literal、encoding。

## Acceptance Criteria

- [x] A1 批量命令/巡检 API 与有界并发服务完成，输入校验和逐主机错误映射稳定；复用既有 command-exec/inspect 权限。
- [x] A2 批量路由注册 requestlimits 与 metadata-only Audit，租户/操作者 SafeMetadata 归因正确，请求体不进入 Audit；无新增迁移/权限/菜单/Base 改动。
- [x] A3 主机列表批量动作、命令/巡检弹窗、逐主机结果、临时输出与检查项展示完整；五语言 locale/fallback、无原始 i18n key、1440/390 截图。
- [x] A4 后端 CGO -race、前端 type-check/lint/unit/build、verify:slice 17/17、真实隔离 Linux 双主机批量验收与 harness/overlay/drift/boundary/encoding 门禁全绿。
- [x] A5 独立只读评审无未解决 P0/P1；残留 gap 显式记录。

## Linkage

- Task ID: `2026-12-21-ops-cmdb-phase4-batch`
- Task Manifest: `.harness/tasks/2026-12-21-ops-cmdb-phase4-batch/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-21-ops-cmdb-phase4-batch/`
- Review File: `.harness/evidence/2026-12-21-ops-cmdb-phase4-batch/review.md`
- Plan References: `.harness/tasks/2026-12-21-ops-cmdb-phase4-batch/plan.md`, `.harness/tasks/2026-12-21-ops-cmdb-phase4-batch/EXECUTION_QUEUE.md`

## Human Gates

- 维护者已同意按顺序交付 Phase 4 六个阶段，本任务为第 1 阶段（批量命令/批量巡检）；准入卡 `Open Questions: none` 经 `check:intake` 通过，范围内实现/测试/证据可自主推进；不操作共享靶机或生产系统。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/STATUS/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`: 后端/前端/隔离栈/真实隔离 Linux 批量验收/harness 命令与结果。
- `summary.md`: 实现摘要、边界、测试/批量验收证据、残留风险。
- `review.md`: 独立只读评审结论与 machine-readable JSON。
- `isolated-batch-summary.json`: 脱敏双主机批量验收结果与清理状态。
- `ui/*.png`: 真实后端 smoke 批量命令/巡检与 390 视口截图。
- `verify-slice-report.json`: 完整切片验证报告。
