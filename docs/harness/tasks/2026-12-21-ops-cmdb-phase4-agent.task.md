---
title: CMDB Phase 4 第四批（Agent 管理）任务包
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-21
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
  - .harness/tasks/2026-12-21-ops-cmdb-phase4-agent/intake-card.md
---

# Task Packet: 2026-12-21-ops-cmdb-phase4-agent

## Goal

交付 CMDB Phase 4 第四批：Agent 管理。租户可注册绑定主机的 Agent，签发仅显示一次的高熵令牌（仅存 SHA-256 哈希），管理 Agent 启停/轮换/删除；主机侧 Agent 使用 Bearer Token 调用独立上报端点单向只读推送主机配置与连通性观测，前端提供治理视图与接入说明。复用既有主机模型与状态机，不修改共享系统域或 Base。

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

- `platform`: Base 认证、tenant/DataScope、RBAC、metadata-only Audit、requestlimits、permissionroutes、Design System/i18n、全局 CSRF 双提交；不在 Base 增加 Agent 逻辑。
- `business/*`: CMDB `agent` 包（模型/令牌/服务/处理器）、`host` 包最小事务内上报应用方法、路由/权限/limits/Audit 接线、迁移 000059、前端 Agent 管理页面与令牌/接入说明弹窗、五语言 i18n、文档和验收。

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
- `.harness/tasks/2026-12-21-ops-cmdb-phase4-agent/intake-card.md`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- 后端 `cmdb/agent`：迁移 000059 单表 `biz_cmdb_agent`（令牌仅 SHA-256 哈希、提示、状态 active/disabled、最近上报/版本/次数、操作者与时间）；租户级 CRUD/主机绑定/重名与一主机一 Agent 唯一性/主机存在与未退役校验；安全随机令牌生成/哈希/一次性返回/轮换/启停/删除；独立 Token 认证上报端点（Bearer + 启用状态校验，严格 payload 校验），在同一事务内锁定 Agent 并复用 host 事务方法更新绑定主机的 OS/版本/CPU/内存/磁盘/已装组件/可选主机名与 `reachable`/观测时间/状态版本；不修改标签、归属、生命周期、凭据、IP 或来源；全部管理路由 metadata-only Audit + SafeMetadata，上报路由 metadata-only Audit 且不读取请求体。
- `host` 包最小 `ApplyAgentReportTx`：使用现有校验/状态机/组件结构，在调用方事务内按租户更新绑定主机，复用 `hostStatusFromState` 与 state_version 递增。
- 迁移 000059（双副本 + overlay `businessMigrations`）；权限 `business:cmdb:agent:view/create/update/delete`；菜单 `/business/cmdb/agent`（组件 `business/cmdb/agent/CmdbAgentList`）、动作/权限 seed；创建/更新处理器额外校验 `business:cmdb:host:view`；requestlimits（管理 CRUD/状态/轮换 64 KiB/10 秒、GET 10 秒、上报 64 KiB/10 秒）；路由权限绑定与白名单例外。
- 前端 Agent 页面：治理汇总/侧栏、关键词+状态筛选、表格（主机/状态/健康度/最近上报/计数/版本/令牌提示）、创建编辑弹窗（名称+主机）、令牌一次性弹窗（告警/复制/上报端点/必需 headers/CSRF 说明/示例 payload）、轮换/启停/删除、权限隐藏；五语言模块 locale/fallback 与 seed；1440/390 无溢出。
- 后端/前端单测、真实后端 Playwright smoke 扩展（Agent CRUD/令牌仅一次/真实上报更新主机配置与连通性/禁用/轮换/删除/受限角色只读/1440/390 截图/console error）、本地隔离真实 API 上报验收（覆盖 CSRF/Bearer/跨租户/旧令牌失效/Audit 无 body）、文档/证据与独立只读评审、PR/CI 收口。

### Out

