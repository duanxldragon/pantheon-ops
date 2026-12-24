---
title: CMDB Phase 4 第五批（堡垒机录屏回放）任务包
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
  - .harness/tasks/2026-12-22-ops-cmdb-phase4-recording/intake-card.md
---

# Task Packet: 2026-12-22-ops-cmdb-phase4-recording

## Goal

交付 CMDB Phase 4 第五批：堡垒机录屏回放。租户级录屏开关与保留期策略，WebShell 会话终端事件以 asciicast v2 增量录制并在关闭时以 AES-256-GCM 加密落库，提供元数据列表/详情、授权解密回放、保留期后台清理，以及主机工作台录屏弹窗，复用 WebShell 桥接、secrets 加密与 host 主机授权，不修改 Base。

## Primary Layer

business/*

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base-v0.26.5`（锁定 commit `767ec3eb13ce33baafb31a30213b16977308039a`）
- Downstream Consumers: none
- Sync Expectation: `required`
- Release Requirement: `none`

## Dependency Layers

- `platform`: Base 认证、tenant/DataScope、RBAC、metadata-only Audit、requestlimits、permissionroutes、Design System/i18n；不在 Base 增加录屏逻辑。
- `business/*`: CMDB `recording` 包、`webshell` 录制接入、`host` 主机授权、路由/权限/limits/Audit 接线、迁移 000060、前端录屏弹窗、五语言 i18n、文档和验收。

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
- `.harness/tasks/2026-12-22-ops-cmdb-phase4-recording/intake-card.md`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- 后端 `cmdb/recording`：`biz_cmdb_webshell_recording` 与 `biz_cmdb_webshell_recording_setting` 模型与迁移 000060；租户级开关/保留期策略（默认关闭、1–365 天）；asciicast v2 录制句柄（输入/输出/resize 事件，2 MiB 上限截断、非法 UTF-8 丢弃）；关闭时 `secrets.Encrypt` 加密落库；元数据列表/详情；授权解密回放；`PurgeExpired` 与 `RunRetention`。
- WebShell 集成：`RecordingHandle/Recorder/RecordingPolicy` 接口与请求级策略解析；创建会话时按租户策略开启录制；桥接层在关闭时结束录制。
- 安全授权：列表/详情/回放经 `HostResolver.ResolveRemoteTarget` 做租户+DataScope 授权，未配置解析器 fail-closed 403；策略 GET/PUT 按租户隔离；全部路由 metadata-only Audit + requestlimits。
- 接线：权限 `business:cmdb:host:recording`、`business:cmdb:host:recording-config`、菜单动作与中英文 seed；`remote_audit.go`、`request_limits.go`、`permission_routes.go`；`cmdb-recording-retention` 纳入组合根生命周期；迁移 000060 双副本 + overlay `businessMigrations`。
- 前端主机工作台“会话录屏”入口与 `CmdbRecordingModal`（历史列表、xterm 回放、策略配置按权限显隐）；五语言模块 locale + fallback 同步；1440/390 无溢出。
- 后端定向测试、前端 type-check/build/单测、`verify:slice --scope cmdb`、文档/证据与独立只读评审。

### Out

- 录屏导出/下载/搜索/多人共享；非 WebShell 会话录制；Windows WinRM（独立第六批任务）；不修改 `pantheon-base`；不新增第三方依赖；不操作共享靶机；不提交未跟踪用户任务书。

## Expected Files

### Create

- `backend/modules/business/cmdb/recording/{model.go,dto.go,service.go,handler.go,service_test.go,handler_test.go}`
- `backend/modules/business/cmdb/webshell/recording.go`
- `backend/modules/business/cmdb/migrations/000060_cmdb_webshell_recording.{up,down}.sql`
- `backend/pkg/database/migrations/000060_cmdb_webshell_recording.{up,down}.sql`
- `frontend/src/modules/business/cmdb/host/CmdbRecordingModal.tsx`
- `docs/reviews/cmdb/CMDB-PHASE4-RECORDING-REPLAY-DESIGN.md`
- `.harness/evidence/2026-12-22-ops-cmdb-phase4-recording/{commands.json,summary.md,review.md}`

### Modify

- `backend/modules/business/cmdb/{remote_access.go,permission_routes.go,request_limits.go,remote_audit.go,module.go,permission_routes_test.go,permission_route_actions_test.go,request_limits_test.go,remote_audit_test.go,seeds_test.go}`
- `backend/modules/business/cmdb/webshell/{handler.go,service.go,ws_bridge.go}`
- `backend/modules/business/opsinit/module_plan.go`
- `business-overlay.json`
- `frontend/src/modules/business/cmdb/{index.ts,cmdb.css,host/api.ts,host/CmdbHostWorkbench.tsx,host/CmdbHostDetail.tsx,locales/*.json}`
- `frontend/src/i18n/resources/business/*.ts`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN*.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX*.md`
- `.harness/STATUS.md`, `.harness/TASK_INDEX.md`, `.business-overlay-report.json`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 历史归档 evidence
- 已发布迁移文件
- 未跟踪的 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 录屏默认关闭；策略仅保存在 CMDB 自有表，不写入 Base system settings；保留天数限 1–365，越界回落 30 天。
- 终端内容仅 Close 时 `secrets.Encrypt`（AES-256-GCM，`v1:` 前缀）落库；列表/详情只返回元数据，不返回密文或明文；回放只由授权租户主机读取并解密。
- 单会话上限 2 MiB，超限置 `truncated` 并停止追加；cols/rows 越界回落 80x24；非法 UTF-8 输入/输出事件丢弃。
- 主机 scoped 列表/详情/回放必须经 `ResolveRemoteTarget(ctx, hostID, common.GetDataScope(c))` 校验；未安装解析器 fail-closed 403；跨租户/不可见主机映射 404。
- 后台清理任务由组合根 LifecycleManager 启动与停止，并保留 shutdown hook 兜底。
- 权限与 seed：`business:cmdb:host:recording` / `-config` 路由绑定与 admin seed；全部路由 metadata-only Base Audit + requestlimits（GET 10s、PUT 64 KiB/10s）。

## Verification Plan

- `cd backend && go build ./... && go test -count=1 -timeout 300s ./modules/business/cmdb/recording/... ./modules/business/cmdb/webshell/... ./modules/business/cmdb/host/...`
- `cd frontend && npm run type-check && npm run build`
- `cd frontend && npx vitest run tests/unit/business/cmdb`
- `node scripts/verify-slice.mjs --infra local --scope cmdb`
- Harness `check-intake-card` / `check-task-packet` / `check-evidence` / `check-review` / `render-task-index --check`、overlay/shared-drift/encoding 门禁。

## Acceptance Criteria

- [x] A1 后端 recording 模型/策略/加密存储/回放/清理与 WebShell 录制集成完成，默认关闭、租户隔离。
- [x] A2 主机 scoped 录屏路由具备租户+DataScope 授权且 fail-closed；策略路由按租户隔离；全部路由 metadata-only Audit + requestlimits。
- [x] A3 迁移 000060 双副本+overlay、权限/菜单/五语言 i18n+seed 与前端录屏弹窗/回放/策略配置完整。
- [x] A4 定向后端测试、前端 type-check/单测通过；完整 `verify:slice --scope cmdb` 复跑待补（显式 gap）。
- [ ] A5 独立只读评审无未解决 P0/P1/P2；残留 gap 显式记录（收尾评审回执待补，F-REVIEW-GAP）。

## Linkage

- Task ID: `2026-12-22-ops-cmdb-phase4-recording`
- Task Manifest: `.harness/tasks/2026-12-22-ops-cmdb-phase4-recording/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-22-ops-cmdb-phase4-recording/`
- Review File: `.harness/evidence/2026-12-22-ops-cmdb-phase4-recording/review.md`
- Plan References: `.harness/tasks/2026-12-22-ops-cmdb-phase4-recording/plan.md`, `.harness/tasks/2026-12-22-ops-cmdb-phase4-recording/EXECUTION_QUEUE.md`

## Human Gates

- 维护者已同意按顺序交付 Phase 4 各阶段，本任务为第 5 阶段（堡垒机录屏回放）；保留期按维护者确认做成租户设置开关 + 保留天数；准入卡 `Open Questions: none`。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/STATUS/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`: 后端/前端/verify:slice/harness 命令与结果。
- `summary.md`: 实现摘要、边界、测试/验收证据、残留风险。
- `review.md`: 独立只读评审结论与 machine-readable JSON。
