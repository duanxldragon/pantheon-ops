---
title: CMDB-11 远程访问技术能力（SSH Host Key / Shell Session / SFTP）
doc_type: Remediation
layer: business/*
status: Active
updated_at: 2026-12-20
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
---

# Task Packet: 2026-12-20-ops-cmdb-11-remote-access

## Goal

在 pantheon-ops 内实现安全、可清理、有上限的共享远程访问技术能力：复用 credential 与 Host Key 信任流程，提供 ShellSessionProvider 与 RemoteFileProvider，不依赖业务实现、不进入 pantheon-base。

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

- 新增 backend/modules/business/shared/remoteaccess：SSH 严格 Host Key 校验、连接/握手超时与取消、Shell PTY 会话与限制、SFTP 流式文件提供者、路径规范化与符号链接逃逸防护、原子上传与临时文件清理。
- 复用 business/credential 解析主机默认凭据，缺失/停用/不支持/解密失败 fail-closed；不回退请求体或主机明文。
- 新增 CMDB 主机远程目标解析与元数据事件表迁移 000055（biz_cmdb_host_remote_event），事件不含凭据、私钥、终端/文件内容或地址。
- 单元测试覆盖 Host Key、凭据分类、超时/取消、并发上限、路径穿越/符号链接/上传清理与敏感信息不泄露。

### Out

- WebShell HTTP/WebSocket 业务接口与前端终端（由 CMDB-12 实现）。
- 文件管理 REST 业务接口与前端页面（由 CMDB-13 实现）。
- 任意业务模块相互依赖、Deploy/FileDist 业务接口调用、SSH/SFTP 进入 pantheon-base。

## Expected Files

### Create

- `backend/modules/business/shared/remoteaccess/{errors,types,limits,path,event,dial,shell,sftp,origin}.go`
- `backend/modules/business/shared/remoteaccess/*_test.go`
- `backend/modules/business/cmdb/remote/event.go`
- `backend/modules/business/cmdb/migrations/000055_cmdb_host_remote_event.{up,down}.sql`
- `backend/pkg/database/migrations/000055_cmdb_host_remote_event.{up,down}.sql`
- `backend/modules/business/cmdb/host/host_remote.go`

### Modify

- `backend/modules/business/opsinit/cmdb_credential_adapter.go`
- `business-overlay.json`
- `.business-overlay-report.json`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.en.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- 历史归档 evidence
- 未跟踪的 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

实现 Ops 共享远程访问技术层（SSH Host Key 严格校验、凭据解析适配、Shell Session Provider、SFTP Remote File Provider、元数据事件与迁移 000055），并完成安全/清理/路径测试。

## Verification Plan

- `cd backend && go test -count=1 ./modules/business/shared/remoteaccess ./modules/business/cmdb/remote`
- `cd backend && PATH=D:\msys64\mingw64\bin;... CGO_ENABLED=1 go test -race -count=1 ./modules/business/shared/remoteaccess ./modules/business/cmdb/remote`
- `cd backend && golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/remote/...`

## Acceptance Criteria

- A1 远端 Host Key 缺失/不匹配拒绝，凭据缺失/停用/不支持/解析失败均 fail-closed 且无降级路径。
- A2 Shell/SFTP 连接具备超时、取消、关闭与并发/大小限制；失败退出释放连接与临时文件。
- A3 路径穿越、编码绕过、符号链接逃逸、非空目录/冲突与临时文件清理有自动化测试。
- A4 日志/错误/事件不含凭据、私钥、终端或文件内容；SFTP/SSH 逻辑不进入 Base 且不依赖 Deploy/FileDist。

## Linkage

- Task ID: `2026-12-20-ops-cmdb-11-remote-access`
- Task Manifest: `.harness/tasks/2026-12-20-ops-cmdb-11-remote-access/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-20-ops-cmdb-11-remote-access/`
- Review File: `.harness/evidence/2026-12-20-ops-cmdb-11-remote-access/review.md`
- Plan References: `.harness/tasks/2026-12-20-ops-cmdb-11-remote-access/plan.md`, `.harness/tasks/2026-12-20-ops-cmdb-11-remote-access/EXECUTION_QUEUE.md`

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