- 堡垒机录屏回放、Windows WinRM（后续独立阶段）；平台级通用 Agent/部署执行协议；不修改 `pantheon-base`；不新增第三方依赖；不操作共享靶机；不提交未跟踪用户任务书。

## Expected Files

### Create

- `backend/modules/business/cmdb/agent/{model.go,dto.go,token.go,service.go,handler.go,service_test.go,handler_test.go}`
- `backend/modules/business/cmdb/migrations/000059_cmdb_agent_management.{up,down}.sql`
- `backend/pkg/database/migrations/000059_cmdb_agent_management.{up,down}.sql`
- `frontend/src/modules/business/cmdb/agent/{index.ts,api.ts,agentDsl.ts,CmdbAgentList.tsx,CmdbAgentFormModal.tsx,CmdbAgentTokenModal.tsx}`
- `frontend/tests/unit/business/cmdb/{agentDsl.test.ts,agentApi.test.ts}`
- `docs/reviews/cmdb/CMDB-PHASE4-AGENT-MANAGEMENT-DESIGN.md`
- `.harness/evidence/2026-12-21-ops-cmdb-phase4-agent/{commands.json,summary.md,review.md,isolated-agent-summary.json,isolated-agent-acceptance.mjs,verify-slice-report.json,ui/*.png}`

### Modify

- `backend/modules/business/cmdb/{remote_access.go,permission_routes.go,request_limits.go,remote_audit.go,module.go,permission_routes_test.go,permission_route_actions_test.go,request_limits_test.go,remote_audit_test.go,seeds_test.go}`
- `backend/modules/business/cmdb/host/{host_state.go,host_service.go,host_agent_test.go}`
- `business-overlay.json`
- `backend/modules/system/iam/menu/business_overlay_component_registry.go`
- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `frontend/src/modules/business/cmdb/{index.ts,cmdb.css,locales/*.json}`
- `frontend/src/i18n/resources/business/*.ts`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN*.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX*.md`
- `.harness/STATUS.md`, `.harness/TASK_INDEX.md`, `.business-overlay-report.json`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`（例外：Ops business overlay 组件白名单 `backend/modules/system/iam/menu/business_overlay_component_registry.go` 仅追加 `business/cmdb/agent/CmdbAgentList` 键，不得修改共享系统域逻辑）
- `foundation-release.lock.json`
- 历史归档 evidence
- 未跟踪的 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- Agent 与租户/主机绑定：名称租户内唯一（≤100 rune、控制字符拒绝），单主机每租户仅一个 Agent；创建/更新校验主机在当前租户且未退役；主机删除后旧 Agent 无法上报（hostNotFound）且可由管理员删除或改绑存在的未退役主机。
- 令牌：`pantheon_ca_` + 32 字节 crypto/rand base64url；DB 仅存 SHA-256 十六进制哈希与短提示；创建/轮换响应仅一次返回明文；列表/详情/错误/Audit/日志永不包含明文或哈希。
- 上报端点：`POST /api/v1/business/cmdb/agent/report`（注册于 `/api/v1` 根组，不在用户会话鉴权组内）；`Authorization: Bearer <token>`；同时满足 Base 全局 CSRF 双提交（`X-CSRF-Token` + `pantheon_csrf_token` cookie 同值）；认证后仅在事务内锁定令牌当前有效行并更新绑定主机与 Agent 上报元数据；禁用/删除/轮换后旧令牌即时失效。
- 上报 payload 只允许 `agentVersion`、可选 `hostname`、`os`、`osVersion`、`cpuCores`、`memoryGb`、`diskGb`、可选 `installedComponents[{name,version}]`；服务端 UTC 观测时间落库；不接收任意命令/路径/凭据/标签/归属/生命周期/IP；组件上限 100 且名称唯一。
- 事务内更新主机：复用 host 包校验与状态计算，设置 `connectivity_state=reachable`、`connectivity_observed_at=serverNow`、递增 `state_version`、`updated_by=agent:<id>`、按生命周期计算 status；不修改 `source_type`、label_values、业务域、负责部门、凭据、生命周期、IP/SSH 端口。
- 路由权限：管理路由绑定 `agent:view/create/update/delete`；创建/更新处理器先校验 `host:view` 再绑定主机；上报路由不绑定 RBAC。全部路由 metadata-only Audit；管理路由 SafeMetadata 租户/操作者，上报路由 SafeMetadata 租户（actor=0）。
- 迁移 000059 双副本 + overlay manifest；组件白名单仅追加 Agent 页面键；不修改 Base/共享系统域逻辑。

