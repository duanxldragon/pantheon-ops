---
title: CMDB Phase 4 第六批（Windows WinRM 配置采集）任务包
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
  - .harness/tasks/2026-12-22-ops-cmdb-phase4-winrm/intake-card.md
---

# Task Packet: 2026-12-22-ops-cmdb-phase4-winrm

## Goal

交付 CMDB Phase 4 第六批：Windows WinRM 配置采集。Windows 主机经受控 WinRM 执行固定只读 PowerShell 清点命令，解析 OS 版本/CPU/内存/磁盘并复用既有主机校验、状态机、连通性观测与采集运行记录；凭据即采即弃；HTTPS 始终校验证书；不修改 Base。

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

- `platform`: Base 认证、tenant/DataScope、RBAC、HTTP 契约与通用 i18n；不在 Base 增加 WinRM 逻辑。
- `business/*`: CMDB `host` 包 WinRM 采集（端点/凭据/清点命令/客户端/Collect 分支）、依赖登记、五语言 locale/fallback、错误附录、设计文档与验收。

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
- `.harness/tasks/2026-12-22-ops-cmdb-phase4-winrm/intake-card.md`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- `host_winrm.go`：WinRM 端点解析（默认 5985 HTTP；5986 HTTPS；其他显式端口 HTTP；HTTPS `Insecure=false` 始终校验证书）、凭据解析（托管凭据或请求凭据；拒绝 `private_key`；空用户/口令拒绝）、固定只读 PowerShell 清点命令与 key=value 解析、受控客户端（超时/上下文）、`collectWindowsHost`。
- `host_service.go`：`Collect` 在 `os == windows` 时走 WinRM 分支，成功/失败写入 `recordCollectionRun`，复用 `applyCollectedInfo` 更新配置/连通性/状态版本。
- 依赖：`github.com/masterzen/winrm` 及其传递依赖写入 `backend/go.mod/go.sum`，登记 `business-overlay.json goDependencies`。
- 错误 key `business.cmdb.collect.winrmTimeout`/`winrmAuthUnsupported` 进入五语言模块 locale + `src/i18n/resources/business/*.ts` fallback 与错误附录 §5.6；设计文档 #24 更新 Windows 采集说明。
- `host_winrm_test.go` 单测覆盖端点选择、清点解析、取消/缺项拒绝、凭据校验、客户端构建与 HTTPS 校验。
- 可选开发机 Windows WinRM 只读实测；不可用则显式登记 gap。

### Out

- Windows 命令执行/巡检/WebShell/文件管理；证书认证/Kerberos/自定义 CA；堡垒机录屏回放（第五批已完成）；不修改 `pantheon-base`；不操作共享靶机；不提交未跟踪用户任务书。

## Expected Files

### Create

- `backend/modules/business/cmdb/host/host_winrm.go`
- `backend/modules/business/cmdb/host/host_winrm_test.go`
- `docs/reviews/cmdb/CMDB-PHASE4-WINRM-COLLECTION-DESIGN.md`
- `.harness/evidence/2026-12-22-ops-cmdb-phase4-winrm/{commands.json,summary.md,review.md}`

### Modify

- `backend/modules/business/cmdb/host/host_service.go`
- `backend/go.mod`, `backend/go.sum`
- `business-overlay.json`
- `frontend/src/modules/business/cmdb/locales/*.json`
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

- WinRM 端口/协议：`Host.SSHPort` 为空或 22 时用 5985 HTTP；5986 用 HTTPS；其他显式端口按 HTTP 直连；HTTPS 不跳过证书验证。
- 凭据即采即弃：优先 `effectiveCollectCredentialID` 解析托管凭据，否则用请求内 `SSHUser/SSHPassword`；`private_key` 返回 `business.cmdb.collect.winrmAuthUnsupported`；空用户/口令返回 `common.param_invalid`；口令不落库、不写日志、不进入失败错误。
- 固定只读 PowerShell 仅查询 `Win32_OperatingSystem`/`Win32_Processor`/`Win32_ComputerSystem`/`Win32_LogicalDisk`，不接收用户输入拼接；解析 key=value 并校验 OS/版本/正资源值。
- 采集入口按 `host.OS` 小写等于 `windows` 分支；成功/失败均写 `recordCollectionRun`，错误 key 经 `collectionErrorKey` 归一，超时映射 `business.cmdb.collect.winrmTimeout`。
- 客户端按次创建丢弃，不驻留在 `HostService` 上。

## Verification Plan

- `cd backend && go build ./... && go test -count=1 -timeout 300s ./modules/business/cmdb/host/...`
- `cd frontend && npm run type-check && npx vitest run tests/unit/business/cmdb`
- `node scripts/verify-slice.mjs --infra local --scope cmdb`
- Harness `check-intake-card` / `check-task-packet` / `check-evidence` / `check-review` / `render-task-index --check`、overlay/shared-drift/encoding 门禁。

## Acceptance Criteria

- [x] A1 Windows 主机 Collect 走 WinRM 只读清点并复用既有主机更新/连通性/采集记录，HTTPS 校验开启，凭据即采即弃。
- [x] A2 依赖登记 overlay/go.mod/go.sum，错误 key 进入五语言模块 locale/fallback 与错误附录，文档同步。
- [x] A3 定向 Go 测试与前端校验通过；真机 WinRM lane 未执行，已显式登记 gap。
- [ ] A4 独立只读评审无未解决 P0/P1/P2；残留 gap 显式记录（收尾评审回执待补，F-REVIEW-GAP）。

## Linkage

- Task ID: `2026-12-22-ops-cmdb-phase4-winrm`
- Task Manifest: `.harness/tasks/2026-12-22-ops-cmdb-phase4-winrm/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-22-ops-cmdb-phase4-winrm/`
- Review File: `.harness/evidence/2026-12-22-ops-cmdb-phase4-winrm/review.md`
- Plan References: `.harness/tasks/2026-12-22-ops-cmdb-phase4-winrm/plan.md`, `.harness/tasks/2026-12-22-ops-cmdb-phase4-winrm/EXECUTION_QUEUE.md`

## Human Gates

- 维护者已确认可用其 Windows 开发机做 WinRM 实测；隔离库验证后清理临时库；准入卡 `Open Questions: none`。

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
