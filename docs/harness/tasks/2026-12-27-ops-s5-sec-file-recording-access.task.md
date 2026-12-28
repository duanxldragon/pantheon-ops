---
title: S5 SEC-006 文件与录屏访问控制验收任务包
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-file-recording-access/intake-card.md
---

# Task Packet: 2026-12-27-ops-s5-sec-file-recording-access

## Goal

按路线图 S5 SEC-006 验收文件与录屏访问控制：实跑 CMDB 文件管理/WebShell/录屏/下载、FileDist 存储与分发、Deploy 下载定向测试，产出矩阵、证据、显式 gap 与评审。

## Primary Layer

business/*

## Dependency Layers

- platform
- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `.harness/tasks/2026-12-27-ops-s5-sec-file-recording-access/intake-card.md`

## Scope

### In

- CMDB 文件管理会话/主机鉴权、下载头与流式、上传/mkdir/重命名/删除路由、Content-Disposition 清洗与元数据审计。
- WebShell 创建/Attach Origin 校验与一次性桥接、审计不泄露密钥。
- 录屏 host 路由失败关闭、DataScope/owner tenant、租户隔离策略、加密回放、保留清理与截断上限。
- FileDist 路径规范化/穿越拒绝、上传文件名清洗、归属可见性、分发撤销、受限角色下载、租约终态与存储安全。
- Deploy 下载双权限、UTF-8/分块脱敏、最终范围与编码字节上限、损坏/旧秘密失败关闭。

### Out

- 修改文件/录屏/下载共享框架、权限码、产品代码、Base、系统域、锁文件、已发布迁移、历史证据。
- 替代 SEC-007～SEC-010。

## Expected Files

### Create

- `.harness/tasks/2026-12-27-ops-s5-sec-file-recording-access/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-27-ops-s5-sec-file-recording-access.task.md`
- `.harness/evidence/2026-12-27-ops-s5-sec-file-recording-access/{commands.json,summary.md,review.md,acceptance-matrix.md,go-test-file-recording.log}`
- `docs/reviews/roadmap-2026-12/S5-SEC-006-FILE-RECORDING-ACCESS.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `.harness/tasks/2026-12-26-ops-roadmap-program/EXECUTION_QUEUE.md`
- `.harness/evidence/2026-12-26-ops-roadmap-program/summary.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `已发布迁移文件`
- `历史归档 evidence`
- `.pr-body-sonar2.md`

## Implementation Notes

- 不修改产品代码、权限语义或共享契约。
- 凭据由 .tmp/run-with-env.mjs 按变量名注入，不打印/落盘。
- 定向测试限定包范围与耗时；cmdb/remote 该 pattern 无匹配测试已如实记录。

## Verification Plan

- `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 10m -run 'Test(FileManager|ContentDisposition|Webshell|CreateSession|Attach|Recording|RemoteAudit|RemoteRequestLimits|Download|ChunkUpload|UploadFile|SelectAuthorizedStorage|FileDist|NormalizeLocalStoragePath|CreateStorageRejectsTraversal|ResolveWithinRoot|SanitizeUploadFileName|UploadPathStaysInsideRoot|FileOwnerVisibility|QueuedDistributionRevocation|RestrictedRoleCanDownload|StorageSecrets|S3StorageService|AtomicSFTPUpload|UploadContextRemoteDir|DistributionClaimStaleTerminal)' ./modules/business/cmdb ./modules/business/cmdb/filemanager ./modules/business/cmdb/webshell ./modules/business/cmdb/recording ./modules/business/cmdb/remote ./modules/business/filedist ./modules/business/deploy`
- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-27-ops-s5-sec-file-recording-access.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-file-recording-access/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-27-ops-s5-sec-file-recording-access/review.md`

## Linkage

- Task ID: `2026-12-27-ops-s5-sec-file-recording-access`
- Task Manifest: `.harness/tasks/2026-12-27-ops-s5-sec-file-recording-access/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-27-ops-s5-sec-file-recording-access/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-27-ops-s5-sec-file-recording-access/`
- Review File: `.harness/evidence/2026-12-27-ops-s5-sec-file-recording-access/review.md`
- Plan References: `.harness/tasks/2026-12-27-ops-s5-sec-file-recording-access/plan.md`, `.harness/tasks/2026-12-27-ops-s5-sec-file-recording-access/EXECUTION_QUEUE.md`

## Evidence Required

- go-test-file-recording.log（CMDB 文件/WebShell/录屏、FileDist、Deploy 下载定向测试 PASS）。
- commands.json/summary.md/review.md/acceptance-matrix.md、S5-SEC-006-FILE-RECORDING-ACCESS.md 及 STATUS/TASK_INDEX 更新。

## Human Gates

- 真实浏览器流式下载/录屏回放、真实 SSH/WebSocket、S3/SFTP/多实例租约与独立评审需维护者/环境补齐；S3 暂搁置。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
