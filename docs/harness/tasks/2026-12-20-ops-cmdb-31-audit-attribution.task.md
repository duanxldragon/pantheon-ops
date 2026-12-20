---
title: CMDB Phase 3.1 P2：补齐 WebShell/文件管理 metadata-only Base Audit 成功路径归因
doc_type: Remediation
layer: business/cmdb
status: Active
updated_at: 2026-12-20
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md
---

# Task Packet: 2026-12-20-ops-cmdb-31-audit-attribution

## Goal

Phase 3 审查确认 Base Audit metadata-only 路由已阻止上传体进入 `system_log_oper`，但成功的流式下载与 WebSocket 附加未显式设置 outcome，且授权入口未写入 SafeMetadata 租户/操作者归因，导致 Base Audit 摘要行归因不完整（业务事件表已有完整记录）。本任务补齐 Base Audit 元数据归因与成功/失败 outcome。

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

- `platform`：Base 提供 `auditpolicy.RegisterMetadataOnly` / `SetMetadata` / `SetOutcome` 公开 API；不在 Base 增加 CMDB 业务。
- `business/*`: `cmdb/filemanager`、`cmdb/webshell` handler 与 `cmdb/remote` 审计辅助。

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

## Baseline

- Ops main: `5f36abf32cb829808694e1b2852399bc4bc59efc`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- 新增 `cmdb/remote/audit.go`：`SetSafeAuditIdentity` 写入 `SafeMetadata{TenantID, ActorID}`；`SetSafeAuditOutcome` 写入类型化 outcome。
- 文件管理 List/Download/Upload/Mkdir/Rename/Delete 在身份解析后设置归因；Download 复制成功记 `OutcomeSuccess`、复制失败记 `OutcomeUpstream`。
- WebShell CreateSession/AttachSession 在身份解析后设置归因；Attach 升级失败/一次性附加拒绝记 `OutcomeDenied`，bridge 返回记 `OutcomeSuccess`。
- handler 测试验证 metadata-only 路由下成功/拒绝场景的租户/操作者/outcome；同步文档与证据。

### Out

- 不修改 Base 审计框架/策略实现。
- 不改变现有业务事件表与权限/API 契约。
- 浏览器大文件下载内存优化、专用 Linux 靶机故障注入验收保留为后续独立事项。

## Expected Files

### Create

- `backend/modules/business/cmdb/remote/audit.go`
- `.harness/evidence/2026-12-20-ops-cmdb-31-audit-attribution/commands.json`
- `.harness/evidence/2026-12-20-ops-cmdb-31-audit-attribution/summary.md`
- `.harness/evidence/2026-12-20-ops-cmdb-31-audit-attribution/review.md`

### Modify

- `backend/modules/business/cmdb/filemanager/handler.go`
- `backend/modules/business/cmdb/webshell/handler.go`
- `backend/modules/business/cmdb/filemanager/handler_test.go`
- `backend/modules/business/cmdb/webshell/handler_test.go`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md`
- `.business-overlay-report.json`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- 历史归档 evidence
- 未跟踪的 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

`auditpolicy.SetMetadata`/`SetOutcome` 仅在 `auditpolicy.Match(c)` 命中已注册 metadata-only 路由时生效；所有调用只传数值 ID/outcome。`common.Success`/`common.Fail` 已设置 outcome，但不会写 actor/tenant，因此各授权入口在 `identity`/`requestIdentity` 成功后补 `SetSafeAuditIdentity`；流式/长连接 handler 无 `common.Success` 成功响应，需在成功/失败返回点补 `SetSafeAuditOutcome`。

## Verification Plan

- `cd backend && PATH=D:\msys64\mingw64\bin;... CGO_ENABLED=1 go test -race -count=1 ./modules/business/cmdb/... ./internal/middleware`
- `cd backend && golangci-lint run --new-from-rev=origin/main ./modules/business/cmdb/...`
- 独立只读评审核对归因完整性与无内容泄漏。

## Acceptance Criteria

- A1 授权后的 WebShell/文件管理请求在 metadata-only Base Audit 中带有正确 `TenantID`/`ActorID`。
- A2 流式下载成功、WebSocket 附加成功显式记录 `OutcomeSuccess`；下载流写出错记 `OutcomeUpstream`；权限/参数/host 校验失败记 `OutcomeDenied`。
- A3 Base Audit 不读取/不落盘上传与请求体，事件与审计不含文件/终端内容；回归测试覆盖成功/拒绝 metadata 与 outcome。
- A4 相关后端 CGO `-race` 测试、lint、文档/overlay/evidence/review/STATUS/TASK_INDEX 门禁通过。

## Linkage

- Task ID: `2026-12-20-ops-cmdb-31-audit-attribution`
- Task Manifest: `.harness/tasks/2026-12-20-ops-cmdb-31-audit-attribution/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-20-ops-cmdb-31-audit-attribution/`
- Review File: `.harness/evidence/2026-12-20-ops-cmdb-31-audit-attribution/review.md`
- Plan References: `.harness/tasks/2026-12-20-ops-cmdb-31-audit-attribution/plan.md`, `.harness/tasks/2026-12-20-ops-cmdb-31-audit-attribution/EXECUTION_QUEUE.md`

## Human Gates

- Maintainer 审查 Phase 3 结果后建议补齐 Base Audit 成功事件归因。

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
- `summary.md`：归因补全、测试结果、已知缺口与独立评审结论。
- `review.md`：独立只读评审与 machine-readable JSON。
