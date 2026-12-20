---
title: CMDB-12 WebShell（浏览器交互式终端闭环）
doc_type: Remediation
layer: business/cmdb
status: Active
updated_at: 2026-12-20
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
---

# Task Packet: 2026-12-20-ops-cmdb-12-webshell

## Goal

基于 CMDB-11 Shell Session Provider 在主机详情页交付安全 WebShell：REST 创建会话 + 一次性 WebSocket 附加、严格握手授权、Origin 校验、协议边界、资源回收与前端 xterm 终端。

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

- 新增 backend/modules/business/cmdb/webshell：会话绑定用户/租户/主机、一次性附加、并发/空闲/最大时长限制、Origin 校验、消息大小/类型校验与资源回收。
- 新增 POST /api/v1/business/cmdb/hosts/:id/webshell/sessions 与 GET .../sessions/:sessionId/ws，绑定 business:cmdb:host:webshell 权限。
- 新增前端 CmdbWebshellModal（@xterm/xterm + fit addon），主机详情页按权限展示入口，连接/已连接/断开/失败状态、输入输出、resize、关闭/离开清理与重连提示。
- 补充 5 locale i18n、后端 seed、错误附录、协议文档与前后端自动化测试。

### Out

- 堡垒机录屏、会话回放、多人共享、跳板机/命令策略 DSL、断线恢复原 SSH 会话。
- 向浏览器下发凭据、私钥或终端持久化。

## Expected Files

### Create

- `backend/modules/business/cmdb/webshell/{errors,dto,service,handler,ws_bridge}.go`
- `backend/modules/business/cmdb/webshell/{service,handler}_test.go`
- `frontend/src/modules/business/cmdb/host/CmdbWebshellModal.tsx`
- `frontend/tests/unit/business/cmdb/webshell-modal.test.tsx`

### Modify

- `backend/modules/business/cmdb/{module.go,permission_routes.go,permission_routes_test.go,seeds_test.go,remote_access.go}`
- `backend/modules/business/opsinit/opsinit.go`
- `frontend/src/modules/business/cmdb/host/{CmdbHostDetail.tsx,api.ts}`
- `frontend/src/modules/business/cmdb/{index.ts,cmdb.css}`
- `frontend/src/modules/business/cmdb/locales/{zh-CN,en-US,ja-JP,ko-KR,fr-FR}.json`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- 历史归档 evidence
- 未跟踪的 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

实现 CMDB WebShell 后端会话/WebSocket 桥接、协议安全校验、权限/Origin/租户/主机绑定与前端 xterm 终端弹窗，完成自动化测试。

## Verification Plan

- `cd backend && go test -count=1 ./modules/business/cmdb/webshell`
- `cd backend && PATH=D:\msys64\mingw64\bin;... CGO_ENABLED=1 go test -race -count=1 ./modules/business/cmdb/webshell`
- `cd frontend && npm run type-check && npx eslint src/modules/business/cmdb tests/unit/business/cmdb tests/smoke/business/cmdb && npx vitest run tests/unit/business/cmdb`

## Acceptance Criteria

- A1 未登录、无权限、跨租户/主机不可见、非法 Origin 均拒绝；会话绑定用户/租户/主机且仅可附加一次。
- A2 正常建立 WebSocket 会话后支持输入、二进制输出、resize、ping/pong、主动关闭；异常/断开/超时均释放 SSH 与 WebSocket 资源。
- A3 消息大小/类型/未知字段/非法 resize 被拒绝并记录协议事件；日志与事件不含终端内容。
- A4 前端主机详情入口受权限控制，i18n 5 locale 一致，类型检查/lint/unit/build 通过。

## Linkage

- Task ID: `2026-12-20-ops-cmdb-12-webshell`
- Task Manifest: `.harness/tasks/2026-12-20-ops-cmdb-12-webshell/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-20-ops-cmdb-12-webshell/`
- Review File: `.harness/evidence/2026-12-20-ops-cmdb-12-webshell/review.md`
- Plan References: `.harness/tasks/2026-12-20-ops-cmdb-12-webshell/plan.md`, `.harness/tasks/2026-12-20-ops-cmdb-12-webshell/EXECUTION_QUEUE.md`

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