## Verification Plan

- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd backend && go build ./... && golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npm run lint && npx vitest run tests/unit/business/cmdb && npm run build`
- `$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-agent.json`
- `node .tmp/isolated-agent-acceptance.mjs`（本地真实后端/隔离数据库 Agent 令牌签发、上报、轮换/禁用/删除失效、跨租户与 CSRF/Audit 无 body 验收）
- Harness `check-intake-card` / `check-task-packet` / `check-evidence` / `check-review` / `render-task-index --check`、docs-frontmatter、business-overlay、shared-drift、inheritance-contract、method-consumption、boundaries、business-boundaries、permission-contract、business-ui-contract、structure、ui-quality-gate、gorm-sql-literal、encoding、menu-contract。

## Acceptance Criteria

- [x] A1 后端 `cmdb/agent` 注册/CRUD/绑定校验/令牌哈希与一次性返回/轮换/启停/删除、Token 认证上报与事务内主机配置+连通性更新、跨租户/失效令牌/非法 payload 防护完成，复用 host 状态机与校验。
- [x] A2 迁移 000059 双副本+overlay、权限/菜单/组件白名单/五语言 i18n+seed、requestlimits、metadata-only Audit 与 SafeMetadata 完整；无 Base/系统域逻辑改动；明文令牌不落库/日志/Audit。
- [x] A3 前端 Agent 页面/创建编辑/一次性令牌与接入说明弹窗/轮换启停删除/权限隐藏完整，1440/390 无溢出且无原始 i18n key。
- [x] A4 后端 CGO `-race`、前端 type-check/lint/unit/build、`verify:slice` 全绿、本地隔离真实上报验收与 harness/overlay/drift/boundary/encoding 门禁全绿。
- [x] A5 独立只读评审无未解决 P0/P1/P2；残留 gap 显式记录。

## Linkage

- Task ID: `2026-12-21-ops-cmdb-phase4-agent`
- Task Manifest: `.harness/tasks/2026-12-21-ops-cmdb-phase4-agent/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-21-ops-cmdb-phase4-agent/`
- Review File: `.harness/evidence/2026-12-21-ops-cmdb-phase4-agent/review.md`
- Plan References: `.harness/tasks/2026-12-21-ops-cmdb-phase4-agent/plan.md`, `.harness/tasks/2026-12-21-ops-cmdb-phase4-agent/EXECUTION_QUEUE.md`

## Human Gates

- 维护者已同意按顺序交付 Phase 4 各阶段，本任务为第 4 阶段（Agent 管理）；准入卡 `Open Questions: none` 经 `check:intake` 通过，范围内实现/测试/证据可自主推进；不操作共享靶机或生产系统；堡垒机回放/WinRM 留后续阶段。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/STATUS/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`: 后端/前端/隔离栈/本地隔离真实上报验收/harness 命令与结果。
- `summary.md`: 实现摘要、边界、测试/验收证据、残留风险。
- `review.md`: 独立只读评审结论与 machine-readable JSON。
- `isolated-agent-summary.json`: 脱敏真实 Agent 上报验收结果与清理状态。
- `ui/*.png`: 真实后端 smoke Agent 页面/表单/令牌弹窗/390/受限角色截图。
- `verify-slice-report.json`: 完整切片验证报告。
