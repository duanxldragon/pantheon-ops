---
title: CMDB Phase 3 收尾：隔离靶机故障注入验收、受限角色 E2E 与大文件流式下载
doc_type: Remediation
layer: business/*
status: Active
updated_at: 2026-12-20
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
  - .harness/tasks/2026-12-20-ops-cmdb-phase3-hardening/intake-card.md
---

# Task Packet: 2026-12-20-ops-cmdb-phase3-hardening

## Goal

完成 CMDB Phase 3 遗留收尾：专用隔离 Linux 靶机破坏性/故障注入验收、受限角色浏览器 E2E、浏览器大文件下载流式落盘优化。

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

- `platform`: Base 认证、tenant/DataScope、RBAC、requestlimits、metadata-only Audit、Design System/i18n；不在 Base 增加 CMDB/远程访问逻辑。
- `business/*`: CMDB 流式下载前端、受限角色 E2E、隔离靶机验收证据与设计文档。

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
- `.harness/tasks/2026-12-20-ops-cmdb-phase3-hardening/intake-card.md`

## Baseline

- Ops main: `9ff6fe98f0c55a30abc308b4a7b8cc73b598b945`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- 本地 Docker 专用隔离 Linux SSH 靶机破坏性/故障注入验收：Host Key 轮换/清除、SSH 停服、网络中断/挂起、超时、并发上限、凭据 fail-closed 与恢复。
- 受限角色浏览器 E2E：detail-only / command-only / inspect-only / history-only 工作台与历史显示状态、无越权请求、无原始 i18n key、1440/390 截图。
- 浏览器大文件下载流式落盘（File System Access API）+ 原生浏览器下载回退，避免 XHR Blob 整文件内存驻留；新增 `downloadStarted` 五语言 i18n 与单元测试。
- 证据、设计文档同步、独立只读评审、PR/CI 收口。

### Out

- 批量命令/批量巡检、脚本市场、命令/巡检 DSL、定时任务中心、Agent 管理、堡垒机回放、Windows WinRM（独立后续阶段）。
- 不修改 `pantheon-base`；不新增后端路由/权限/迁移；不修改共享靶机；不提交未跟踪用户任务书。

## Expected Files

### Create

- `frontend/tests/unit/business/cmdb/hostFileDownload.test.ts`
- `docs/reviews/cmdb/CMDB-PHASE3-HARDENING.md`
- `.harness/evidence/2026-12-20-ops-cmdb-phase3-hardening/{commands.json,summary.md,review.md,isolated-acceptance-summary.json,isolated-destructive-acceptance.mjs,isolated-ssh.Dockerfile,ui/*.png}`

### Modify

- `frontend/src/modules/business/cmdb/host/{api.ts,CmdbFileManagerModal.tsx}`
- `frontend/src/modules/business/cmdb/locales/*.json`
- `frontend/src/i18n/resources/business/*.ts`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`
- `frontend/tests/unit/business/cmdb/file-manager-modal.test.tsx`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN*.md`
- `.business-overlay-report.json`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 历史归档 evidence
- 未跟踪的 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 流式下载优先使用 File System Access API 按块写盘；普通浏览器无 API 时回退原生浏览器下载；固定平台租户视角保留携带 `X-Tenant-Id` 等请求头的兼容路径，避免跨租户错取。
- 后端文件下载继续使用既有 32 KiB 缓冲流式响应、路径/权限/Audit/requestlimits 边界，不新增后端路由/权限/迁移。
- 隔离靶机只使用本地 Docker 临时容器、随机回环端口与临时密钥，容器/主机/凭据/业务域在结束时清理；不操作共享验收靶机。
- 受限角色 E2E 通过真实 `/system/role`、`/system/user` 创建四类角色，逐场景清理 cookies 与 `pantheon_auth_user` 快照后重登，断言无越权 POST。

## Verification Plan

- `node .tmp/isolated-destructive-acceptance.mjs`（本地 Docker 专用隔离 Linux 靶机 21/21 checks；脚本/Dockerfile 归档证据）。
- `node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-hardening.json`（静态门禁、前端 type-check/lint/i18n audit/unit/build、后端 `cmdb/...` CGO `-race`、真实后端 Playwright CMDB smoke 17 passed）。
- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 300s ./modules/business/shared/remoteaccess`
- `cd frontend && npx vitest run tests/unit/business/cmdb/hostFileDownload.test.ts tests/unit/business/cmdb/file-manager-modal.test.tsx`
- Harness `check-intake-card` / `check-task-packet` / `check-evidence` / `check-review` / `render-task-index --check`、docs-frontmatter、business-overlay、shared-drift、inheritance-contract、method-consumption、boundaries、business-boundaries、permission-contract、business-ui-contract、structure、ui-quality-gate、gorm-sql-literal、encoding。

## Acceptance Criteria

- [x] 隔离靶机验收覆盖 Host Key 轮换/清除、SSH 停服、网络挂起/中断、超时、并发上限并清理容器/凭据。
- [x] 受限角色 E2E 覆盖 detail-only / command-only / inspect-only / history-only 与 1440/390 视口、无越权请求、无原始 i18n key。
- [x] 下载优先流式写入磁盘，不支持时原生下载回退，无 XHR Blob 整文件驻留普通路径；单元测试覆盖流式/取消/错误/固定租户视角/原生回退。
- [x] `verify:slice --infra local --scope cmdb` 全绿，CGO `-race`、前端检查与 harness/overlay/drift/boundary/encoding 门禁全绿。
- [x] 独立只读评审 `approved with documented P2 follow-up`（无 P0/P1；4 项 P2 全部修正并记录）。

## Linkage

- Task ID: `2026-12-20-ops-cmdb-phase3-hardening`
- Task Manifest: `.harness/tasks/2026-12-20-ops-cmdb-phase3-hardening/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-20-ops-cmdb-phase3-hardening/`
- Review File: `.harness/evidence/2026-12-20-ops-cmdb-phase3-hardening/review.md`
- Plan References: `.harness/tasks/2026-12-20-ops-cmdb-phase3-hardening/plan.md`, `.harness/tasks/2026-12-20-ops-cmdb-phase3-hardening/EXECUTION_QUEUE.md`

## Human Gates

- 维护者已明确要求彻底完成延期/后续项；本次先交付可独立验证的 3 项收尾（隔离靶机、受限角色 E2E、流式下载），item 4 七项大型产品能力在后续独立阶段推进；破坏性测试仅在本地专用隔离 Docker 容器执行，禁止操作共享靶机与生产系统。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/STATUS/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`: 隔离靶机/verify-slice/后端 race/下载单测/harness 命令与结果。
- `summary.md`: 实现摘要、边界、测试/隔离靶机证据、残留风险。
- `review.md`: 独立只读评审结论、P2 处置与 machine-readable JSON。
- `isolated-acceptance-summary.json`: 脱敏隔离靶机 21/21 验收结果与清理状态。
- `isolated-destructive-acceptance.mjs` / `isolated-ssh.Dockerfile`: 归档的脱敏验收脚本与靶机镜像定义。
- `verify-slice-report.json`: 完整切片 17/17 验证报告。
- `ui/*.png`: 受限角色 1440/390 截图。
