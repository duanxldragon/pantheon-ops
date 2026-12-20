---
title: CMDB Phase 3 第一批集成验收（CMDB-11/12/13）
doc_type: Remediation
layer: business/*
status: Active
updated_at: 2026-12-20
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
---

# Task Packet: 2026-12-20-ops-cmdb-phase3-batch1-acceptance

## Goal

对 CMDB-11/12/13 进行端到端集成验收：模块边界、权限/租户/资源授权、异常清理、路径安全、大文件传输、真实 Linux SSH/WebShell/SFTP 证据（或明确专用靶机缺口），不满足真实环境证据不得标记第一批完成。

## Primary Layer

business/cmdb

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base-v0.26.5`（仅消费官方 Foundation release）
- Downstream Consumers: none
- Sync Expectation: `required`
- Release Requirement: `none`

## Dependency Layers

- `platform`：通用 requestlimits/鉴权/租户/DataScope/Audit 契约由 Base release 提供，不在 Ops 复制平台规范。
- `business/*`: Ops shared remoteaccess technical layer + CMDB business entry points + frontend business overlay + i18n/audit/migrations.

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
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`
- `.harness/CMDB_Phase3_First_Batch_Task_Pack.md`

## Baseline

- Ops main: `1fc10f2f37889893723856ac560625b731e9947f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`（消费 Base 后）

## Scope

### In

- 运行后端完整 race 测试、前端 type-check/lint/unit/build、overlay/边界/继承/harness 门禁。
- 启动真实本地后端 + Vite + Playwright CMDB smoke，验证主机详情 WebShell/文件管理入口与错误/权限/空态，并归档截图。
- 按可用隔离 Linux 目标执行真实 SSH/Host Key/WebShell UTF-8/resize/断开清理/SFTP 上传下载/符号链接与路径穿越验收；破坏性测试仅允许专用靶机。
- 独立只读评审与任务证据/状态/索引收口。

### Out

- CMDB-14 单机命令执行、CMDB-15 主机巡检、CMDB-16 运维历史整合、堡垒机录像回放、批处理/脚本市场。
- 在共享或生产主机上执行停止 SSH 服务、轮换主机密钥等破坏性测试。

## Expected Files

### Create

- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts（新增入口态用例）`
- `.harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/{commands.json,summary.md,review.md,ui/*.png}`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN*.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX*.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- 历史归档 evidence
- 未跟踪的 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

完成 CMDB Phase 3 第一批集成验收：本地真实栈 smoke/截图、真实 Linux 非破坏性 SSH/WebShell/SFTP 验收、安全与边界复核、独立评审与证据收口。

## Verification Plan

- `cd backend && PATH=D:\msys64\mingw64\bin;... CGO_ENABLED=1 go test -race -count=1 ./...`
- `cd frontend && npm run type-check && npm run lint && npm run test:unit && npm run build`
- `cd frontend && npm run test:smoke:business:cmdb`
- `npm run check:business-foundation && npm run check:shared-drift -- --root .`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . && node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict && node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict && node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`

## Acceptance Criteria

- A1 CMDB-11/12/13 实现与自动化测试通过，模块边界检查无违规（Base 无 SSH/SFTP，CMDB 不依赖 Deploy/FileDist 业务实现）。
- A2 真实本地后端 Playwright smoke 与截图归档；真实 Linux 非破坏性 SSH/WebShell/SFTP 验收记录可验证（若仅共享靶机则明确未覆盖的破坏性项）。
- A3 独立只读评审无未解决 P0/P1；遗留 gap 显式记录，不虚假宣称完成。
- A4 task packet/evidence/review/STATUS/TASK_INDEX/encoding/structure/overlay/drift 门禁通过。

## Linkage

- Task ID: `2026-12-20-ops-cmdb-phase3-batch1-acceptance`
- Task Manifest: `.harness/tasks/2026-12-20-ops-cmdb-phase3-batch1-acceptance/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/`
- Review File: `.harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/review.md`
- Plan References: `.harness/tasks/2026-12-20-ops-cmdb-phase3-batch1-acceptance/plan.md`, `.harness/tasks/2026-12-20-ops-cmdb-phase3-batch1-acceptance/EXECUTION_QUEUE.md`

## Human Gates

- Maintainer confirmed the Phase 0 design report and Phase 3 first-batch plan; Base generic requestlimits change was authorized Base-first and published as `pantheon-base-v0.26.5`.

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/STATUS/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`：后端、前端、Playwright smoke、harness 检查执行结果与时间。
- `summary.md`：实现摘要、验证证据、真实 Linux 验收/缺口、安全边界与遗留风险。
- `review.md`：独立只读评审结论与 machine-readable JSON。
