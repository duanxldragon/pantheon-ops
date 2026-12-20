---
title: CMDB Phase 3.1 P1：修复 SFTP 上传/重命名跨进程覆盖竞态
doc_type: Remediation
layer: business/cmdb
status: Active
updated_at: 2026-12-20
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
---

# Task Packet: 2026-12-20-ops-cmdb-31-sftp-no-overwrite-race

## Goal

修复 Phase 3 审查发现的 P1：上传（默认 `overwrite=false`）与重命名当前仅以进程内 `mutationMu` + 事前 `Lstat` 保护，跨 Ops 实例或其他 SFTP 客户端并发场景下使用 `PosixRename` 会覆盖已存在目标；改为默认使用具有目标已存在拒绝语义的标准 SFTP `RENAME`，仅显式 `overwrite=true` 使用 `posix-rename@openssh.com` 替换。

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

- `platform`：Base 仅提供通用中间件/请求限制/审计能力；不在 Base 增加 SFTP 业务逻辑。
- `business/*`: `backend/modules/business/shared/remoteaccess` 是 Ops 共享远程访问技术层，本任务仅修复其 SFTP 提交语义。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: none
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
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`

## Baseline

- Ops main: `5f36abf32cb829808694e1b2852399bc4bc59efc`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- `remoteFS` 增加标准 `Rename` 操作（真实 `sftp.Client.Rename` 与内存测试实现）。
- 上传默认 `overwrite=false` 使用标准 `Rename`；`overwrite=true` 才使用 `PosixRename`。
- 重命名接口始终使用标准 `Rename` 不覆盖。
- 冲突分类：`os.ErrExist` 直接 `alreadyExists`；SFTP v3 通用 failure 在目标存在复检后归类 `business.cmdb.file.alreadyExists`。
- 并发目标创建回归测试与文档/证据/收口。

### Out

- 不修改 `pantheon-base`；不引入跨实例分布式锁，也不依赖单 Ops 实例部署假设。
- 不改变 API/权限/i18n 契约。
- 浏览器大文件下载内存优化与专用 Linux 靶机故障注入验收按审查建议保留为后续独立事项。

## Expected Files

### Create

- `backend/modules/business/shared/remoteaccess/sftp_no_overwrite_test.go`
- `.harness/evidence/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/commands.json`
- `.harness/evidence/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/summary.md`
- `.harness/evidence/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/review.md`

### Modify

- `backend/modules/business/shared/remoteaccess/sftp.go`
- `backend/modules/business/shared/remoteaccess/memfs_test.go`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md`
- `.business-overlay-report.json`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- 历史归档 evidence
- 未跟踪的 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

在 `commitUpload`：`overwrite=true` 调用 `PosixRename`；默认调用 `fs.Rename`，失败时优先识别存在类错误，否则通过 `Lstat` 目标确认并发冲突并返回 `ErrFileAlreadyExists`。`Rename` 接口同样在预检查后调用 `fs.Rename`，冲突时不覆盖目标并保留源文件；上传失败由现有 defer 清理临时文件。

## Verification Plan

- `cd backend && PATH=D:\msys64\mingw64\bin;... CGO_ENABLED=1 go test -race -count=1 ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd backend && golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/...`
- 独立只读评审验证并发语义与测试有效性。

## Acceptance Criteria

- A1 `overwrite=false` 上传只使用标准 SFTP `RENAME`（不覆盖语义），`PosixRename` 仅在 `overwrite=true` 使用。
- A2 文件重命名接口始终使用标准 `RENAME`；目标在预检查后被其他客户端/实例创建时返回 `business.cmdb.file.alreadyExists` 且不覆盖目标、不丢失源文件。
- A3 SFTP v3 通用 failure 可在目标存在复检后正确归类 `alreadyExists`；冲突后临时文件被清理。
- A4 新增并发回归测试与现有 `remoteaccess`/`cmdb` 相关测试在 CGO `-race` 下通过，文档/overlay/evidence/review/STATUS/TASK_INDEX 门禁通过。

## Linkage

- Task ID: `2026-12-20-ops-cmdb-31-sftp-no-overwrite-race`
- Task Manifest: `.harness/tasks/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/`
- Review File: `.harness/evidence/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/review.md`
- Plan References: `.harness/tasks/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/plan.md`, `.harness/tasks/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/EXECUTION_QUEUE.md`

## Human Gates

- Maintainer 审查 Phase 3 结果后要求先修复 P1 SFTP Rename/PosixRename 覆盖竞态。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/STATUS/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`：后端 race/定向测试、lint、最终门禁与状态。
- `summary.md`：修复语义、并发测试、已知缺口与独立评审结论。
- `review.md`：独立只读评审与 machine-readable JSON。
