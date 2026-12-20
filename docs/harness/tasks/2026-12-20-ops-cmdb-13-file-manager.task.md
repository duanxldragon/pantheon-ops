---
title: CMDB-13 主机文件管理（SFTP 流式文件闭环）
doc_type: Remediation
layer: business/cmdb
status: Active
updated_at: 2026-12-20
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
---

# Task Packet: 2026-12-20-ops-cmdb-13-file-manager

## Goal

基于 CMDB-11 RemoteFileProvider 在主机详情页交付单主机文件管理：目录浏览/导航/刷新、流式上传下载、mkdir/重命名/删除、服务端路径/符号链接安全、权限审计与前端进度/二次确认。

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

- 新增 backend/modules/business/cmdb/filemanager：列表/下载/raw-body 上传/创建目录/重命名/删除 API，逐入口租户/DataScope/主机资源权限校验。
- 路径规范化、RealPath 根内校验、符号链接逃逸防护、临时文件原子提交、默认冲突拒绝与显式 overwrite、非空目录/符号链接删除拒绝。
- 路由注册精确 Base requestlimits 策略（body 上限/超时），绑定 file-read / file-write 权限，记录元数据事件。
- 新增前端 CmdbFileManagerModal：目录表格/路径导航/刷新、上传下载进度与取消、覆盖/删除确认、重命名/新建目录，按权限隐藏写操作。

### Out

- 在线文本编辑、全文搜索、文件同步、跨主机复制、批量分发、FileDist 业务集成、版本管理/回收站/ACL 管理器。
- 递归删除或覆盖符号链接/目标冲突。

## Expected Files

### Create

- `backend/modules/business/cmdb/filemanager/{dto,service,handler}.go`
- `backend/modules/business/cmdb/filemanager/handler_test.go`
- `frontend/src/modules/business/cmdb/host/CmdbFileManagerModal.tsx`
- `frontend/tests/unit/business/cmdb/file-manager-modal.test.tsx`

### Modify

- `backend/modules/business/cmdb/{module.go,permission_routes.go,permission_routes_test.go,seeds_test.go,remote_access.go}`
- `backend/modules/business/cmdb/request_limits.go`
- `backend/modules/business/opsinit/opsinit.go`
- `frontend/src/modules/business/cmdb/host/{CmdbHostDetail.tsx,api.ts}`
- `frontend/src/modules/business/cmdb/{index.ts,cmdb.css}`
- `frontend/src/modules/business/cmdb/locales/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.json`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`
- `business-overlay.json`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- 历史归档 evidence
- 未跟踪的 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

实现 CMDB 主机文件管理 SFTP 业务 API、流式传输与路径/符号链接安全、权限审计/requestlimits 策略及前端文件管理弹窗，完成自动化测试。

## Verification Plan

- `cd backend && go test -count=1 ./modules/business/cmdb/filemanager ./modules/business/cmdb`
- `cd backend && PATH=D:\msys64\mingw64\bin;... CGO_ENABLED=1 go test -race -count=1 ./modules/business/cmdb/filemanager ./modules/business/cmdb`
- `cd frontend && npm run type-check && npx eslint src/modules/business/cmdb tests/unit/business/cmdb tests/smoke/business/cmdb && npx vitest run tests/unit/business/cmdb`

## Acceptance Criteria

- A1 列表、下载流、上传流、创建目录、重命名、删除在授权主机上工作；非法路径/编码绕过/符号链接逃逸拒绝。
- A2 上传使用同目录临时文件原子提交，失败/超限/中断清理临时文件；默认冲突拒绝，overwrite 显式确认后覆盖。
- A3 非空目录删除拒绝、符号链接修改/删除拒绝、大小/超时/并发限制生效；错误/事件不含文件内容或凭据。
- A4 前端入口与写操作按权限控制，具备 loading/empty/error/进度/取消/确认与 5 locale 文案；requestlimits 路由策略与真实路由校验通过。

## Linkage

- Task ID: `2026-12-20-ops-cmdb-13-file-manager`
- Task Manifest: `.harness/tasks/2026-12-20-ops-cmdb-13-file-manager/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-20-ops-cmdb-13-file-manager/`
- Review File: `.harness/evidence/2026-12-20-ops-cmdb-13-file-manager/review.md`
- Plan References: `.harness/tasks/2026-12-20-ops-cmdb-13-file-manager/plan.md`, `.harness/tasks/2026-12-20-ops-cmdb-13-file-manager/EXECUTION_QUEUE.md`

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
