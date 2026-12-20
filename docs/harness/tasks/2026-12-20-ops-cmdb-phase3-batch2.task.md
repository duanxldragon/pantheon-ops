---
title: CMDB Phase 3 第二批（CMDB-14/15/16）单机命令、主机巡检与运维工作台
doc_type: Remediation
layer: business/*
status: Active
updated_at: 2026-12-20
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
  - docs/reviews/cmdb/CMDB-PHASE3-SECOND-BATCH-DESIGN.md
---

# Task Packet: 2026-12-20-ops-cmdb-phase3-batch2

## Goal

在既有 CMDB 远程访问技术底座上交付 Phase 3 第二批整体能力：CMDB-14 单机命令执行、CMDB-15 固定只读 Linux 主机巡检、CMDB-16 统一运维历史与主机工作台整合，并完成权限/租户/审计/失败闭环、五语言 i18n、迁移、测试、真实 Linux 非破坏性验收与独立评审。

## Primary Layer

business/cmdb

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base-v0.26.5`（锁定 commit `767ec3eb13ce33baafb31a30213b16977308039a`，仅消费官方 Foundation release）
- Downstream Consumers: none
- Sync Expectation: `required`
- Release Requirement: `none`

## Dependency Layers

- `platform`: Base 提供认证、tenant/DataScope、RBAC、metadata-only Audit、requestlimits、permissionroutes、Design System/i18n 契约；不在 Base 增加 SSH/命令/巡检/CMDB 逻辑。
- `business/*`: Ops `shared/remoteaccess` 新增 `CommandProvider`；CMDB 新增 `command`/`inspection`/`history`；前端业务 overlay；五语言 locale/fallback；迁移 `000056`。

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
- `docs/reviews/cmdb/CMDB-PHASE3-SECOND-BATCH-DESIGN.md`
- `.harness/tasks/2026-12-20-ops-cmdb-phase3-batch2/intake-card.md`

## Baseline

- Ops main: `0a209507bf4f096c730399322ae2df283e659b68`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- `shared/remoteaccess` 最小非交互 `CommandProvider`：严格 Host Key/凭据 fail-closed、超时/取消关闭在途连接、命令/输出/并发有界、metadata-only 事件；按调用方暴露 `CommandProvider`。
- CMDB `command`：`POST /hosts/:id/commands`，校验命令/超时，预写 `running` 元数据行后执行，响应仅本次返回 stdout/stderr/exitCode/truncated/outputBytes，数据库仅存元数据。
- CMDB `inspection`：固定只读 Linux 基线 `linux-baseline-v1`，五项检查（system/load/memory/disk/systemd），`POST /hosts/:id/inspections` 与 `GET /hosts/:id/inspections/:runId`，保存结果快照。
- CMDB `history` + 主机工作台：`GET /hosts/:id/operations/history` 聚合 command/inspection/collection/remote 元数据；主机详情新增运维工作台卡片、命令弹窗、巡检弹窗与统一历史，权限控制与五语言 i18n。
- 新权限 `command-exec`/`inspect`/`history` 的后端边界、菜单 seed、前端声明、i18n seed；metadata-only Audit 与 requestlimits；迁移 `000056` 与 overlay 同步；自动化测试、真实 Linux 非破坏性验收、独立评审。
- 中英文设计文档、错误语义附录、阶段 0 审查设计与 Harness 证据。

### Out

- 批量命令/批量巡检、脚本市场、命令策略 DSL、自定义巡检 DSL、定时任务中心、Agent 管理、堡垒机录屏/回放、Windows WinRM。
- 浏览器大文件下载 XHR blob 内存优化；专用隔离 Linux 靶机的破坏性/故障注入验收（Host Key 轮换/清除、SSH 停服、网络中断等）继续显式延期。
- 不修改 `pantheon-base`、不新增对 Deploy/FileDist 实现的直接依赖、不改暂停/历史归档 evidence、不提交未跟踪用户任务书。

## Expected Files

### Create

- `backend/modules/business/shared/remoteaccess/command.go`、`command_test.go`
- `backend/modules/business/cmdb/command/{model.go,dto.go,service.go,handler.go,service_test.go,handler_test.go}`
- `backend/modules/business/cmdb/inspection/{model.go,dto.go,parser.go,service.go,handler.go,parser_test.go,service_test.go,handler_test.go}`
- `backend/modules/business/cmdb/history/{dto.go,service.go,handler.go,service_test.go,handler_test.go}`
- `backend/modules/business/cmdb/migrations/000056_cmdb_host_operations.{up,down}.sql` + generated copies
- `frontend/src/modules/business/cmdb/host/{CmdbCommandModal.tsx,CmdbInspectionModal.tsx,CmdbHostWorkbench.tsx,hostWorkbench.ts}`
- `frontend/tests/unit/business/cmdb/hostWorkbench.test.ts`
- `docs/reviews/cmdb/CMDB-PHASE3-SECOND-BATCH-DESIGN.md`
- `.harness/evidence/2026-12-20-ops-cmdb-phase3-batch2/{commands.json,summary.md,review.md,ui/*.png,live-acceptance-summary.json}`

### Modify

- `backend/modules/business/cmdb/{module.go,permission_routes.go,request_limits.go,remote_audit.go,remote_access.go,host/host_remote.go}` 与相关测试
- `backend/modules/business/shared/remoteaccess/{types.go,limits.go,errors.go,sshserver_test.go}`
- `frontend/src/modules/business/cmdb/{index.ts,cmdb.css,host/api.ts,host/CmdbHostDetail.tsx}`、五语言 locale/fallback、smoke spec
- `business-overlay.json`、`.business-overlay-report.json`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN*.md`、`docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX*.md`
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 历史归档 evidence
- 未跟踪的 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 远端命令/巡检只使用主机默认凭据引用与严格 Host Key，不提供请求体凭据/指纹覆盖；所有失败路径保持 fail-closed。
- 命令/巡检文本和输出不落库/日志/Audit；Base Audit 四类新路由 metadata-only 且中间件不读取请求体。
- 固定巡检脚本为常量只读命令，阈值/解析在服务内，非用户脚本；技术摘要做控制字符清理与限长。
- 生命周期/部署/采集按钮保留在主机详情头部；WebShell/文件管理/命令/巡检入口统一在工作台卡片，避免重复操作入口。

## Verification Plan

- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd backend && go build ./... && golangci-lint run ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- `node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-batch2.json`
- `node .tmp/live-acceptance-batch2.mjs`（真实 Linux 非破坏性命令/巡检验收）
- Harness `check-intake-card` / `check-task-packet` / `check-evidence` / `check-review` / `render-task-index --check`、docs-frontmatter、overlay、shared-drift、inheritance、method-consumption、boundaries、business-boundaries、permission-contract、business-ui-contract、structure、ui-quality-gate、gorm-sql-literal、encoding。

## Acceptance Criteria

- A1 `CommandProvider` 与单机命令 API 完成；命令/超时/输出/并发有界，凭据与 Host Key fail-closed，DB/Audit/日志不包含命令文本或输出。
- A2 固定只读 Linux 巡检完成并保存快照；非 Linux/跨主机/跨租户/不存在 runId 拒绝；巡检详情与历史可读。
- A3 统一运维历史聚合四类元数据并受权限/租户/DataScope/主机授权保护；主机工作台 UI 在真实后端 smoke 与 1440/390 视口下可用、无裸 i18n key、含权限隐藏与六态。
- A4 权限/菜单/i18n seed+五语言资源、metadata-only Audit、requestlimits、迁移 000056 与 overlay 报告/文档同步。
- A5 定向 CGO `-race`、全量前端校验、隔离栈 `verify-slice --scope cmdb`、真实 Linux 非破坏性命令/巡检验收全绿；独立只读评审无未解决 P0/P1；残留 gap 显式记录。

## Linkage

- Task ID: `2026-12-20-ops-cmdb-phase3-batch2`
- Task Manifest: `.harness/tasks/2026-12-20-ops-cmdb-phase3-batch2/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-20-ops-cmdb-phase3-batch2/`
- Review File: `.harness/evidence/2026-12-20-ops-cmdb-phase3-batch2/review.md`
- Plan References: `.harness/tasks/2026-12-20-ops-cmdb-phase3-batch2/plan.md`, `.harness/tasks/2026-12-20-ops-cmdb-phase3-batch2/EXECUTION_QUEUE.md`

## Human Gates

- 维护者已确认选择“Phase 3 第二批整体（14+15+16）”；准入卡 `Open Questions: none` 经 `check:intake` 通过，范围内迁移/权限/i18n/测试自主推进；破坏性/外部不可逆操作继续禁止。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/STATUS/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`: 后端/前端/隔离栈/真实 Linux/harness 命令与结果。
- `summary.md`: 实现摘要、边界、测试/真机证据、残留风险。
- `review.md`: 独立只读评审结论与 machine-readable JSON。
- `ui/*.png`: 真实后端 smoke 渲染截图（工作台/命令/巡检/历史）。
- `live-acceptance-summary.json`: 脱敏真实 Linux 非破坏性验收结果。
